import type { ChecklistItem, ChecklistStatus } from "./types";

const DAY_MS = 86_400_000;

export interface VerificationEvidence {
  present: boolean;
  confirmed: boolean;
  verificationDate?: string;
}

export interface ChecklistInput {
  anticipatedMoveInDate: string;
  payStubs: {
    confirmedCount: number;
    consecutive: boolean;
  };
  employmentVerification: VerificationEvidence;
  recurringIncomeVerification: VerificationEvidence;
  assetVerification: VerificationEvidence;
  applicationAndTicq: {
    present: boolean;
    confirmed: boolean;
  };
  conditionalDocuments: {
    applicable: boolean;
    present: boolean;
    confirmed: boolean;
  };
}

function dateOnly(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

export function thirdPartyVerificationStatus(
  verificationDate: string | undefined,
  anticipatedMoveInDate: string,
): ChecklistStatus {
  if (!verificationDate) return "needs confirmation";
  const verified = dateOnly(verificationDate);
  const moveIn = dateOnly(anticipatedMoveInDate);
  if (verified === null || moveIn === null) return "needs confirmation";
  const ageInDays = Math.floor((moveIn - verified) / DAY_MS);
  if (ageInDays < 0) return "needs confirmation";
  return ageInDays <= 120
    ? "ready for human review"
    : "outside verification window";
}

function evidenceStatus(
  evidence: VerificationEvidence,
  anticipatedMoveInDate: string,
): ChecklistStatus {
  if (!evidence.present) return "missing";
  if (!evidence.confirmed) return "needs confirmation";
  return thirdPartyVerificationStatus(
    evidence.verificationDate,
    anticipatedMoveInDate,
  );
}

export function buildChecklist(input: ChecklistInput): ChecklistItem[] {
  const payStubStatus: ChecklistStatus =
    input.payStubs.confirmedCount < 3
      ? "missing"
      : input.payStubs.consecutive
        ? "ready for human review"
        : "needs confirmation";
  const applicationStatus: ChecklistStatus = !input.applicationAndTicq.present
    ? "missing"
    : input.applicationAndTicq.confirmed
      ? "ready for human review"
      : "needs confirmation";
  const conditionalStatus: ChecklistStatus = !input.conditionalDocuments.applicable
    ? "not applicable"
    : !input.conditionalDocuments.present
      ? "missing"
      : input.conditionalDocuments.confirmed
        ? "ready for human review"
        : "needs confirmation";

  return [
    {
      id: "three-month-pay-stubs",
      label: "Three months of current, consecutive pay stubs",
      description:
        "Confirm three current and consecutive months. The 120-day third-party-verification window is not applied to every pay stub.",
      status: payStubStatus,
      citationIds: ["CTCAC-MANUAL-WAGE-DOCS"],
      thirdPartyVerification: false,
    },
    {
      id: "separate-voe",
      label: "Separate verification of employment",
      description:
        "A third-party employment verification is reviewed separately from pay stubs.",
      status: evidenceStatus(
        input.employmentVerification,
        input.anticipatedMoveInDate,
      ),
      citationIds: ["CTCAC-MANUAL-WAGE-DOCS", "CTCAC-MANUAL-120-DAYS"],
      thirdPartyVerification: true,
    },
    {
      id: "recurring-income-verification",
      label: "Recurring income verification",
      description:
        "Confirm each recurring income source using current third-party information.",
      status: evidenceStatus(
        input.recurringIncomeVerification,
        input.anticipatedMoveInDate,
      ),
      citationIds: ["CTCAC-MANUAL-120-DAYS"],
      thirdPartyVerification: true,
    },
    {
      id: "asset-verification",
      label: "Asset verification",
      description:
        "Asset treatment requires human review and current third-party verification where required.",
      status: evidenceStatus(
        input.assetVerification,
        input.anticipatedMoveInDate,
      ),
      citationIds: ["CTCAC-MANUAL-120-DAYS"],
      thirdPartyVerification: true,
    },
    {
      id: "application-ticq",
      label: "Application and TIC questionnaire",
      description:
        "Confirm that the application and tenant income certification questionnaire are complete for human review.",
      status: applicationStatus,
      citationIds: ["CTCAC-MANUAL-CERTIFICATION"],
      thirdPartyVerification: false,
    },
    {
      id: "conditional-documents",
      label: "Conditional documents",
      description:
        "Student, asset, self-employment, and other conditional reviews remain with property staff.",
      status: conditionalStatus,
      citationIds: ["CTCAC-MANUAL-CERTIFICATION"],
      thirdPartyVerification: false,
    },
  ];
}

