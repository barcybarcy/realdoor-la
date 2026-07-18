import { describe, expect, it } from "vitest";

import { buildChecklist, thirdPartyVerificationStatus } from "./checklist";

describe("third-party verification window", () => {
  it("includes the exact 120-day boundary", () => {
    expect(thirdPartyVerificationStatus("2026-05-01", "2026-08-29")).toBe(
      "ready for human review",
    );
  });

  it("marks day 121 outside the window", () => {
    expect(thirdPartyVerificationStatus("2026-04-30", "2026-08-29")).toBe(
      "outside verification window",
    );
  });

  it("does not treat future or malformed dates as current", () => {
    expect(thirdPartyVerificationStatus("2026-09-01", "2026-08-29")).toBe(
      "needs confirmation",
    );
    expect(thirdPartyVerificationStatus("not-a-date", "2026-08-29")).toBe(
      "needs confirmation",
    );
  });
});

describe("readiness checklist", () => {
  it("applies the 120-day rule only to third-party verification items", () => {
    const checklist = buildChecklist({
      anticipatedMoveInDate: "2026-08-29",
      payStubs: { confirmedCount: 3, consecutive: true },
      employmentVerification: {
        present: true,
        confirmed: true,
        verificationDate: "2026-04-30",
      },
      recurringIncomeVerification: { present: false, confirmed: false },
      assetVerification: {
        present: true,
        confirmed: false,
        verificationDate: "2026-08-01",
      },
      applicationAndTicq: { present: true, confirmed: true },
      conditionalDocuments: {
        applicable: false,
        present: false,
        confirmed: false,
      },
    });
    expect(checklist.find((item) => item.id === "three-month-pay-stubs")?.status).toBe(
      "ready for human review",
    );
    expect(checklist.find((item) => item.id === "separate-voe")?.status).toBe(
      "outside verification window",
    );
    expect(
      checklist.find((item) => item.id === "recurring-income-verification")?.status,
    ).toBe("missing");
    expect(checklist.find((item) => item.id === "asset-verification")?.status).toBe(
      "needs confirmation",
    );
    expect(checklist.find((item) => item.id === "conditional-documents")?.status).toBe(
      "not applicable",
    );
    expect(
      checklist.filter((item) => item.thirdPartyVerification).map((item) => item.id),
    ).toEqual([
      "separate-voe",
      "recurring-income-verification",
      "asset-verification",
    ]);
  });
});

