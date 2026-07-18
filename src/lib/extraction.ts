import Decimal from "decimal.js";

import type {
  ConfidenceBand,
  DocumentKind,
  EvidenceToken,
  ExtractableFieldName,
  ExtractedField,
  ExtractionResult,
} from "./types";

export const MAX_PAGE_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_EVIDENCE_TOKENS = 5_000;
export const REQUIRED_HIGH_CONFIDENCE_PRECISION = 0.97;

const FIELD_LABELS: Readonly<Record<ExtractableFieldName, string>> = {
  applicant_name: "Name",
  employer_name: "Employer",
  pay_period_start: "Pay period start",
  pay_period_end: "Pay period end",
  payment_date: "Payment date",
  current_gross: "Current gross pay",
  ytd_gross: "Year-to-date gross pay",
  hours: "Hours",
  hourly_rate: "Hourly rate",
  pay_frequency: "Pay frequency",
  issuing_agency: "Issuing agency",
  benefit_type: "Benefit type",
  letter_date: "Letter date",
  gross_benefit_amount: "Gross benefit amount",
  benefit_frequency: "Benefit frequency",
  employment_start_date: "Employment start date",
  expected_hours: "Expected hours",
  expected_annual_income: "Expected annual income",
  signature_date: "Signature date",
};

export const FIELD_ALLOWLIST: Readonly<
  Record<Exclude<DocumentKind, "unknown">, readonly ExtractableFieldName[]>
> = Object.freeze({
  pay_stub: [
    "applicant_name",
    "employer_name",
    "pay_period_start",
    "pay_period_end",
    "payment_date",
    "current_gross",
    "ytd_gross",
    "hours",
    "hourly_rate",
    "pay_frequency",
  ],
  benefit_letter: [
    "issuing_agency",
    "benefit_type",
    "letter_date",
    "gross_benefit_amount",
    "benefit_frequency",
  ],
  verification_of_employment: [
    "employment_start_date",
    "hourly_rate",
    "expected_hours",
    "expected_annual_income",
    "signature_date",
  ],
});

const MONEY_FIELDS = new Set<ExtractableFieldName>([
  "current_gross",
  "ytd_gross",
  "hourly_rate",
  "gross_benefit_amount",
  "expected_annual_income",
]);
const NUMBER_FIELDS = new Set<ExtractableFieldName>(["hours", "expected_hours"]);
const FREQUENCY_FIELDS = new Set<ExtractableFieldName>([
  "pay_frequency",
  "benefit_frequency",
]);

export interface ModelFieldCandidate {
  fieldName: string;
  value: string;
  evidenceTokenIds: string[];
  confidence: number;
}

export interface ModelExtractionCandidate {
  documentKind: DocumentKind;
  fields: ModelFieldCandidate[];
}

export interface ValidatedPageImage {
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  bytes: Buffer;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateEvidenceTokens(value: unknown): {
  tokens: EvidenceToken[];
  issues: string[];
} {
  if (!Array.isArray(value)) {
    return { tokens: [], issues: ["Token catalog must be an array."] };
  }
  if (value.length > MAX_EVIDENCE_TOKENS) {
    return { tokens: [], issues: ["Token catalog exceeds the 5,000-token limit."] };
  }
  const tokens: EvidenceToken[] = [];
  const issues: string[] = [];
  const ids = new Set<string>();
  for (const [index, raw] of value.entries()) {
    if (!isObject(raw)) {
      issues.push(`Token ${index + 1} is not an object.`);
      continue;
    }
    const id = raw.id;
    const page = raw.page;
    const text = raw.text;
    const bbox = raw.bbox;
    if (
      typeof id !== "string" ||
      !/^[A-Za-z0-9._:-]{1,100}$/.test(id) ||
      ids.has(id)
    ) {
      issues.push(`Token ${index + 1} has an invalid or duplicate ID.`);
      continue;
    }
    if (typeof page !== "number" || !Number.isInteger(page) || page < 1) {
      issues.push(`Token ${id} has an invalid page number.`);
      continue;
    }
    if (typeof text !== "string" || text.length === 0 || text.length > 500) {
      issues.push(`Token ${id} has invalid text.`);
      continue;
    }
    if (!isObject(bbox)) {
      issues.push(`Token ${id} has no normalized bounding box.`);
      continue;
    }
    const coordinates = [bbox.x, bbox.y, bbox.width, bbox.height];
    if (
      coordinates.some(
        (coordinate) =>
          typeof coordinate !== "number" ||
          !Number.isFinite(coordinate) ||
          coordinate < 0 ||
          coordinate > 1,
      ) ||
      Number(bbox.x) + Number(bbox.width) > 1.000001 ||
      Number(bbox.y) + Number(bbox.height) > 1.000001
    ) {
      issues.push(`Token ${id} has an invalid normalized bounding box.`);
      continue;
    }
    ids.add(id);
    tokens.push({
      id,
      page: Number(page),
      text,
      bbox: {
        x: Number(bbox.x),
        y: Number(bbox.y),
        width: Number(bbox.width),
        height: Number(bbox.height),
      },
    });
  }
  return { tokens, issues };
}

export function validatePageImageDataUrl(value: unknown): ValidatedPageImage {
  if (typeof value !== "string") {
    throw new TypeError("Page image must be a base64 data URL.");
  }
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(
    value,
  );
  if (!match) {
    throw new TypeError("Only base64 PNG, JPEG, and WebP page images are accepted.");
  }
  const mimeType = match[1] as ValidatedPageImage["mimeType"];
  const encoded = match[2].replace(/\s/g, "");
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.length === 0 || bytes.length > MAX_PAGE_IMAGE_BYTES) {
    throw new RangeError("Page image must be no larger than 2 MB.");
  }
  const png = bytes.length >= 8 && bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  const jpeg =
    bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const webp =
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP";
  const magicMatches =
    (mimeType === "image/png" && png) ||
    (mimeType === "image/jpeg" && jpeg) ||
    (mimeType === "image/webp" && webp);
  if (!magicMatches) {
    throw new TypeError("Page image content does not match its declared MIME type.");
  }
  return { mimeType, bytes };
}

function comparable(value: string): string {
  return value
    .normalize("NFKD")
    .toLocaleLowerCase("en-US")
    .replace(/[^a-z0-9]+/g, "");
}

export function evidenceSupportsValue(
  value: string,
  evidenceTokens: readonly EvidenceToken[],
): boolean {
  const expected = comparable(value);
  if (expected.length === 0 || evidenceTokens.length === 0) return false;
  const observed = comparable(evidenceTokens.map((token) => token.text).join(" "));
  return observed.includes(expected) || expected.includes(observed);
}

function normalizeFieldValue(
  fieldName: ExtractableFieldName,
  value: string,
): string | null {
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return null;
  if (MONEY_FIELDS.has(fieldName) || NUMBER_FIELDS.has(fieldName)) {
    try {
      const amount = new Decimal(trimmed.replaceAll(",", "").replace("$", ""));
      if (!amount.isFinite() || amount.isNegative()) return null;
      return MONEY_FIELDS.has(fieldName)
        ? amount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)
        : amount.toString();
    } catch {
      return null;
    }
  }
  if (FREQUENCY_FIELDS.has(fieldName)) {
    const key = comparable(trimmed);
    const aliases: Record<string, string> = {
      weekly: "weekly",
      everyweek: "weekly",
      biweekly: "biweekly",
      everytwoweeks: "biweekly",
      fortnightly: "biweekly",
      semimonthly: "semimonthly",
      twiceamonth: "semimonthly",
      monthly: "monthly",
      everymonth: "monthly",
    };
    return aliases[key] ?? null;
  }
  return trimmed;
}

export function calibrateConfidenceBand(
  confidence: number,
  measuredHighPrecision = 0,
): ConfidenceBand {
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    return "abstain";
  }
  if (confidence >= 0.9) {
    return measuredHighPrecision >= REQUIRED_HIGH_CONFIDENCE_PRECISION
      ? "high"
      : "medium";
  }
  if (confidence >= 0.65) return "medium";
  return "low";
}

function abstainedField(input: {
  fieldName: ExtractableFieldName;
  documentId: string;
  evidenceTokenIds?: string[];
  reason: string;
}): ExtractedField {
  return {
    id: `${input.documentId}:${input.fieldName}`,
    fieldName: input.fieldName,
    label: FIELD_LABELS[input.fieldName],
    value: null,
    normalizedValue: null,
    evidenceTokenIds: input.evidenceTokenIds ?? [],
    confidence: null,
    confidenceBand: "abstain",
    status: "abstained",
    sourceDocumentId: input.documentId,
    abstainReason: input.reason,
  };
}

export function validateModelExtraction(input: {
  documentId: string;
  expectedDocumentKind?: DocumentKind;
  candidate: ModelExtractionCandidate;
  tokens: readonly EvidenceToken[];
  measuredHighPrecision?: number;
}): ExtractionResult {
  const warnings: string[] = [];
  const documentKind =
    input.expectedDocumentKind && input.expectedDocumentKind !== "unknown"
      ? input.expectedDocumentKind
      : input.candidate.documentKind;
  if (documentKind === "unknown" || !FIELD_ALLOWLIST[documentKind]) {
    return {
      documentId: input.documentId,
      documentKind: "unknown",
      fields: [],
      warnings: ["Document type could not be established; no fields were used."],
      mode: "safe abstention",
    };
  }
  if (
    input.expectedDocumentKind &&
    input.expectedDocumentKind !== "unknown" &&
    input.candidate.documentKind !== input.expectedDocumentKind
  ) {
    warnings.push(
      "The detected document type conflicted with the supplied type; the supplied allowlist was enforced.",
    );
  }
  const allowed = new Set<ExtractableFieldName>(FIELD_ALLOWLIST[documentKind]);
  const tokenById = new Map(input.tokens.map((token) => [token.id, token]));
  const grouped = new Map<ExtractableFieldName, ModelFieldCandidate[]>();
  for (const field of input.candidate.fields) {
    if (!allowed.has(field.fieldName as ExtractableFieldName)) {
      warnings.push(`A non-allowlisted field was discarded: ${field.fieldName}.`);
      continue;
    }
    const name = field.fieldName as ExtractableFieldName;
    grouped.set(name, [...(grouped.get(name) ?? []), field]);
  }

  const fields: ExtractedField[] = [];
  for (const [fieldName, candidates] of grouped) {
    const normalizedCandidates = candidates.map((candidate) =>
      normalizeFieldValue(fieldName, candidate.value),
    );
    if (
      normalizedCandidates.some((value) => value === null) ||
      new Set(normalizedCandidates).size > 1
    ) {
      fields.push(
        abstainedField({
          fieldName,
          documentId: input.documentId,
          reason: "Conflicting or invalid values were returned for this field.",
        }),
      );
      warnings.push(`${FIELD_LABELS[fieldName]} was withheld because values conflicted.`);
      continue;
    }
    const candidate = candidates[0];
    const uniqueEvidenceIds = [...new Set(candidate.evidenceTokenIds)];
    const evidence = uniqueEvidenceIds
      .map((id) => tokenById.get(id))
      .filter((token): token is EvidenceToken => Boolean(token));
    if (
      evidence.length !== uniqueEvidenceIds.length ||
      !evidenceSupportsValue(candidate.value, evidence)
    ) {
      fields.push(
        abstainedField({
          fieldName,
          documentId: input.documentId,
          evidenceTokenIds: evidence.map((token) => token.id),
          reason: "Returned evidence tokens did not directly support the value.",
        }),
      );
      warnings.push(`${FIELD_LABELS[fieldName]} was withheld because evidence did not match.`);
      continue;
    }
    const confidenceBand = calibrateConfidenceBand(
      candidate.confidence,
      input.measuredHighPrecision ?? 0,
    );
    if (confidenceBand === "abstain") {
      fields.push(
        abstainedField({
          fieldName,
          documentId: input.documentId,
          evidenceTokenIds: uniqueEvidenceIds,
          reason: "The confidence value was invalid.",
        }),
      );
      continue;
    }
    fields.push({
      id: `${input.documentId}:${fieldName}`,
      fieldName,
      label: FIELD_LABELS[fieldName],
      value: candidate.value.trim(),
      normalizedValue: normalizedCandidates[0],
      evidenceTokenIds: uniqueEvidenceIds,
      confidence: candidate.confidence,
      confidenceBand,
      status: "candidate",
      sourceDocumentId: input.documentId,
    });
  }
  return {
    documentId: input.documentId,
    documentKind,
    fields,
    warnings,
    mode: "live",
  };
}

export function parseModelExtraction(value: unknown): ModelExtractionCandidate | null {
  if (!isObject(value)) return null;
  const documentKind = value.documentKind;
  if (
    documentKind !== "pay_stub" &&
    documentKind !== "benefit_letter" &&
    documentKind !== "verification_of_employment" &&
    documentKind !== "unknown"
  ) {
    return null;
  }
  if (!Array.isArray(value.fields) || value.fields.length > 30) return null;
  const fields: ModelFieldCandidate[] = [];
  for (const raw of value.fields) {
    if (
      !isObject(raw) ||
      typeof raw.fieldName !== "string" ||
      typeof raw.value !== "string" ||
      raw.value.length > 500 ||
      !Array.isArray(raw.evidenceTokenIds) ||
      raw.evidenceTokenIds.some((id) => typeof id !== "string") ||
      typeof raw.confidence !== "number"
    ) {
      return null;
    }
    fields.push({
      fieldName: raw.fieldName,
      value: raw.value,
      evidenceTokenIds: raw.evidenceTokenIds as string[],
      confidence: raw.confidence,
    });
  }
  return { documentKind, fields };
}

export function safeAbstention(
  documentId: string,
  warning: string,
  documentKind: DocumentKind = "unknown",
): ExtractionResult {
  return {
    documentId,
    documentKind,
    fields: [],
    warnings: [warning],
    mode: "safe abstention",
  };
}
