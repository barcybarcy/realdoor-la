import { createHash } from "node:crypto";

import bundledManifest from "../../data/manifest.json";
import bundledGold from "../../public/fixtures/gold.json";

import {
  evidenceSupportsValue,
  parseModelExtraction,
  validateModelExtraction,
} from "./extraction";
import type {
  DocumentKind,
  EvidenceToken,
  ExtractionResult,
  NormalizedBBox,
} from "./types";

function close(left: number, right: number): boolean {
  return Math.abs(left - right) <= 0.000_01;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function fixtureRows(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const wrapped = record(payload);
  if (!wrapped) return [];
  for (const key of ["documents", "fixtures", "cases", "items"]) {
    if (Array.isArray(wrapped[key])) return wrapped[key] as unknown[];
  }
  return [];
}

export async function verifyBundledSyntheticInput(input: {
  fixtureId: string;
  mimeType: string;
  imageBytes: Buffer;
  tokens: readonly EvidenceToken[];
}): Promise<boolean> {
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(input.fixtureId)) return false;
  if (input.mimeType !== "image/png") return false;
  try {
    const manifest = record(bundledManifest);
    const fixtureSet = manifest ? record(manifest.fixtureSet) : null;
    const files = fixtureSet && Array.isArray(fixtureSet.files) ? fixtureSet.files : [];
    const expectedPath = `public/fixtures/${input.fixtureId}.png`;
    const file = files
      .map(record)
      .find((candidate) => candidate?.path === expectedPath);
    if (!file || typeof file.sha256 !== "string") return false;
    const actualHash = createHash("sha256").update(input.imageBytes).digest("hex");
    if (actualHash !== file.sha256) return false;

    const fixture = fixtureRows(bundledGold)
      .map(record)
      .find((candidate) => candidate && fixtureId(candidate) === input.fixtureId);
    if (!fixture || !Array.isArray(fixture.tokens)) return false;
    const expectedTokens = fixture.tokens
      .map(record)
      .filter((candidate): candidate is Record<string, unknown> => Boolean(candidate));
    if (input.tokens.length === 0 || input.tokens.length > expectedTokens.length) return false;
    return input.tokens.every((submitted) =>
      expectedTokens.some((expected) => {
        const expectedBox = record(expected.bbox);
        return (
          expected.text === submitted.text &&
          expected.page === submitted.page &&
          expectedBox !== null &&
          typeof expectedBox.x === "number" &&
          typeof expectedBox.y === "number" &&
          typeof expectedBox.width === "number" &&
          typeof expectedBox.height === "number" &&
          close(expectedBox.x, submitted.bbox.x) &&
          close(expectedBox.y, submitted.bbox.y) &&
          close(expectedBox.width, submitted.bbox.width) &&
          close(expectedBox.height, submitted.bbox.height)
        );
      }),
    );
  } catch {
    return false;
  }
}

function fixtureId(row: Record<string, unknown>): string | null {
  for (const key of ["fixtureId", "fixture_id", "documentId", "document_id", "id"]) {
    if (typeof row[key] === "string") return row[key] as string;
  }
  return null;
}

function fixtureKind(row: Record<string, unknown>): DocumentKind {
  const value = row.documentKind ?? row.document_kind ?? row.kind ?? row.type;
  if (value === "pay_stub" || value === "paystub") return "pay_stub";
  if (value === "benefit_letter" || value === "benefit") return "benefit_letter";
  if (value === "verification_of_employment" || value === "voe") {
    return "verification_of_employment";
  }
  return "unknown";
}

function bbox(value: unknown): (NormalizedBBox & { page?: number }) | null {
  const item = record(value);
  if (!item) return null;
  const x = item.x ?? item.left;
  const y = item.y ?? item.top;
  const width = item.width ??
    (typeof item.right === "number" && typeof x === "number"
      ? item.right - x
      : undefined);
  const height = item.height ??
    (typeof item.bottom === "number" && typeof y === "number"
      ? item.bottom - y
      : undefined);
  if (![x, y, width, height].every((part) => typeof part === "number")) return null;
  return {
    x: Number(x),
    y: Number(y),
    width: Number(width),
    height: Number(height),
    ...(typeof item.page === "number" ? { page: Number(item.page) } : {}),
  };
}

function intersectionOverToken(token: EvidenceToken, source: NormalizedBBox): number {
  const left = Math.max(token.bbox.x, source.x);
  const top = Math.max(token.bbox.y, source.y);
  const right = Math.min(
    token.bbox.x + token.bbox.width,
    source.x + source.width,
  );
  const bottom = Math.min(
    token.bbox.y + token.bbox.height,
    source.y + source.height,
  );
  const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
  const tokenArea = token.bbox.width * token.bbox.height;
  return tokenArea > 0 ? intersection / tokenArea : 0;
}

function evidenceIdsForField(
  field: Record<string, unknown>,
  value: string,
  tokens: readonly EvidenceToken[],
): string[] {
  const explicit = field.evidenceTokenIds ?? field.evidence_token_ids;
  if (Array.isArray(explicit)) {
    return explicit.filter((id): id is string => typeof id === "string");
  }
  const source = bbox(field.sourceBox ?? field.source_box ?? field.bbox);
  if (source) {
    const overlapping = tokens.filter(
      (token) =>
        (!source.page || token.page === source.page) &&
        intersectionOverToken(token, source) >= 0.5,
    );
    if (overlapping.length > 0) return overlapping.map((token) => token.id);
  }
  for (let span = 1; span <= Math.min(6, tokens.length); span += 1) {
    for (let start = 0; start + span <= tokens.length; start += 1) {
      const candidates = tokens.slice(start, start + span);
      if (evidenceSupportsValue(value, candidates)) {
        return candidates.map((token) => token.id);
      }
    }
  }
  return [];
}

function fixtureFields(
  row: Record<string, unknown>,
  tokens: readonly EvidenceToken[],
): Array<{
  fieldName: string;
  value: string;
  evidenceTokenIds: string[];
  confidence: number;
}> {
  const kind = fixtureKind(row);
  const aliases: Record<string, string | null> = {
    person_name: kind === "pay_stub" ? "applicant_name" : null,
    pay_date: "payment_date",
    gross_current: "current_gross",
    gross_ytd: "ytd_gross",
    gross_amount: "gross_benefit_amount",
    frequency: "benefit_frequency",
    expected_hours_per_week: "expected_hours",
  };
  const raw = row.fields ?? row.goldFields ?? row.gold_fields;
  const entries: Array<[string | null, unknown]> = Array.isArray(raw)
    ? raw.map((item) => [null, item])
    : record(raw)
      ? Object.entries(raw as Record<string, unknown>)
      : [];
  const ordinary = entries.flatMap(([nameFromKey, value]) => {
    const item = record(value);
    if (!item) return [];
    const rawFieldName = item.fieldName ?? item.field_name ?? item.name ?? nameFromKey;
    const fieldValue = item.value ?? item.text;
    if (typeof rawFieldName !== "string" || typeof fieldValue !== "string") return [];
    const fieldName = Object.hasOwn(aliases, rawFieldName)
      ? aliases[rawFieldName]
      : rawFieldName;
    if (!fieldName) return [];
    return [
      {
        fieldName,
        value: fieldValue,
        evidenceTokenIds: evidenceIdsForField(item, fieldValue, tokens),
        confidence: 0.99,
      },
    ];
  });
  const conflictRows = Array.isArray(row.conflicts) ? row.conflicts : [];
  const conflicts = conflictRows.flatMap((rawConflict) => {
    const conflict = record(rawConflict);
    if (!conflict || typeof conflict.field !== "string") return [];
    const fieldName = Object.hasOwn(aliases, conflict.field)
      ? aliases[conflict.field]
      : conflict.field;
    if (!fieldName || !Array.isArray(conflict.candidates)) return [];
    return conflict.candidates.flatMap((rawCandidate) => {
      const candidate = record(rawCandidate);
      if (!candidate || typeof candidate.value !== "string") return [];
      const evidenceTokenId = candidate.evidenceTokenId ?? candidate.evidence_token_id;
      if (typeof evidenceTokenId !== "string") return [];
      return [
        {
          fieldName,
          value: candidate.value,
          evidenceTokenIds: [evidenceTokenId],
          confidence: 0.99,
        },
      ];
    });
  });
  return [...ordinary, ...conflicts];
}

export async function loadSyntheticFixtureExtraction(input: {
  fixtureId: string;
  documentId: string;
  expectedDocumentKind?: DocumentKind;
  tokens: readonly EvidenceToken[];
}): Promise<ExtractionResult | null> {
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(input.fixtureId)) return null;
  const bundled = fixtureRows(bundledGold)
    .map(record)
    .find((candidate) => candidate && fixtureId(candidate) === input.fixtureId);
  if (bundled && bundled.synthetic !== false) {
    const candidate = parseModelExtraction({
      documentKind: fixtureKind(bundled),
      fields: fixtureFields(bundled, input.tokens),
    });
    if (!candidate) return null;
    const result = validateModelExtraction({
      documentId: input.documentId,
      expectedDocumentKind: input.expectedDocumentKind,
      candidate,
      tokens: input.tokens,
      measuredHighPrecision: 1,
    });
    return {
      ...result,
      mode: "demo fallback",
      warnings: [
        "Fixture fallback: bundled synthetic gold data was used because no API key was available.",
        ...result.warnings,
      ],
    };
  }
  return null;
}
