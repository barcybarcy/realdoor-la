export type DocumentKind =
  | "pay_stub"
  | "benefit_letter"
  | "verification_of_employment"
  | "unknown";

export interface NormalizedBBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EvidenceToken {
  id: string;
  page: number;
  text: string;
  bbox: NormalizedBBox;
}

export type ExtractableFieldName =
  | "applicant_name"
  | "employer_name"
  | "pay_period_start"
  | "pay_period_end"
  | "payment_date"
  | "current_gross"
  | "ytd_gross"
  | "hours"
  | "hourly_rate"
  | "pay_frequency"
  | "issuing_agency"
  | "benefit_type"
  | "letter_date"
  | "gross_benefit_amount"
  | "benefit_frequency"
  | "employment_start_date"
  | "expected_hours"
  | "expected_annual_income"
  | "signature_date";

export type ConfidenceBand = "high" | "medium" | "low" | "abstain";

export interface ExtractedField {
  id: string;
  fieldName: ExtractableFieldName;
  label: string;
  value: string | null;
  normalizedValue: string | null;
  evidenceTokenIds: string[];
  confidence: number | null;
  confidenceBand: ConfidenceBand;
  status: "candidate" | "abstained";
  sourceDocumentId: string;
  abstainReason?: string;
}

export interface ConfirmedField
  extends Omit<
    ExtractedField,
    "status" | "value" | "normalizedValue" | "confidenceBand"
  > {
  status: "confirmed" | "corrected";
  confirmedValue: string;
  normalizedConfirmedValue: string;
  confirmedAt: string;
  confidenceBand: Exclude<ConfidenceBand, "abstain">;
}

export type PaymentFrequency =
  | "weekly"
  | "biweekly"
  | "semimonthly"
  | "monthly";

export interface IncomeComponent {
  id: string;
  sourceDocumentId: string;
  sourceKind:
    | "pay_stub"
    | "benefit_letter"
    | "verification_of_employment";
  sourceKey: string;
  label: string;
  required: boolean;
  confirmationState: "confirmed" | "needs confirmation";
  grossAmount: string | null;
  frequency?: PaymentFrequency;
  periodKey?: string;
  expectedAnnualAmount?: string | null;
  ytdGross?: string | null;
}

export interface ThresholdScenario {
  id: "juniper-court-2026-40-60";
  propertyName: "Juniper Court";
  jurisdiction: "Los Angeles County, California";
  householdSize: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  referenceAnnualAmount: string;
  limitBand: "60%";
  effectiveDate: "2026-05-01";
  placedInServiceDate: "2026-06-15";
  election: "40-60";
  applicantContext: "new applicant";
  citationId: "CTCAC-2026-LA-60";
}

export interface RuleCitation {
  id: string;
  title: string;
  authority: "26 USC §42" | "CTCAC" | "IRS Form 8609";
  authorityRank: 1 | 2 | 3 | 4;
  sourceUrl: string;
  locator: string;
  page: string;
  version: string;
  effectiveDate: string;
  hash: string;
  text: string;
  tags: string[];
}

export type ChecklistStatus =
  | "ready for human review"
  | "missing"
  | "outside verification window"
  | "needs confirmation"
  | "not applicable";

export interface ChecklistItem {
  id: string;
  label: string;
  description: string;
  status: ChecklistStatus;
  citationIds: string[];
  thirdPartyVerification: boolean;
}

export type AuditAction =
  | "document added"
  | "field confirmed"
  | "field corrected"
  | "field abstained"
  | "calculation refreshed"
  | "packet exported"
  | "session deleted";

export interface AuditEvent {
  timestamp: string;
  action: AuditAction;
  fieldId?: string;
  ruleVersion: string;
}

export interface ReadinessPacket {
  packetVersion: "1.0";
  generatedAt: string;
  scenario: ThresholdScenario;
  confirmedProfile: ConfirmedField[];
  checklist: ChecklistItem[];
  citations: RuleCitation[];
  auditLog: AuditEvent[];
  includesSourceDocuments: boolean;
  includesEvidenceCrops: boolean;
  notice: string;
}

export interface ExtractionResult {
  documentId: string;
  documentKind: DocumentKind;
  fields: ExtractedField[];
  warnings: string[];
  mode: "live" | "demo fallback" | "safe abstention";
}

interface ExtractionRequestBase {
  pageImage: string;
  tokenCatalog: EvidenceToken[];
}

export interface FixtureExtractionRequest extends ExtractionRequestBase {
  documentMetadata: {
    source?: "bundled-fixture";
    documentId: string;
    documentKind: DocumentKind;
    fixtureId: string;
    synthetic: true;
  };
}

export interface LocalUploadExtractionRequest extends ExtractionRequestBase {
  documentMetadata: {
    source: "local-upload";
    documentId: string;
    documentKind: DocumentKind;
    pageNumber: number;
    synthetic: true;
  };
}

export type ExtractionRequest =
  | FixtureExtractionRequest
  | LocalUploadExtractionRequest;
