import { describe, expect, it } from "vitest";

import {
  calibrateConfidenceBand,
  validateEvidenceTokens,
  validateModelExtraction,
  validatePageImageDataUrl,
} from "./extraction";
import type { EvidenceToken } from "./types";

const tokens: EvidenceToken[] = [
  {
    id: "p1-gross-label",
    page: 1,
    text: "Gross Pay",
    bbox: { x: 0.1, y: 0.2, width: 0.1, height: 0.03 },
  },
  {
    id: "p1-gross-value",
    page: 1,
    text: "$2,310.00",
    bbox: { x: 0.3, y: 0.2, width: 0.1, height: 0.03 },
  },
];

describe("model extraction validation", () => {
  it("keeps an allowlisted field only when exact evidence supports it", () => {
    const result = validateModelExtraction({
      documentId: "fixture-pay-01",
      expectedDocumentKind: "pay_stub",
      candidate: {
        documentKind: "pay_stub",
        fields: [
          {
            fieldName: "current_gross",
            value: "$2,310.00",
            evidenceTokenIds: ["p1-gross-label", "p1-gross-value"],
            confidence: 0.98,
          },
          {
            fieldName: "account_number",
            value: "99999999",
            evidenceTokenIds: ["p1-gross-value"],
            confidence: 0.99,
          },
        ],
      },
      tokens,
      measuredHighPrecision: 0.97,
    });
    expect(result.fields).toHaveLength(1);
    expect(result.fields[0]).toMatchObject({
      fieldName: "current_gross",
      normalizedValue: "2310.00",
      status: "candidate",
      confidenceBand: "high",
    });
    expect(result.warnings.join(" ")).toMatch(/non-allowlisted/i);
  });

  it("abstains when evidence IDs are missing or text does not match", () => {
    const result = validateModelExtraction({
      documentId: "fixture-pay-02",
      candidate: {
        documentKind: "pay_stub",
        fields: [
          {
            fieldName: "current_gross",
            value: "$9,999.00",
            evidenceTokenIds: ["p1-gross-value"],
            confidence: 0.99,
          },
        ],
      },
      tokens,
    });
    expect(result.fields[0]).toMatchObject({
      value: null,
      normalizedValue: null,
      status: "abstained",
      confidenceBand: "abstain",
    });
  });

  it("abstains on conflicting candidates for one field", () => {
    const result = validateModelExtraction({
      documentId: "fixture-pay-03",
      candidate: {
        documentKind: "pay_stub",
        fields: [
          {
            fieldName: "current_gross",
            value: "2310.00",
            evidenceTokenIds: ["p1-gross-value"],
            confidence: 0.99,
          },
          {
            fieldName: "current_gross",
            value: "2400.00",
            evidenceTokenIds: ["p1-gross-value"],
            confidence: 0.99,
          },
        ],
      },
      tokens,
    });
    expect(result.fields).toHaveLength(1);
    expect(result.fields[0].status).toBe("abstained");
  });

  it("downgrades high confidence when measured precision is below 97%", () => {
    expect(calibrateConfidenceBand(0.99, 0.969)).toBe("medium");
    expect(calibrateConfidenceBand(0.99, 0.97)).toBe("high");
  });
});

describe("untrusted input validation", () => {
  it("rejects invalid and duplicate token IDs", () => {
    const result = validateEvidenceTokens([
      tokens[0],
      { ...tokens[0], text: "duplicate" },
    ]);
    expect(result.issues).toHaveLength(1);
  });

  it("rejects MIME spoofing and over-size images", () => {
    const fakePng = `data:image/png;base64,${Buffer.from("not a png").toString("base64")}`;
    expect(() => validatePageImageDataUrl(fakePng)).toThrow(/MIME type/i);
    const large = Buffer.concat([
      Buffer.from("89504e470d0a1a0a", "hex"),
      Buffer.alloc(2 * 1024 * 1024),
    ]);
    expect(() =>
      validatePageImageDataUrl(`data:image/png;base64,${large.toString("base64")}`),
    ).toThrow(/2 MB/i);
  });
});
