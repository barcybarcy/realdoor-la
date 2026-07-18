import { describe, expect, it } from "vitest";

import {
  applyIncomeCorrection,
  calculateAnnualIncome,
  getThresholdScenario,
  LA_2026_SIXTY_PERCENT_LIMITS,
} from "./income";
import type { IncomeComponent, PaymentFrequency } from "./types";

function payStub(
  id: string,
  grossAmount: string,
  frequency: PaymentFrequency = "biweekly",
  overrides: Partial<IncomeComponent> = {},
): IncomeComponent {
  return {
    id,
    sourceDocumentId: `document-${id}`,
    sourceKind: "pay_stub",
    sourceKey: "employer:sunrise-market",
    label: "Sunrise Market wages",
    required: true,
    confirmationState: "confirmed",
    grossAmount,
    frequency,
    periodKey: id,
    ytdGross: "999999.99",
    ...overrides,
  };
}

describe("CTCAC threshold lookup", () => {
  it("returns every pinned one-through-eight household value", () => {
    const expected = [
      "69960.00",
      "79980.00",
      "89940.00",
      "99960.00",
      "107940.00",
      "115920.00",
      "123900.00",
      "132000.00",
    ];
    expect(Object.values(LA_2026_SIXTY_PERCENT_LIMITS)).toEqual(expected);
    expected.forEach((amount, index) => {
      expect(getThresholdScenario((index + 1) as 1).referenceAnnualAmount).toBe(
        amount,
      );
    });
  });

  it("rejects unsupported household sizes", () => {
    expect(() => getThresholdScenario(9 as 8)).toThrow(RangeError);
  });
});

describe("deterministic annualization", () => {
  it.each([
    ["weekly", "5200.00"],
    ["biweekly", "2600.00"],
    ["semimonthly", "2400.00"],
    ["monthly", "1200.00"],
  ] as const)("uses the exact %s cycle", (frequency, expected) => {
    const result = calculateAnnualIncome(
      [payStub("period-1", "100.00", frequency)],
      getThresholdScenario(4),
    );
    expect(result.totalAnnualAmount).toBe(expected);
  });

  it("averages confirmed pay periods, ignores YTD, and counts duplicates once", () => {
    const components = [
      payStub("one", "2000.00", "biweekly", { periodKey: "2026-05-A" }),
      payStub("duplicate", "2000.00", "biweekly", {
        periodKey: "2026-05-A",
      }),
      payStub("two", "2200.00", "biweekly", { periodKey: "2026-05-B" }),
    ];
    const result = calculateAnnualIncome(components, getThresholdScenario(4));
    expect(result.state).toBe("calculated");
    expect(result.totalAnnualAmount).toBe("54600.00");
    expect(result.formula).toBe("54600.00");
    expect(result.warnings).toContain(
      "Duplicate pay period 2026-05-A was counted once.",
    );
  });

  it("stops on conflicting values for the same pay period", () => {
    const result = calculateAnnualIncome(
      [
        payStub("one", "2000", "biweekly", { periodKey: "same" }),
        payStub("two", "2100", "biweekly", { periodKey: "same" }),
      ],
      getThresholdScenario(4),
    );
    expect(result.state).toBe("indeterminate");
    expect(result.totalAnnualAmount).toBeNull();
  });

  it("stops while any required source needs confirmation", () => {
    const result = calculateAnnualIncome(
      [payStub("one", "2000", "biweekly", { confirmationState: "needs confirmation" })],
      getThresholdScenario(4),
    );
    expect(result.state).toBe("indeterminate");
    expect(result.warnings[0]).toMatch(/human confirmation/i);
  });

  it("propagates a correction by recomputing from immutable components", () => {
    const original = [payStub("one", "2000.00")];
    const before = calculateAnnualIncome(original, getThresholdScenario(4));
    const corrected = applyIncomeCorrection(original, "one", {
      grossAmount: "2100.00",
    });
    const after = calculateAnnualIncome(corrected, getThresholdScenario(4));
    expect(before.totalAnnualAmount).toBe("52000.00");
    expect(after.totalAnnualAmount).toBe("54600.00");
    expect(original[0].grossAmount).toBe("2000.00");
  });

  it("does not add a VOE projection twice for an employer represented by pay stubs", () => {
    const voe: IncomeComponent = {
      id: "voe",
      sourceDocumentId: "document-voe",
      sourceKind: "verification_of_employment",
      sourceKey: "employer:sunrise-market",
      label: "Sunrise Market VOE",
      required: true,
      confirmationState: "confirmed",
      grossAmount: null,
      expectedAnnualAmount: "99000.00",
    };
    const result = calculateAnnualIncome(
      [payStub("one", "2000.00"), voe],
      getThresholdScenario(4),
    );
    expect(result.totalAnnualAmount).toBe("52000.00");
    expect(result.warnings.join(" ")).toMatch(/not added again/i);
  });
});

