import { NextResponse } from "next/server";

import {
  loadSyntheticFixtureExtraction,
  verifyBundledSyntheticInput,
} from "../../../lib/demo-fixtures";
import {
  safeAbstention,
  validateEvidenceTokens,
  validatePageImageDataUrl,
} from "../../../lib/extraction";
import { extractWithOpenAI } from "../../../lib/openai-extraction";
import type { DocumentKind, ExtractionResult } from "../../../lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_REQUEST_CHARACTERS = 3_500_000;
const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
};

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function response(result: ExtractionResult, status = 200) {
  return NextResponse.json(result, { status, headers: NO_STORE_HEADERS });
}

function documentKind(value: unknown): DocumentKind | undefined {
  return value === "pay_stub" ||
    value === "benefit_letter" ||
    value === "verification_of_employment" ||
    value === "unknown"
    ? value
    : undefined;
}

export async function POST(request: Request) {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_REQUEST_CHARACTERS) {
    return response(
      safeAbstention("unreadable-document", "Request body exceeds the safe input limit."),
      413,
    );
  }
  let payload: Record<string, unknown>;
  try {
    const body = await request.text();
    if (body.length > MAX_REQUEST_CHARACTERS) {
      return response(
        safeAbstention("unreadable-document", "Request body exceeds the safe input limit."),
        413,
      );
    }
    const parsed = object(JSON.parse(body));
    if (!parsed) throw new TypeError("invalid request");
    payload = parsed;
  } catch {
    return response(
      safeAbstention("unreadable-document", "Request body must be valid JSON."),
      400,
    );
  }

  const metadata = object(payload.documentMetadata ?? payload.metadata) ?? {};
  const rawDocumentId = metadata.documentId ?? payload.documentId;
  const documentId =
    typeof rawDocumentId === "string" && /^[A-Za-z0-9._-]{1,100}$/.test(rawDocumentId)
      ? rawDocumentId
      : "unreadable-document";
  const expectedDocumentKind = documentKind(
    metadata.documentKind ?? metadata.documentKindHint ?? payload.documentKind,
  );
  const fixtureId = metadata.fixtureId ?? payload.fixtureId;
  const explicitlySynthetic = metadata.synthetic === true || payload.synthetic === true;
  if (!explicitlySynthetic || typeof fixtureId !== "string") {
    return response(
      safeAbstention(
        documentId,
        "This deployment accepts only bundled synthetic fixtures; real personal documents are blocked.",
        expectedDocumentKind,
      ),
      403,
    );
  }

  const tokenValidation = validateEvidenceTokens(
    payload.tokenCatalog ?? payload.tokens,
  );
  if (tokenValidation.issues.length > 0 || tokenValidation.tokens.length === 0) {
    return response(
      safeAbstention(
        documentId,
        tokenValidation.issues[0] ?? "Token catalog is empty.",
        expectedDocumentKind,
      ),
      400,
    );
  }
  const imageDataUrl = payload.pageImage ?? payload.imageDataUrl;
  let validatedImage;
  try {
    validatedImage = validatePageImageDataUrl(imageDataUrl);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Page image is invalid.";
    const status = error instanceof RangeError ? 413 : 415;
    return response(
      safeAbstention(documentId, message, expectedDocumentKind),
      status,
    );
  }

  const isBundledFixture = await verifyBundledSyntheticInput({
    fixtureId,
    mimeType: validatedImage.mimeType,
    imageBytes: validatedImage.bytes,
    tokens: tokenValidation.tokens,
  });
  if (!isBundledFixture) {
    return response(
      safeAbstention(
        documentId,
        "The image or token catalog does not match the named bundled synthetic fixture; processing was blocked.",
        expectedDocumentKind,
      ),
      403,
    );
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    const fixture = await loadSyntheticFixtureExtraction({
      fixtureId,
      documentId,
      expectedDocumentKind,
      tokens: tokenValidation.tokens,
    });
    if (fixture) return response(fixture);
    return response(
      safeAbstention(
        documentId,
        "No API key is configured and the requested ID is not a known bundled synthetic fixture.",
        expectedDocumentKind,
      ),
      503,
    );
  }

  const result = await extractWithOpenAI({
    apiKey,
    imageDataUrl: imageDataUrl as string,
    documentId,
    expectedDocumentKind,
    tokens: tokenValidation.tokens,
  });
  return response(result, result.mode === "safe abstention" ? 502 : 200);
}
