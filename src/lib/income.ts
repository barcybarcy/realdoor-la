import Decimal from "decimal.js";

import type {
  IncomeComponent,
  PaymentFrequency,
  ThresholdScenario,
} from "./types";

export const LA_2026_SIXTY_PERCENT_LIMITS = Object.freeze({
  1: "69960.00",
  2: "79980.00",
  3: "89940.00",
  4: "99960.00",
  5: "107940.00",
  6: "115920.00",
  7: "123900.00",
  8: "132000.00",
} as const);

export const PERIODS_PER_YEAR: Readonly<Record<PaymentFrequency, number>> =
  Object.freeze({
    weekly: 52,
    biweekly: 26,
    semimonthly: 24,
    monthly: 12,
  });

export type HouseholdSize = keyof typeof LA_2026_SIXTY_PERCENT_LIMITS;

export type ComparisonRelationship =
  | "documented amount below reference"
  | "documented amount equals reference"
  | "documented amount above reference";

export interface IncomeCalculationLine {
  sourceKey: string;
  label: string;
  formula: string;
  annualAmount: string;
  sourceDocumentIds: string[];
}

export interface IncomeCalculation {
  state: "calculated" | "indeterminate";
  totalAnnualAmount: string | null;
  referenceAnnualAmount: string;
  relationship: ComparisonRelationship | null;
  lines: IncomeCalculationLine[];
  warnings: string[];
  formula: string | null;
}

function money(value: Decimal): string {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

function parseNonnegativeAmount(value: string | null | undefined): Decimal | null {
  if (value === null || value === undefined || value.trim() === "") return null;
  try {
    const parsed = new Decimal(value.replaceAll(",", "").replace("$", "").trim());
    return parsed.isFinite() && parsed.greaterThanOrEqualTo(0) ? parsed : null;
  } catch {
    return null;
  }
}

export function getThresholdScenario(householdSize: HouseholdSize): ThresholdScenario {
  const referenceAnnualAmount = LA_2026_SIXTY_PERCENT_LIMITS[householdSize];
  if (!referenceAnnualAmount) {
    throw new RangeError("Household size must be an integer from 1 through 8.");
  }
  return {
    id: "juniper-court-2026-40-60",
    propertyName: "Juniper Court",
    jurisdiction: "Los Angeles County, California",
    householdSize,
    referenceAnnualAmount,
    limitBand: "60%",
    effectiveDate: "2026-05-01",
    placedInServiceDate: "2026-06-15",
    election: "40-60",
    applicantContext: "new applicant",
    citationId: "CTCAC-2026-LA-60",
  };
}

function indeterminate(
  scenario: ThresholdScenario,
  warnings: string[],
): IncomeCalculation {
  return {
    state: "indeterminate",
    totalAnnualAmount: null,
    referenceAnnualAmount: scenario.referenceAnnualAmount,
    relationship: null,
    lines: [],
    warnings,
    formula: null,
  };
}

/**
 * Recomputes from the immutable component list. YTD values are retained on the
 * component for human verification but never enter an arithmetic expression.
 */
export function calculateAnnualIncome(
  components: readonly IncomeComponent[],
  scenario: ThresholdScenario,
): IncomeCalculation {
  const warnings: string[] = [];
  if (components.length === 0) {
    return indeterminate(scenario, ["No confirmed income source is available."]);
  }

  const incomplete = components.filter(
    (component) =>
      component.required && component.confirmationState !== "confirmed",
  );
  if (incomplete.length > 0) {
    return indeterminate(
      scenario,
      incomplete.map(
        (component) => `${component.label} still needs human confirmation.`,
      ),
    );
  }

  const confirmed = components.filter(
    (component) => component.confirmationState === "confirmed",
  );
  const lines: IncomeCalculationLine[] = [];
  const paySourceKeys = new Set(
    confirmed
      .filter((component) => component.sourceKind === "pay_stub")
      .map((component) => component.sourceKey),
  );

  const payGroups = new Map<string, IncomeComponent[]>();
  const payFrequencyBySource = new Map<string, PaymentFrequency>();
  for (const component of confirmed.filter(
    (candidate) => candidate.sourceKind === "pay_stub",
  )) {
    if (!component.frequency) {
      return indeterminate(scenario, [
        `${component.label} has no confirmed payment frequency.`,
      ]);
    }
    const priorFrequency = payFrequencyBySource.get(component.sourceKey);
    if (priorFrequency && priorFrequency !== component.frequency) {
      return indeterminate(scenario, [
        `${component.label} has conflicting confirmed payment frequencies.`,
      ]);
    }
    payFrequencyBySource.set(component.sourceKey, component.frequency);
    const key = `${component.sourceKey}::${component.frequency}`;
    payGroups.set(key, [...(payGroups.get(key) ?? []), component]);
  }

  for (const group of payGroups.values()) {
    const first = group[0];
    const periods = new Map<string, IncomeComponent>();
    for (const component of group) {
      const periodKey = component.periodKey?.trim() || component.id;
      const existing = periods.get(periodKey);
      if (!existing) {
        periods.set(periodKey, component);
        continue;
      }
      const existingAmount = parseNonnegativeAmount(existing.grossAmount);
      const candidateAmount = parseNonnegativeAmount(component.grossAmount);
      if (
        !existingAmount ||
        !candidateAmount ||
        !existingAmount.equals(candidateAmount)
      ) {
        return indeterminate(scenario, [
          `${first.label} has conflicting confirmed values for pay period ${periodKey}.`,
        ]);
      }
      warnings.push(`Duplicate pay period ${periodKey} was counted once.`);
    }

    const amounts = [...periods.values()].map((component) =>
      parseNonnegativeAmount(component.grossAmount),
    );
    if (amounts.some((amount) => amount === null)) {
      return indeterminate(scenario, [
        `${first.label} has a missing or invalid confirmed gross amount.`,
      ]);
    }
    const total = (amounts as Decimal[]).reduce(
      (sum, amount) => sum.plus(amount),
      new Decimal(0),
    );
    const average = total.dividedBy(amounts.length);
    const multiplier = PERIODS_PER_YEAR[first.frequency!];
    const annual = average.times(multiplier);
    lines.push({
      sourceKey: first.sourceKey,
      label: first.label,
      formula: `${money(total)} / ${amounts.length} pay period${amounts.length === 1 ? "" : "s"} × ${multiplier}`,
      annualAmount: money(annual),
      sourceDocumentIds: [...new Set(group.map((item) => item.sourceDocumentId))],
    });
  }

  const recurringBySource = new Map<string, IncomeComponent>();
  for (const component of confirmed.filter(
    (candidate) => candidate.sourceKind === "benefit_letter",
  )) {
    if (!component.frequency) {
      return indeterminate(scenario, [
        `${component.label} has no confirmed payment frequency.`,
      ]);
    }
    if (paySourceKeys.has(component.sourceKey)) {
      warnings.push(
        `${component.label} matched an already annualized source and was not added again.`,
      );
      continue;
    }
    const existing = recurringBySource.get(component.sourceKey);
    if (existing) {
      const sameAmount = parseNonnegativeAmount(existing.grossAmount)?.equals(
        parseNonnegativeAmount(component.grossAmount) ?? new Decimal(-1),
      );
      if (!sameAmount || existing.frequency !== component.frequency) {
        return indeterminate(scenario, [
          `${component.label} has conflicting confirmed recurring-income values.`,
        ]);
      }
      warnings.push(`${component.label} was identified as a duplicate income source.`);
      continue;
    }
    recurringBySource.set(component.sourceKey, component);
  }

  for (const component of recurringBySource.values()) {
    const gross = parseNonnegativeAmount(component.grossAmount);
    if (!gross) {
      return indeterminate(scenario, [
        `${component.label} has a missing or invalid confirmed gross amount.`,
      ]);
    }
    const multiplier = PERIODS_PER_YEAR[component.frequency!];
    lines.push({
      sourceKey: component.sourceKey,
      label: component.label,
      formula: `${money(gross)} × ${multiplier}`,
      annualAmount: money(gross.times(multiplier)),
      sourceDocumentIds: [component.sourceDocumentId],
    });
  }

  for (const component of confirmed.filter(
    (candidate) => candidate.sourceKind === "verification_of_employment",
  )) {
    if (paySourceKeys.has(component.sourceKey)) {
      warnings.push(
        `${component.label} was used as verification and was not added again.`,
      );
      continue;
    }
    const projected = parseNonnegativeAmount(component.expectedAnnualAmount);
    if (!projected) {
      if (component.required) {
        return indeterminate(scenario, [
          `${component.label} has no confirmed annual projection.`,
        ]);
      }
      continue;
    }
    lines.push({
      sourceKey: component.sourceKey,
      label: component.label,
      formula: `${money(projected)} annual projection`,
      annualAmount: money(projected),
      sourceDocumentIds: [component.sourceDocumentId],
    });
  }

  if (lines.length === 0) {
    return indeterminate(scenario, [
      "Confirmed documents do not contain an amount that can be annualized.",
    ]);
  }
  const total = lines.reduce(
    (sum, line) => sum.plus(line.annualAmount),
    new Decimal(0),
  );
  const reference = new Decimal(scenario.referenceAnnualAmount);
  const relationship: ComparisonRelationship = total.lessThan(reference)
    ? "documented amount below reference"
    : total.greaterThan(reference)
      ? "documented amount above reference"
      : "documented amount equals reference";
  return {
    state: "calculated",
    totalAnnualAmount: money(total),
    referenceAnnualAmount: money(reference),
    relationship,
    lines,
    warnings,
    formula: lines.map((line) => line.annualAmount).join(" + "),
  };
}

export function applyIncomeCorrection(
  components: readonly IncomeComponent[],
  componentId: string,
  patch: Partial<
    Pick<
      IncomeComponent,
      | "grossAmount"
      | "frequency"
      | "periodKey"
      | "expectedAnnualAmount"
      | "confirmationState"
    >
  >,
): IncomeComponent[] {
  let found = false;
  const next = components.map((component) => {
    if (component.id !== componentId) return component;
    found = true;
    return { ...component, ...patch };
  });
  if (!found) throw new RangeError(`Unknown income component: ${componentId}`);
  return next;
}
