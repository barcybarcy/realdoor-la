import { describe, expect, it } from "vitest";

import type { PreparedPage } from "@/client/evidence";
import type { ExtractionResult } from "@/lib/types";
import { mergeUploadedExtractions } from "./RealDoorApp";

function page(pageNumber: number, value: string): { result: ExtractionResult; page: PreparedPage } {
  const tokenId = `local:p${pageNumber}:t0001`;
  return {
    page: {
      page: pageNumber,
      imageDataUrl: "data:image/png;base64,AA==",
      method: "pdf-text",
      width: 612,
      height: 792,
      tokens: [{ id: tokenId, page: pageNumber, text: value, bbox: { x: 0.2, y: 0.3, width: 0.25, height: 0.04 } }],
    },
    result: {
      documentId: "local-document",
      documentKind: "pay_stub",
      mode: "live",
      warnings: [],
      fields: [{
        id: "local-document:current_gross",
        fieldName: "current_gross",
        label: "Current gross pay",
        value,
        normalizedValue: value,
        evidenceTokenIds: [tokenId],
        confidence: 0.95,
        confidenceBand: "medium",
        status: "candidate",
        sourceDocumentId: "local-document",
      }],
    },
  };
}

describe("local PDF page result merging", () => {
  it("marks different normalized values for the same field as a conflict", () => {
    const merged = mergeUploadedExtractions([page(1, "2500.00"), page(2, "2600.00")]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ id: "current-gross", conflict: true, confirmed: false, page: 1 });
    expect(merged[0].box.left).toBeCloseTo(20);
    expect(merged[0].box.top).toBeCloseTo(30);
    expect(merged[0].box.width).toBeCloseTo(25);
    expect(merged[0].box.height).toBeCloseTo(4);
  });

  it("does not flag repeated evidence when the normalized values match", () => {
    const merged = mergeUploadedExtractions([page(1, "2500.00"), page(2, "2500.00")]);
    expect(merged[0].conflict).toBe(false);
  });
});
