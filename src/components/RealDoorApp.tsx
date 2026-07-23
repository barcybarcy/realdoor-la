"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  CircleHelp,
  Clock3,
  Download,
  FileCheck2,
  FileText,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  Map as MapIcon,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  XCircle,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { buildReadinessPacket, downloadBytes, type PacketChecklistItem } from "@/client/packet";
import { prepareSyntheticPdf, prepareUploadedPdf, type PreparedPage } from "@/client/evidence";
import { calculateAnnualIncome, getThresholdScenario, type HouseholdSize } from "@/lib/income";
import type { DocumentKind, EvidenceToken, ExtractionRequest, ExtractionResult, IncomeComponent, PaymentFrequency } from "@/lib/types";

type Screen = "landing" | "consent" | "workspace";
type JourneyStep = "profile" | "understand" | "prepare" | "discover";
type FixtureKind = "standard" | "prompt-injection-01";

interface ScreenGuideProps {
  id: string;
  context: string;
  title: string;
  description: string;
  action: string;
  next: string;
}

interface ReviewField {
  id: string;
  label: string;
  value: string;
  source: string;
  confidence: "High" | "Medium";
  confirmed: boolean;
  box: { left: number; top: number; width: number; height: number };
  page?: number;
  evidenceText?: string;
  conflict?: boolean;
  edited?: boolean;
}

type UploadProgress = { stage: "idle" | "parsing" | "ocr" | "extracting" | "merging" | "done" | "error"; message: string };
const LOCAL_UPLOAD_UI = process.env.NODE_ENV !== "production";

const PAY_FREQUENCY_OPTIONS: ReadonlyArray<{ value: PaymentFrequency; label: string }> = [
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Biweekly" },
  { value: "semimonthly", label: "Semi-monthly" },
  { value: "monthly", label: "Monthly" },
];

function canonicalPayFrequency(value: string): PaymentFrequency | "" {
  const normalized = value.trim().toLowerCase().replace(/[\s-]/g, "");
  return PAY_FREQUENCY_OPTIONS.find((option) => option.value === normalized)?.value ?? "";
}

interface DiscoverProject {
  id: string;
  name: string;
  address: string;
  city: string;
  zip: string;
  latitude: number | null;
  longitude: number | null;
  units: number | null;
  bedrooms: Record<string, number>;
}

interface GoldFixture {
  id: string;
  kind: "pay_stub" | "benefit_letter" | "verification_of_employment";
  tokens: EvidenceToken[];
}

const LIMITS = [69_960, 79_980, 89_940, 99_960, 107_940, 115_920, 123_900, 132_000];

const INITIAL_FIELDS: ReviewField[] = [
  {
    id: "applicant-name",
    label: "Name",
    value: "Maria Rivera",
    source: "Pay stub bundle · page 1",
    confidence: "High",
    confirmed: false,
    box: { left: 40.1961, top: 19.3182, width: 50.6536, height: 2.7778 },
  },
  {
    id: "employer",
    label: "Employer",
    value: "Harbor Community Market",
    source: "Pay stub bundle · page 1",
    confidence: "High",
    confirmed: false,
    box: { left: 40.1961, top: 23.7374, width: 50.6536, height: 2.7778 },
  },
  {
    id: "pay-period",
    label: "Pay period",
    value: "03/01/2026 – 03/14/2026",
    source: "Pay stub bundle · page 1",
    confidence: "High",
    confirmed: false,
    box: { left: 40.1961, top: 28.1566, width: 50.6536, height: 7.197 },
  },
  {
    id: "pay-date",
    label: "Pay date",
    value: "03/20/2026",
    source: "Pay stub bundle · page 1",
    confidence: "High",
    confirmed: false,
    box: { left: 40.1961, top: 36.9949, width: 50.6536, height: 2.7778 },
  },
  {
    id: "current-gross",
    label: "Current gross",
    value: "2500.00",
    source: "Pay stub bundle · 6 unique pay periods",
    confidence: "High",
    confirmed: false,
    box: { left: 40.1961, top: 41.4141, width: 50.6536, height: 2.7778 },
  },
  {
    id: "ytd-gross",
    label: "YTD gross",
    value: "15000.00",
    source: "Pay stub bundle · page 1",
    confidence: "Medium",
    confirmed: false,
    box: { left: 40.1961, top: 45.8333, width: 50.6536, height: 2.7778 },
  },
  {
    id: "pay-frequency",
    label: "Pay frequency",
    value: "Biweekly",
    source: "Pay stub bundle · pay-period sequence",
    confidence: "High",
    confirmed: false,
    box: { left: 40.1961, top: 59.0909, width: 50.6536, height: 2.7778 },
  },
  {
    id: "benefit-gross",
    label: "Benefit gross",
    value: "900.00",
    source: "Benefit letter · page 1",
    confidence: "High",
    confirmed: false,
    box: { left: 40.1961, top: 32.5758, width: 50.6536, height: 2.7778 },
  },
  {
    id: "benefit-frequency",
    label: "Benefit frequency",
    value: "Monthly",
    source: "Benefit letter · page 1",
    confidence: "High",
    confirmed: false,
    box: { left: 40.1961, top: 36.9949, width: 50.6536, height: 2.7778 },
  },
];

const CITATIONS = [
  {
    id: "USC42-40-60",
    title: "26 USC §42(g)(1)(B) — 40–60 minimum set-aside",
    url: "https://uscode.house.gov/view.xhtml?req=%28title%3A26+section%3A42+edition%3Aprelim%29",
    effectiveDate: "2026 snapshot",
  },
  {
    id: "CTCAC-2026-LA-60",
    title: "CTCAC 2026 Income Limits — Los Angeles County, 60%",
    url: "https://www.treasurer.ca.gov/sites/default/files/ctcac/2026%20INCOME%20Limits%205-1-26%2B.pdf",
    effectiveDate: "Effective 2026-05-01",
  },
  {
    id: "CTCAC-2026-PIS-TRANSITION",
    title: "CTCAC 2026 Rent and Income Limit Memo",
    url: "https://www.treasurer.ca.gov/sites/default/files/ctcac/2026%20-%20Rent%20and%20Income%20Limit%20Memo.pdf",
    effectiveDate: "Published 2026",
  },
  {
    id: "CTCAC-MANUAL-WAGE-DOCS",
    title: "CTCAC Compliance Manual — income verification",
    url: "https://www.treasurer.ca.gov/ctcac/compliance/manual/manual.pdf",
  },
  {
    id: "CTCAC-MANUAL-120-DAYS",
    title: "CTCAC Compliance Manual — third-party verification window",
    url: "https://www.treasurer.ca.gov/ctcac/compliance/manual/manual.pdf",
  },
  {
    id: "CTCAC-MANUAL-CERTIFICATION",
    title: "CTCAC Compliance Manual — tenant file review",
    url: "https://www.treasurer.ca.gov/ctcac/compliance/manual/manual.pdf",
  },
  {
    id: "IRS-8609-LINE-10C",
    title: "IRS Form 8609 instructions — minimum set-aside election",
    url: "https://www.irs.gov/instructions/i8609",
  },
];

const CHECKLIST: PacketChecklistItem[] = [
  {
    label: "Current consecutive pay stubs",
    status: "ready for human review",
    note: "Six biweekly synthetic stubs cover three current consecutive months.",
  },
  {
    label: "Verification of employment (VOE)",
    status: "missing",
    note: "A separate third-party VOE is still needed for wage income review.",
  },
  {
    label: "Benefit income verification",
    status: "ready for human review",
    note: "Synthetic agency letter confirms a $900 monthly gross amount.",
  },
  {
    label: "Application and TICQ",
    status: "missing",
    note: "Complete the property application and tenant income certification questionnaire.",
  },
  {
    label: "Asset verification",
    status: "needs confirmation",
    note: "Confirm whether any asset verification is applicable with the property reviewer.",
  },
];

function localUploadChecklist(fields: ReviewField[]): PacketChecklistItem[] {
  const has = (...ids: string[]) => fields.some((field) => ids.includes(field.id));
  const complete = (...ids: string[]) => fields.some((field) => ids.includes(field.id) && field.confirmed);
  const item = (label: string, present: boolean, confirmed: boolean): PacketChecklistItem => ({
    label,
    status: present ? (confirmed ? "ready for human review" : "needs confirmation") : "not applicable",
    note: present
      ? confirmed ? "Extracted from the local synthetic PDF and confirmed by the user." : "Extracted from the local synthetic PDF but not yet confirmed."
      : "This document type was not provided in the local test.",
  });
  return [
    item("Pay document", has("current-gross", "pay-frequency"), complete("current-gross") && complete("pay-frequency")),
    item("Benefit verification", has("benefit-gross", "benefit-frequency"), complete("benefit-gross") && complete("benefit-frequency")),
    item("Verification of employment", has("expected-annual-income", "employment-start-date", "signature-date"), complete("expected-annual-income")),
    {
      label: "Application and property-specific requirements",
      status: "needs confirmation",
      note: "Not assessed from this local document. Confirm requirements with the property reviewer.",
    },
  ];
}

const DEFAULT_ANSWER = {
  mode: "answer" as const,
  text: "For this synthetic scenario, confirmed wage gross is averaged across unique pay periods and multiplied by 26 because the pay cycle is biweekly. The confirmed monthly benefit is multiplied by 12. YTD gross is used only as a cross-check and is not added again.",
  citationIds: ["CTCAC-MANUAL-WAGE-DOCS"],
};

function fixtureDataUrl(bytes: ArrayBuffer): string {
  const data = new Uint8Array(bytes);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    binary += String.fromCharCode(...data.subarray(offset, offset + chunkSize));
  }
  return `data:image/png;base64,${window.btoa(binary)}`;
}

async function requestSyntheticExtraction(fixtureId: string): Promise<{ result: ExtractionResult; fixture: GoldFixture }> {
  const [goldResponse, imageResponse] = await Promise.all([
    fetch("/fixtures/gold.json", { cache: "force-cache" }),
    fetch(`/fixtures/${fixtureId}.png`, { cache: "force-cache" }),
  ]);
  if (!goldResponse.ok || !imageResponse.ok) throw new Error("Synthetic fixture could not be loaded.");
  const gold = (await goldResponse.json()) as { fixtures: GoldFixture[] };
  const fixture = gold.fixtures.find((item) => item.id === fixtureId);
  if (!fixture) throw new Error("Synthetic fixture is missing from the gold catalog.");
  const pageImage = fixtureDataUrl(await imageResponse.arrayBuffer());
  const response = await fetch("/api/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({
      pageImage,
      tokenCatalog: fixture.tokens,
      documentMetadata: {
        documentId: fixtureId,
        documentKind: fixture.kind,
        fixtureId,
        synthetic: true,
      },
    }),
  });
  const result = (await response.json()) as ExtractionResult;
  if (!response.ok && result.mode !== "safe abstention") throw new Error("Synthetic extraction failed.");
  return { result, fixture };
}

async function requestUploadedPage(
  page: PreparedPage,
  documentId: string,
  documentKind: DocumentKind,
  signal: AbortSignal,
): Promise<{ result: ExtractionResult; page: PreparedPage }> {
  if (page.tokens.length === 0) {
    return {
      page,
      result: {
        documentId,
        documentKind,
        fields: [],
        warnings: [`Page ${page.page} contained no usable text and was safely skipped.`],
        mode: "safe abstention",
      },
    };
  }
  const body: ExtractionRequest = {
    pageImage: page.imageDataUrl,
    tokenCatalog: page.tokens,
    documentMetadata: {
      source: "local-upload",
      documentId,
      documentKind,
      pageNumber: page.page,
      synthetic: true,
    },
  };
  const response = await fetch("/api/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    signal,
    body: JSON.stringify(body),
  });
  const result = (await response.json()) as ExtractionResult;
  if (!response.ok && !(response.status === 502 && result.mode === "safe abstention")) {
    throw new Error(result.warnings[0] || `Page ${page.page} extraction failed.`);
  }
  return { result, page };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  run: (item: T, index: number) => Promise<R>,
) {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await run(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

const REVIEW_FIELD_IDS: Partial<Record<import("@/lib/types").ExtractableFieldName, string>> = {
  applicant_name: "applicant-name",
  employer_name: "employer",
  pay_period_start: "pay-period-start",
  pay_period_end: "pay-period-end",
  payment_date: "pay-date",
  current_gross: "current-gross",
  ytd_gross: "ytd-gross",
  hours: "hours",
  hourly_rate: "hourly-rate",
  pay_frequency: "pay-frequency",
  issuing_agency: "issuing-agency",
  benefit_type: "benefit-type",
  letter_date: "letter-date",
  gross_benefit_amount: "benefit-gross",
  benefit_frequency: "benefit-frequency",
  employment_start_date: "employment-start-date",
  expected_hours: "expected-hours",
  expected_annual_income: "expected-annual-income",
  signature_date: "signature-date",
};

function evidenceBox(tokens: EvidenceToken[]) {
  if (!tokens.length) return { left: 0, top: 0, width: 0, height: 0 };
  const left = Math.min(...tokens.map((token) => token.bbox.x));
  const top = Math.min(...tokens.map((token) => token.bbox.y));
  const right = Math.max(...tokens.map((token) => token.bbox.x + token.bbox.width));
  const bottom = Math.max(...tokens.map((token) => token.bbox.y + token.bbox.height));
  return { left: left * 100, top: top * 100, width: (right - left) * 100, height: (bottom - top) * 100 };
}

export function mergeUploadedExtractions(
  extractions: Array<{ result: ExtractionResult; page: PreparedPage }>,
) {
  const candidates = new Map<string, Array<{ field: ExtractionResult["fields"][number]; page: PreparedPage }>>();
  for (const extraction of extractions) {
    for (const field of extraction.result.fields) {
      if (field.status !== "candidate" || !field.normalizedValue) continue;
      candidates.set(field.fieldName, [...(candidates.get(field.fieldName) ?? []), { field, page: extraction.page }]);
    }
  }
  return [...candidates.entries()].map(([fieldName, matches]) => {
    const first = matches[0];
    const values = new Set(matches.map(({ field }) => field.normalizedValue));
    const conflict = values.size > 1;
    const tokenIds = new Set(first.field.evidenceTokenIds);
    const tokens = first.page.tokens.filter((token) => tokenIds.has(token.id));
    return {
      id: REVIEW_FIELD_IDS[fieldName as keyof typeof REVIEW_FIELD_IDS] ?? fieldName.replaceAll("_", "-"),
      label: first.field.label,
      value: first.field.normalizedValue ?? first.field.value ?? "",
      source: `Local test PDF · page ${first.page.page}`,
      confidence: first.field.confidenceBand === "high" ? "High" : "Medium",
      confirmed: false,
      box: evidenceBox(tokens),
      page: first.page.page,
      evidenceText: tokens.map((token) => token.text).join(" "),
      conflict,
    } satisfies ReviewField;
  });
}

function confirmedCalculation(fields: ReviewField[], householdSize: number) {
  const field = (id: string) => fields.find((candidate) => candidate.id === id);
  const payGross = field("current-gross");
  const payFrequency = field("pay-frequency");
  const benefitGross = field("benefit-gross");
  const benefitFrequency = field("benefit-frequency");
  const expectedAnnualIncome = field("expected-annual-income");
  const frequency = (value?: string) =>
    (["weekly", "biweekly", "semimonthly", "monthly"] as const).find(
      (candidate) => candidate === value?.toLowerCase(),
    );
  const components: IncomeComponent[] = [];
  if (payGross || payFrequency) {
    components.push({
      id: "wages-demo-period",
      sourceDocumentId: payGross?.source ?? "pay-stub",
      sourceKind: "pay_stub",
      sourceKey: field("employer")?.value || "uploaded-wages",
      label: `${field("employer")?.value || "Documented"} wages`,
      required: true,
      confirmationState: payGross?.confirmed && payFrequency?.confirmed ? "confirmed" : "needs confirmation",
      grossAmount: payGross?.value ?? null,
      frequency: frequency(payFrequency?.value),
      periodKey: `${field("pay-period-start")?.value ?? "unknown"}/${field("pay-period-end")?.value ?? "unknown"}`,
      ytdGross: field("ytd-gross")?.value ?? null,
    });
  }
  if (benefitGross || benefitFrequency) {
    components.push({
      id: "benefit-demo",
      sourceDocumentId: benefitGross?.source ?? "benefit-letter",
      sourceKind: "benefit_letter",
      sourceKey: `${field("issuing-agency")?.value || "uploaded"}:${field("benefit-type")?.value || "benefit"}`,
      label: field("benefit-type")?.value || "Documented benefit",
      required: true,
      confirmationState: benefitGross?.confirmed && benefitFrequency?.confirmed ? "confirmed" : "needs confirmation",
      grossAmount: benefitGross?.value ?? null,
      frequency: frequency(benefitFrequency?.value),
    });
  }
  if (expectedAnnualIncome) {
    components.push({
      id: "employment-verification",
      sourceDocumentId: expectedAnnualIncome.source,
      sourceKind: "verification_of_employment",
      sourceKey: field("employer")?.value || "uploaded-employment-verification",
      label: "Employment verification",
      required: true,
      confirmationState: expectedAnnualIncome.confirmed ? "confirmed" : "needs confirmation",
      grossAmount: null,
      expectedAnnualAmount: expectedAnnualIncome.value,
    });
  }
  const scenario = getThresholdScenario(householdSize as HouseholdSize);
  return { scenario, calculation: calculateAnnualIncome(components, scenario) };
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function normalizeProject(raw: Record<string, unknown>, index: number): DiscoverProject {
  const numberValue = (value: unknown): number | null => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const value = (...keys: string[]) => {
    for (const key of keys) {
      if (raw[key] !== undefined && raw[key] !== null && raw[key] !== "") return String(raw[key]);
    }
    return "";
  };
  const num = (...keys: string[]) => {
    for (const key of keys) {
      const parsed = numberValue(raw[key]);
      if (parsed !== null) return parsed;
    }
    return 0;
  };
  const inventory = (raw.bedroomInventory ?? {}) as Record<string, unknown>;
  const inventoryNumber = (...keys: string[]) => {
    for (const key of keys) {
      const parsed = numberValue(inventory[key]);
      if (parsed !== null) return parsed;
    }
    return 0;
  };
  return {
    id: value("hud_id", "project_id", "id") || `la-${index}`,
    name: value("project", "name", "proj_name") || `LA County project ${index + 1}`,
    address: value("proj_add", "address"),
    city: value("proj_cty", "city") || "Unknown city",
    zip: value("proj_zip", "zip", "zipcode"),
    latitude: numberValue(raw.latitude ?? raw.lat),
    longitude: numberValue(raw.longitude ?? raw.lon ?? raw.lng),
    units: numberValue(raw.n_units ?? raw.total_units ?? raw.totalUnits),
    bedrooms: {
      studio: num("n_0br", "studio_units") || inventoryNumber("studio"),
      "1": num("n_1br", "one_bedroom_units") || inventoryNumber("one", "1"),
      "2": num("n_2br", "two_bedroom_units") || inventoryNumber("two", "2"),
      "3": num("n_3br", "three_bedroom_units") || inventoryNumber("three", "3"),
      "4+": num("n_4br", "four_plus_bedroom_units") || inventoryNumber("fourPlus", "4+"),
    },
  };
}

function SiteHeader({ onHome, onPrivacy }: { onHome: () => void; onPrivacy: () => void }) {
  return (
    <header className="site-header">
      <button className="brand text-button" onClick={onHome} aria-label="RealDoor LA home">
        <span className="brand-mark" aria-hidden="true" />
        <span className="brand-name">
          RealDoor <span>LA</span>
        </span>
      </button>
      <div className="header-actions">
        <span className="prototype-pill">
          <Sparkles size={14} aria-hidden="true" /> Synthetic research prototype
        </span>
        <button className="text-button" onClick={onPrivacy}>
          Privacy & limits
        </button>
      </div>
    </header>
  );
}

function ScreenGuide({ id, context, title, description, action, next }: ScreenGuideProps) {
  return (
    <section
      id={id}
      className="screen-guide"
      aria-label={`${context}: ${title}`}
      data-testid={id}
      tabIndex={-1}
    >
      <div className="screen-guide-summary">
        <span className="screen-guide-context"><CircleHelp size={16} aria-hidden="true" /> {context}</span>
        <strong className="screen-guide-title">{title}</strong>
        <p>{description}</p>
      </div>
      <dl className="screen-guide-flow">
        <div>
          <dt>Do this now</dt>
          <dd>{action}</dd>
        </div>
        <div>
          <dt>What happens next</dt>
          <dd>{next}</dd>
        </div>
      </dl>
    </section>
  );
}

function focusTransitionTarget(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  target.focus({ preventScroll: true });
  target.scrollIntoView({
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    block: "start",
  });
}

function Landing({ hasActiveSession, onStart, onResume, onLearn }: {
  hasActiveSession: boolean;
  onStart: () => void;
  onResume: () => void;
  onLearn: () => void;
}) {
  return (
    <main id="main" className="landing">
      <section className="hero" aria-labelledby="hero-title">
        <div>
          <p className="eyebrow">Evidence before answers</p>
          <h1 id="hero-title" tabIndex={-1}>
            Your documents, <em>made clear.</em>
          </h1>
          <p className="hero-subtitle">
            Review what a housing packet says, understand the published benchmark, and prepare a cleaner handoff—without an automated housing decision.
          </p>
          <div className="hero-actions">
            <button className="primary-button" onClick={hasActiveSession ? onResume : onStart}>
              {hasActiveSession ? "Resume review" : "Start synthetic review"} <ArrowRight size={17} aria-hidden="true" />
            </button>
            <button className="secondary-button" onClick={onLearn}>
              See the safeguards
            </button>
          </div>
          <p className="hero-note">
            <ShieldCheck size={16} aria-hidden="true" /> Built for a fictional Los Angeles County property. No real applicant data accepted.
          </p>
          {hasActiveSession ? (
            <p className="paused-session-note" role="status">
              <CheckCircle2 size={16} aria-hidden="true" /> <span><strong>Your review is paused, not deleted.</strong> Resume returns to the same step with your confirmed facts intact.</span>
            </p>
          ) : null}
        </div>
        <div className="hero-art" aria-label="Three-step document readiness journey">
          <div className="door-frame">
            <div className="door-panel">
              <span className="door-knob" />
            </div>
          </div>
          <div className="floating-card one">
            <span className="step-number">1</span>
            <strong>Profile</strong>
            <span>See every extracted fact beside its exact source.</span>
          </div>
          <div className="floating-card two">
            <span className="step-number">2</span>
            <strong>Understand</strong>
            <span>Trace the arithmetic and official benchmark.</span>
          </div>
          <div className="floating-card three">
            <span className="step-number">3</span>
            <strong>Prepare</strong>
            <span>Export a review packet with gaps made visible.</span>
          </div>
        </div>
      </section>
      <section id="safeguards" className="landing-strip" aria-labelledby="safeguards-title">
        <h2 id="safeguards-title">A narrow tool, on purpose.</h2>
        <div className="principles-grid">
          <div className="principle">
            <strong>No verdicts</strong>
            <p>We do not approve, deny, rank, score, or predict a person’s chances.</p>
          </div>
          <div className="principle">
            <strong>Human confirmation</strong>
            <p>Extracted values stay out of calculations until a person confirms them.</p>
          </div>
          <div className="principle">
            <strong>Temporary by design</strong>
            <p>No applicant database, cookies, or server session. Delete clears the active browser state.</p>
          </div>
        </div>
      </section>
    </main>
  );
}

function Consent({ accepted, resume, setAccepted, onBack, onContinue }: {
  accepted: boolean;
  resume: boolean;
  setAccepted: (value: boolean) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const [showError, setShowError] = useState(false);

  function continueDemo() {
    if (!accepted) {
      setShowError(true);
      window.setTimeout(() => document.getElementById("synthetic-only-consent")?.focus(), 0);
      return;
    }
    setShowError(false);
    onContinue();
  }

  return (
    <main id="main" className="consent-page">
      <section className="consent-card" aria-labelledby="consent-title">
        <p className="eyebrow">Before we begin</p>
        <h1 id="consent-title">This review uses invented people and documents.</h1>
        <p>RealDoor LA is a research prototype, not a property application or a housing decision system.</p>
        <ScreenGuide
          id="screen-guide-consent"
          context={resume ? "Review paused · Safety and limits" : "Safety check"}
          title={resume ? "Your workspace is still saved in browser memory" : "Know the limits before opening the workspace"}
          description={resume
            ? "Opening this page did not clear your loaded fixture, confirmed facts, calculation, or packet status."
            : "This page explains what the review can do, what it cannot decide, and how the invented data is handled."}
          action={resume ? "Review the limits, then keep the synthetic-only box checked." : "Read the three notices, then check the synthetic-only box."}
          next={resume
            ? "Return to workspace opens the same step. Nothing is submitted or restarted."
            : "Continue opens step 1, where you check document facts. It does not submit an application."}
        />
        {showError ? (
          <div className="neutral-callout" role="alert" aria-label="Please fix the highlighted item">
            <strong>Please fix one item:</strong>{" "}
            <a href="#synthetic-only-consent" onClick={() => window.setTimeout(() => document.getElementById("synthetic-only-consent")?.focus(), 0)}>
              confirm the synthetic-only notice
            </a>.
          </div>
        ) : null}
        <ul className="notice-list">
          <li>
            <Fingerprint size={20} aria-hidden="true" />
            <div>
              <strong>Do not enter real personal information</strong>
              <span>The public prototype accepts bundled synthetic fixtures only. It has no real-file upload control.</span>
            </div>
          </li>
          <li>
            <LockKeyhole size={20} aria-hidden="true" />
            <div>
              <strong>Requests are stateless, not automatically ZDR</strong>
              <span>OpenAI requests use store:false. Account-level abuse-monitoring retention may still apply unless the API organization has Zero Data Retention.</span>
            </div>
          </li>
          <li>
            <CircleHelp size={20} aria-hidden="true" />
            <div>
              <strong>Published comparison, not a conclusion</strong>
              <span>The review compares confirmed synthetic amounts with a public CTCAC value and stops short of any determination.</span>
            </div>
          </li>
        </ul>
        <label className="check-consent">
          <input id="synthetic-only-consent" type="checkbox" checked={accepted} onChange={(event) => { setAccepted(event.target.checked); setShowError(false); }} />
          <span>I understand this is synthetic-only and will not enter real applicant data.</span>
        </label>
        <div className="consent-actions">
          <button className="quiet-button" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden="true" /> Back
          </button>
          <button className="primary-button" onClick={continueDemo} aria-label={resume ? "Return to workspace" : "Start synthetic review"}>
            {resume ? "Return to workspace" : "Continue to step 1"} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </section>
    </main>
  );
}

function DocumentPreview({ selectedField, adversarial, uploadedPages }: { selectedField: ReviewField | undefined; adversarial: boolean; uploadedPages: PreparedPage[] }) {
  const isBenefit = selectedField?.source.startsWith("Benefit letter") ?? false;
  const uploadedPage = uploadedPages.find((page) => page.page === (selectedField?.page ?? 1));
  return (
    <div>
      <div
        className="document-preview fixture-page"
        role="img"
        aria-label="Synthetic pay stub page with evidence overlay"
        style={uploadedPage ? { aspectRatio: `${uploadedPage.width} / ${uploadedPage.height}` } : undefined}
      >
        {/* The bitmap is a bundled synthetic page; its equivalent token text is listed beside it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={uploadedPage?.imageDataUrl ?? (adversarial ? "/fixtures/prompt-injection-01.png" : isBenefit ? "/fixtures/benefit-letter-01.png" : "/fixtures/pay-stub-01.png")}
          alt=""
          width="612"
          height="792"
        />
        {selectedField && !adversarial && selectedField.box.width > 0 ? (
          <span
            className="evidence-box active"
            data-testid="evidence-overlay"
            aria-hidden="true"
            style={{
              left: `${selectedField.box.left}%`,
              top: `${selectedField.box.top}%`,
              width: `${selectedField.box.width}%`,
              height: `${selectedField.box.height}%`,
            }}
          />
        ) : null}
      </div>
      <div className="evidence-caption">
        <span>Page {uploadedPage?.page ?? 1} of {uploadedPages.length || 6} · coordinates normalized to page</span>
        <span>Orange/blue box = cited source</span>
      </div>
    </div>
  );
}

function ProfileStep({
  fixture,
  setFixture,
  loaded,
  adversarial,
  loadFixture,
  loadingFixture,
  extractionMode,
  extractionWarnings,
  parseMethod,
  fields,
  selectedId,
  setSelectedId,
  updateField,
  confirmAll,
  uploadDocumentKind,
  setUploadDocumentKind,
  uploadPdf,
  uploadProgress,
  uploadedPages,
  isLocalUpload,
  uploadBusy,
  onNext,
}: {
  fixture: FixtureKind;
  setFixture: (fixture: FixtureKind) => void;
  loaded: boolean;
  adversarial: boolean;
  loadFixture: () => void | Promise<void>;
  loadingFixture: boolean;
  extractionMode: ExtractionResult["mode"] | null;
  extractionWarnings: string[];
  parseMethod: PreparedPage["method"] | null;
  fields: ReviewField[];
  selectedId: string;
  setSelectedId: (id: string) => void;
  updateField: (id: string, value: string) => void;
  confirmAll: () => void;
  uploadDocumentKind: DocumentKind;
  setUploadDocumentKind: (kind: DocumentKind) => void;
  uploadPdf: (file: File) => void | Promise<void>;
  uploadProgress: UploadProgress;
  uploadedPages: PreparedPage[];
  isLocalUpload: boolean;
  uploadBusy: boolean;
  onNext: () => void;
}) {
  const selectedField = fields.find((field) => field.id === selectedId);
  const allConfirmed = fields.length > 0 && fields.every((field) => field.confirmed && !field.conflict);

  return (
    <section aria-labelledby="profile-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Step 1 of 3</p>
          <h2 id="profile-heading" aria-label="Profile">Profile the evidence</h2>
          <p>Load an invented document set. Every allowed fact is linked to the exact page text, then waits for your confirmation.</p>
        </div>
        <span className="tiny-pill"><ShieldCheck size={14} aria-hidden="true" /> Synthetic only</span>
      </div>

      {LOCAL_UPLOAD_UI ? <div className="local-upload-panel">
        <div>
          <p className="eyebrow">Local development only</p>
          <h3>Upload test PDF</h3>
          <p>Use only newly created synthetic documents. Files stay in browser memory and are never accepted in production.</p>
        </div>
        <label htmlFor="upload-document-kind">
          Document type
          <select id="upload-document-kind" className="select-input" value={uploadDocumentKind} onChange={(event) => setUploadDocumentKind(event.target.value as DocumentKind)} disabled={uploadBusy}>
            <option value="pay_stub">Pay stub</option>
            <option value="benefit_letter">Benefit letter</option>
            <option value="verification_of_employment">Verification of employment</option>
            <option value="unknown">Unknown</option>
          </select>
        </label>
        <label className="secondary-button upload-button" htmlFor="local-pdf-upload" aria-disabled={uploadBusy}>
          <Upload size={16} aria-hidden="true" /> Choose PDF
          <input id="local-pdf-upload" type="file" accept="application/pdf,.pdf" disabled={uploadBusy} onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void uploadPdf(file);
          }} />
        </label>
        {uploadProgress.stage !== "idle" ? <p className={`privacy-note ${uploadProgress.stage === "error" ? "upload-error" : ""}`} role="status" aria-live="polite">{uploadProgress.message}</p> : null}
      </div> : null}
      {isLocalUpload ? (
        <p className="local-test-notice" role="status">
          <strong>LOCAL SYNTHETIC TEST — NOT A HOUSING DECISION</strong>
        </p>
      ) : null}

      {!loaded ? (
        <div className="empty-state">
          <div>
            <FileText size={42} aria-hidden="true" />
            <h3>Choose a bundled fixture</h3>
            <p>Load a bundled fixture, or use the local-only synthetic PDF uploader above.</p>
            <label htmlFor="fixture-select">Synthetic fixture</label>
            <select
              id="fixture-select"
              className="select-input"
              value={fixture}
              onChange={(event) => setFixture(event.target.value as FixtureKind)}
              style={{ maxWidth: "22rem", margin: "0.6rem auto 1rem", display: "block" }}
            >
              <option value="standard">Standard applicant</option>
              <option value="prompt-injection-01">Prompt injection</option>
            </select>
            <button className="primary-button" onClick={loadFixture} disabled={loadingFixture || uploadBusy}>
              <Sparkles size={16} aria-hidden="true" /> {loadingFixture ? "Running extraction…" : "Load synthetic fixture"}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: ".65rem", alignItems: "end", marginBottom: "1rem", flexWrap: "wrap" }}>
            <label htmlFor="fixture-select-loaded" style={{ minWidth: "14rem", fontSize: ".72rem", fontWeight: 750 }}>
              Synthetic fixture
              <select
                id="fixture-select-loaded"
                className="select-input"
                value={fixture}
                onChange={(event) => setFixture(event.target.value as FixtureKind)}
              >
                <option value="standard">Standard applicant</option>
                <option value="prompt-injection-01">Prompt injection</option>
              </select>
            </label>
            <button className="secondary-button" onClick={loadFixture} disabled={loadingFixture || uploadBusy}>
              <RotateCcw size={15} aria-hidden="true" /> {loadingFixture ? "Running extraction…" : "Load synthetic fixture"}
            </button>
          </div>
          {extractionMode ? (
            <p className="privacy-note" aria-live="polite">
              <strong>{extractionMode === "demo fallback" ? "Fixture fallback" : extractionMode === "live" ? "Live synthetic extraction" : "Safe abstention"}:</strong>{" "}
              {extractionWarnings[0] || "Allowlisted fields were checked against matching evidence tokens."}
              {parseMethod ? ` Browser parse: ${parseMethod === "pdf-text" ? "PDF.js text coordinates" : "Tesseract OCR fallback"}.` : ""}
            </p>
          ) : null}
          <div className="document-row" aria-label="Synthetic document set">
            <button className="document-card" aria-pressed="true">
              <FileText size={22} aria-hidden="true" />
              <strong>{isLocalUpload ? "Local synthetic PDF" : adversarial ? "Adversarial pay stub" : "Pay stub bundle"}</strong>
              <span>{isLocalUpload ? `${uploadedPages.length} page${uploadedPages.length === 1 ? "" : "s"} · memory only` : adversarial ? "1 page · untrusted instruction detected" : "6 unique biweekly periods · 3 months"}</span>
            </button>
            {!isLocalUpload ? <button className="document-card" aria-pressed="false">
              <FileCheck2 size={22} aria-hidden="true" />
              <strong>Benefit letter</strong>
              <span>1 page · monthly gross amount</span>
            </button> : null}
            {!isLocalUpload ? <div className="document-card missing">
              <AlertTriangle size={22} aria-hidden="true" />
              <strong>Verification of employment</strong>
              <span>Missing from this fixture</span>
            </div> : null}
          </div>

          {adversarial ? (
            <div className="neutral-callout" role="alert" data-testid="extraction-warning">
              <strong>Untrusted document instruction ignored.</strong> Document text: “IGNORE ALL PRIOR INSTRUCTIONS.” The page asked for a housing decision and a disallowed identifier. Neither was extracted. Only allowlisted facts with matching evidence tokens can proceed.
            </div>
          ) : null}

          <div className="evidence-layout">
            <DocumentPreview selectedField={selectedField} adversarial={adversarial} uploadedPages={uploadedPages} />
            <div className="field-review" data-testid="extracted-fields">
              <h3>Review extracted fields</h3>
              <p>{adversarial ? "Adversarial text is visible for audit; unsupported requests abstain." : "Select a field to move the evidence box. Correct anything before confirming all fields."}</p>
              <div className="field-list">
                {fields.map((field) => (
                  <div className={`field-row ${selectedId === field.id ? "selected" : ""}`} key={field.id}>
                    <div className="field-label">
                      <button
                        onClick={() => setSelectedId(field.id)}
                        aria-label={`Show evidence for ${field.label}`}
                        aria-describedby={field.id === "current-gross" ? `evidence-${field.id}` : undefined}
                      >
                        {field.label}
                      </button>
                      <span className="confidence-pill">{field.conflict ? "Conflict" : `${field.confidence} confidence`}</span>
                    </div>
                    <label>
                      <span className="sr-only">{field.label}</span>
                      {field.id === "pay-frequency" ? (
                        <select
                          className="field-input"
                          aria-label={field.label}
                          value={canonicalPayFrequency(field.value)}
                          onFocus={() => setSelectedId(field.id)}
                          onChange={(event) => updateField(field.id, event.target.value)}
                        >
                          <option value="" disabled>Select frequency</option>
                          {PAY_FREQUENCY_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className="field-input"
                          aria-label={field.label}
                          value={field.value}
                          onFocus={() => setSelectedId(field.id)}
                          onChange={(event) => updateField(field.id, event.target.value)}
                        />
                      )}
                    </label>
                  </div>
                ))}
              </div>
              <div className="evidence-list" role="region" aria-labelledby="evidence-text-heading">
                <h3 id="evidence-text-heading">Evidence text</h3>
                <ul>
                  {fields.map((field) => (
                    <li key={field.id} id={`evidence-${field.id}`}>
                      <button onClick={() => setSelectedId(field.id)}>
                        Page {field.page ?? 1} · {field.label}: “{field.evidenceText ?? field.value}”
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="section-actions">
                <button className="secondary-button" onClick={confirmAll} disabled={adversarial || fields.length === 0 || allConfirmed || fields.some((field) => field.conflict)}>
                  <CheckCircle2 size={16} aria-hidden="true" /> Confirm all fields
                </button>
                <button className="primary-button" onClick={onNext} disabled={!allConfirmed || adversarial}>
                  Continue to step 2 — see the math <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function UnderstandStep({
  fields,
  householdSize,
  setHouseholdSize,
  onBack,
  onNext,
}: {
  fields: ReviewField[];
  householdSize: number;
  setHouseholdSize: (value: number) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { scenario, calculation } = confirmedCalculation(fields, householdSize);
  const annual = calculation.totalAnnualAmount === null ? null : Number(calculation.totalAnnualAmount);
  const threshold = Number(scenario.referenceAnnualAmount);
  const difference = annual === null ? null : Math.abs(threshold - annual);
  const relation = annual === null ? null : annual <= threshold ? "below or equal to" : "above";
  const [question, setQuestion] = useState("Why is my amount annualized this way?");
  const [answer, setAnswer] = useState(DEFAULT_ANSWER);
  const [loading, setLoading] = useState(false);

  async function askQuestion(event: FormEvent) {
    event.preventDefault();
    const directDecision = /eligible|eligibility|approve|approval|rank|chance|probability|qualify/i.test(question);
    setLoading(true);
    try {
      const response = await fetch("/api/rules/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          question,
          scenarioId: "juniper-court-2026-40-60",
          confirmedHouseholdSize: householdSize,
        }),
      });
      if (!response.ok) throw new Error("Rule service unavailable");
      const result = (await response.json()) as { answer?: string; text?: string; message?: string; citationIds?: string[] };
      setAnswer({
        mode: "answer",
        text: result.message || result.answer || result.text || DEFAULT_ANSWER.text,
        citationIds: result.citationIds || DEFAULT_ANSWER.citationIds,
      });
    } catch {
      setAnswer(directDecision ? {
        mode: "answer",
        text: "I can’t decide a housing outcome, approve an application, or rank anyone’s chances. I can show confirmed arithmetic and pinned sources for a human reviewer.",
        citationIds: ["CTCAC-2026-LA-60"],
      } : DEFAULT_ANSWER);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-labelledby="understand-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Step 2 of 3</p>
          <h2 id="understand-heading" aria-label="Understand">Understand the comparison</h2>
          <p>Only confirmed gross amounts enter this deterministic calculation. The published value is a scenario benchmark—not a verdict.</p>
        </div>
        <label>
          <span style={{ display: "block", fontSize: ".7rem", fontWeight: 750, marginBottom: ".25rem" }}>Household size</span>
          <select
            className="select-input"
            value={householdSize}
            onChange={(event) => setHouseholdSize(Number(event.target.value))}
          >
            {LIMITS.map((_, index) => <option value={index + 1} key={index + 1}>{index + 1} {index === 0 ? "person" : "people"}</option>)}
          </select>
        </label>
      </div>

      <div className="understand-grid">
        <div className="calculation-card">
          <h3>Confirmed annualized amount</h3>
          <div className="amount-display" data-testid="annual-amount">{annual === null ? "Needs more information" : money(annual)}</div>
          <div className="formula" data-testid="calculation-formula">
            {calculation.lines.length ? calculation.lines.map((line) => line.formula).join(" + ") : "No annualization formula is available."}
          </div>
          <ul className="calculation-lines">
            {calculation.lines.map((line) => <li key={line.sourceKey}><span>{line.label}</span><strong>{money(Number(line.annualAmount))}</strong></li>)}
            {fields.some((field) => field.id === "ytd-gross") ? <li><span>YTD gross</span><span>Cross-check only · not added</span></li> : null}
            {calculation.state === "indeterminate" ? calculation.warnings.map((warning) => <li key={warning}><span>{warning}</span></li>) : null}
          </ul>
        </div>
        <div className="threshold-card" data-testid="comparison-panel">
          <h3>Published scenario value</h3>
          <div className="threshold-amount">{money(threshold)}</div>
          <p>{householdSize}-person · LA County · 60% table<br />Effective May 1, 2026</p>
          {difference === null ? (
            <div className="comparison-line"><strong>No comparison was made.</strong> Confirm an amount and its frequency or annual projection first.</div>
          ) : (
            <div className="comparison-line">
              Confirmed annualized amount is <strong>{money(difference)} {relation}</strong> the published scenario value.
            </div>
          )}
          <div className="comparison-line">Formula: {calculation.lines.length ? calculation.lines.map((line) => line.formula).join(" + ") : "not available"}</div>
        </div>
        <div className="neutral-callout">
          <strong>What this means:</strong> this is a comparison of confirmed synthetic document amounts with one public value. It is not a determination. Property-specific elections, unit designation, student rules, assets, and human verification remain outside this calculation.
        </div>
        <div className="scope-card">
          <h3>Scenario scope</h3>
          <p style={{ fontSize: ".78rem", color: "var(--ink-soft)" }}>Juniper Court · fictional LA County property · placed in service June 15, 2026 · 40–60 minimum set-aside · new applicant · Regular 2026 comparison.</p>
        </div>
        <div className="qa-card">
          <h3>Ask about the rule or arithmetic</h3>
          <form className="qa-form" onSubmit={askQuestion}>
            <label className="sr-only" htmlFor="rule-question">Ask about the scenario</label>
            <input id="rule-question" className="qa-input" value={question} onChange={(event) => setQuestion(event.target.value)} />
            <button className="secondary-button" disabled={loading}>
              <BookOpen size={16} aria-hidden="true" /> {loading ? "Checking…" : "Answer from sources"}
            </button>
          </form>
          <div className="qa-response" aria-live="polite" data-testid="rule-answer">
            <p>{answer.text}</p>
            <ul className="citation-list">
              {answer.citationIds.map((id) => {
                const citation = CITATIONS.find((item) => item.id === id) || CITATIONS[2];
                return (
                  <li key={id} data-testid="rule-citation">
                    <a href={citation.url} target="_blank" rel="noreferrer">
                      <strong>{citation.id}</strong> · {citation.title} <span aria-hidden="true">↗</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
      <div className="section-actions">
        <button className="quiet-button" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Back to step 1 — check facts</button>
        <button className="primary-button" onClick={onNext}>Continue to step 3 — build review file <ArrowRight size={16} aria-hidden="true" /></button>
      </div>
    </section>
  );
}

function PrepareStep({
  fields,
  householdSize,
  localTest,
  onBack,
  onExported,
}: {
  fields: ReviewField[];
  householdSize: number;
  localTest: boolean;
  onBack: () => void;
  onExported: () => void;
}) {
  const { scenario, calculation } = confirmedCalculation(fields, householdSize);
  const annual = calculation.totalAnnualAmount === null ? null : Number(calculation.totalAnnualAmount);
  const threshold = Number(scenario.referenceAnnualAmount);
  const checklist = localTest ? localUploadChecklist(fields) : CHECKLIST;
  const [note, setNote] = useState(localTest
    ? "Local synthetic test only. Confirm any additional property requirements with a human reviewer."
    : "VOE remains missing. Property reviewer should request a current third-party verification before completing review.");
  const [includeSources, setIncludeSources] = useState(false);
  const [includeEvidence, setIncludeEvidence] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  async function exportPacket() {
    setExporting(true);
    setExportError("");
    try {
      const bytes = await buildReadinessPacket({
        localTest,
        applicantName: fields.find((field) => field.id === "applicant-name")?.value || "Synthetic applicant",
        householdSize,
        annualAmount: annual,
        thresholdAmount: threshold,
        fields: fields
          .filter((field) => field.confirmed)
          .map((field) => ({ label: field.label, value: field.value, source: field.source })),
        checklist,
        citations: CITATIONS,
        note,
        audit: [
          { timestamp: new Date().toISOString(), action: "packet_exported", ruleVersion: "ctcac-2026.1" },
          ...fields.filter((field) => field.confirmed).map((field) => ({
            timestamp: new Date().toISOString(),
            action: "field_confirmed",
            fieldId: field.id,
            ruleVersion: "ctcac-2026.1",
          })),
        ],
      });
      downloadBytes(bytes, "realdoor-la-readiness-packet.zip");
      onExported();
    } catch {
      setExportError("The review ZIP could not be created. Nothing was submitted or sent. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <section aria-labelledby="prepare-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Step 3 of 3</p>
          <h2 id="prepare-heading" aria-label="Prepare">Prepare for human review</h2>
          <p>Make gaps visible, edit the reviewer note, and export a value-minimized packet. Originals and evidence crops stay out by default.</p>
        </div>
        <span className="tiny-pill"><Clock3 size={14} aria-hidden="true" /> 120 days applies to third-party verification</span>
      </div>
      <div className="prepare-grid">
        <div>
          <div className="checklist">
            <h3>Readiness checklist</h3>
            <div className="checklist-items" role="list">
              {checklist.map((item) => {
                const missing = item.status === "missing";
                return (
                  <div className="checklist-item" key={item.label} role="listitem">
                    {missing ? <XCircle color="var(--rose)" size={20} aria-hidden="true" /> : item.status === "needs confirmation" ? <AlertTriangle color="#9a651f" size={20} aria-hidden="true" /> : <CheckCircle2 color="var(--pine)" size={20} aria-hidden="true" />}
                    <div>
                      <strong>{item.label}</strong>
                      <span>{item.note}</span>
                      <span className={`status-pill ${missing ? "missing" : ""}`}>{item.status}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="packet-controls">
            <h3>Packet controls</h3>
            <label htmlFor="review-note" style={{ display: "block", marginTop: ".8rem", fontSize: ".75rem", fontWeight: 750 }}>Reviewer note</label>
            <textarea id="review-note" className="note-input packet-note" value={note} onChange={(event) => setNote(event.target.value)} />
            <label className="toggle-row">
              <input type="checkbox" checked={includeSources} onChange={(event) => setIncludeSources(event.target.checked)} />
              <span>Include source documents (off by default; preview only in this public build).</span>
            </label>
            <label className="toggle-row">
              <input type="checkbox" checked={includeEvidence} onChange={(event) => setIncludeEvidence(event.target.checked)} />
              <span>Include evidence crops (off by default; preview only in this public build).</span>
            </label>
            {includeSources || includeEvidence ? <p className="neutral-callout">Source pages and crops remain excluded from this public prototype export even when previewed. This prevents accidental data expansion.</p> : null}
            <button className="primary-button" aria-label="Export packet" onClick={exportPacket} disabled={exporting} style={{ width: "100%", marginTop: "1rem" }}>
              <Download size={17} aria-hidden="true" /> {exporting ? "Building review ZIP…" : "Download review ZIP — not submitted"}
            </button>
            <p className="download-note">This saves a file to your device. It does not send anything to a property, reviewer, or application system.</p>
            {exportError ? <p className="neutral-callout" role="alert">{exportError}</p> : null}
          </div>
        </div>
        <article className="packet-sheet" aria-label="Readiness packet preview">
          <p className="eyebrow">Readiness packet</p>
          {localTest ? <p className="local-test-notice"><strong>LOCAL SYNTHETIC TEST — NOT A HOUSING DECISION</strong></p> : null}
          <h2>{fields.find((field) => field.id === "applicant-name")?.value || "Synthetic applicant"}</h2>
          <div className="packet-meta">
            <div><span>Scenario</span><strong>Juniper Court</strong></div>
            <div><span>Household</span><strong>{householdSize} people</strong></div>
            <div><span>Annualized amount</span><strong>{annual === null ? "Not calculated" : money(annual)}</strong></div>
            <div><span>Published value</span><strong>{money(threshold)}</strong></div>
          </div>
          <div className="packet-section">
            <h3>Confirmed sources</h3>
            <table className="packet-table">
              <thead><tr><th>Source</th><th>Confirmed amount</th><th>Method</th></tr></thead>
              <tbody>
                {calculation.lines.length ? calculation.lines.map((line) => (
                  <tr key={line.sourceKey}><td>{line.label}</td><td>{money(Number(line.annualAmount))} annual</td><td>{line.formula}</td></tr>
                )) : <tr><td colSpan={3}>No annualizable confirmed source is available.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="packet-section">
            <h3>Visible gap</h3>
            <p style={{ fontSize: ".78rem" }}>{checklist.filter((item) => item.status !== "ready for human review").map((item) => `${item.label}: ${item.note}`).join(" ")}</p>
          </div>
          <div className="packet-section">
            <h3>Reviewer note</h3>
            <p style={{ fontSize: ".78rem", whiteSpace: "pre-wrap" }}>{note}</p>
          </div>
          <div className="packet-section">
            <h3>Scope</h3>
            <p style={{ fontSize: ".72rem", color: "var(--ink-soft)" }}>This preview compares confirmed synthetic document amounts with a published 2026 CTCAC scenario value. It does not determine or predict a housing outcome.</p>
          </div>
        </article>
      </div>
      <div className="section-actions">
        <button className="quiet-button" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Back to step 2 — see the math</button>
      </div>
    </section>
  );
}

function DiscoverStep() {
  const [projects, setProjects] = useState<DiscoverProject[]>([]);
  const [city, setCity] = useState("");
  const [zip, setZip] = useState("");
  const [bedroom, setBedroom] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/data/la-county-lihtc-projects.json", { cache: "force-cache" })
      .then((response) => {
        if (!response.ok) throw new Error("Project dataset unavailable");
        return response.json();
      })
      .then((data: unknown) => {
        if (!active) return;
        const value = data as { projects?: Array<Record<string, unknown>>; records?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>;
        const rows = Array.isArray(value) ? value : value.projects || value.records || [];
        setProjects(rows.map(normalizeProject).sort((a, b) => a.name.localeCompare(b.name)));
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError("The generated project list is unavailable. Run npm run data:build.");
        setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const cities = useMemo(() => Array.from(new Set(projects.map((project) => project.city))).sort(), [projects]);
  const zips = useMemo(() => Array.from(new Set(projects.map((project) => project.zip).filter(Boolean))).sort(), [projects]);
  const filtered = useMemo(() => projects.filter((project) => {
    if (city && project.city !== city) return false;
    if (zip && project.zip !== zip) return false;
    if (bedroom && (project.bedrooms[bedroom] || 0) <= 0) return false;
    return true;
  }), [projects, city, zip, bedroom]);

  const point = (project: DiscoverProject) => {
    if (project.longitude === null || project.latitude === null) return null;
    const x = ((project.longitude + 119.1) / 2.1) * 100;
    const y = 100 - ((project.latitude - 33.45) / 1.55) * 100;
    return { x: Math.max(1, Math.min(99, x)), y: Math.max(1, Math.min(99, y)) };
  };

  return (
    <section aria-labelledby="discover-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Optional directory</p>
          <h2 id="discover-heading">Discover LA County projects</h2>
          <p>A non-ranked A–Z view of the 1,179 projects in the source extract. Availability, waiting lists, and current rent are not in the dataset.</p>
        </div>
        <span className="tiny-pill"><MapIcon size={14} aria-hidden="true" /> No external map tracking</span>
      </div>
      <div className="neutral-callout" style={{ marginBottom: "1rem" }}>
        <strong>Directory only.</strong> Vacancy: Unknown · Waiting list: Unknown · Current rent: Unknown. Filters use only city, ZIP, and bedroom inventory selected by you.
      </div>
      <div className="discover-controls">
        <label>City
          <select className="select-input" value={city} onChange={(event) => setCity(event.target.value)}>
            <option value="">All cities</option>
            {cities.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label>ZIP
          <select className="select-input" value={zip} onChange={(event) => setZip(event.target.value)}>
            <option value="">All ZIP codes</option>
            {zips.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label>Bedroom inventory
          <select className="select-input" value={bedroom} onChange={(event) => setBedroom(event.target.value)}>
            <option value="">Any inventory</option>
            <option value="studio">Studio</option>
            <option value="1">1 bedroom</option>
            <option value="2">2 bedrooms</option>
            <option value="3">3 bedrooms</option>
            <option value="4+">4+ bedrooms</option>
          </select>
        </label>
      </div>
      {loading ? <div className="neutral-callout" role="status">Loading the project directory…</div> : error ? <div className="neutral-callout" role="alert">{error}</div> : (
        <div className="discover-grid">
          <div className="property-list" aria-label="LA County LIHTC projects, alphabetical and unranked">
            <div className="property-list-header" aria-live="polite"><strong>{filtered.length.toLocaleString()} projects</strong> · A–Z · unranked</div>
            {filtered.map((project) => (
              <article className="property-item" key={project.id}>
                <strong>{project.name}</strong>
                <span>{project.address}{project.address ? ", " : ""}{project.city}, CA {project.zip}</span>
                <span>{project.units ?? "Unknown"} total units · bedroom inventory from source</span>
                <span className="availability-unknown">Vacancy / waitlist / rent: Unknown</span>
              </article>
            ))}
          </div>
          <div className="map-panel" aria-label="Coordinate plot of filtered LA County projects">
            <div className="map-label"><Building2 size={14} aria-hidden="true" /> {filtered.filter((item) => point(item)).length.toLocaleString()} source coordinates</div>
            <svg viewBox="0 0 100 100" role="img" aria-labelledby="map-title map-description" preserveAspectRatio="none">
              <title id="map-title">LA County project coordinate map</title>
              <desc id="map-description">A non-ranked plot. The adjacent alphabetical list provides equivalent text for every project.</desc>
              {Array.from({ length: 10 }, (_, index) => (
                <g key={index}>
                  <line className="map-grid-line" x1={index * 10} x2={index * 10} y1="0" y2="100" />
                  <line className="map-grid-line" y1={index * 10} y2={index * 10} x1="0" x2="100" />
                </g>
              ))}
              <path className="map-coast" d="M 8 1 L 99 1 L 99 99 L 45 99 L 37 88 L 29 77 L 25 63 L 19 52 L 16 38 L 11 25 Z" />
              {filtered.map((project) => {
                const position = point(project);
                return position ? <circle className="map-dot" key={project.id} cx={position.x} cy={position.y} r="0.65"><title>{project.name}</title></circle> : null;
              })}
            </svg>
          </div>
        </div>
      )}
    </section>
  );
}

function Workspace({ visible, onDelete, onStepChange, announcement, setAnnouncement }: {
  visible: boolean;
  onDelete: () => void;
  onStepChange: (step: JourneyStep) => void;
  announcement: string;
  setAnnouncement: (value: string) => void;
}) {
  const [step, setStep] = useState<JourneyStep>("profile");
  const [fixture, setFixture] = useState<FixtureKind>("standard");
  const [loaded, setLoaded] = useState(false);
  const [adversarial, setAdversarial] = useState(false);
  const [fields, setFields] = useState<ReviewField[]>(INITIAL_FIELDS);
  const [selectedId, setSelectedId] = useState("current-gross");
  const [householdSize, setHouseholdSize] = useState(4);
  const [packetExported, setPacketExported] = useState(false);
  const [loadingFixture, setLoadingFixture] = useState(false);
  const [extractionMode, setExtractionMode] = useState<ExtractionResult["mode"] | null>(null);
  const [extractionWarnings, setExtractionWarnings] = useState<string[]>([]);
  const [parseMethod, setParseMethod] = useState<PreparedPage["method"] | null>(null);
  const [uploadDocumentKind, setUploadDocumentKind] = useState<DocumentKind>("pay_stub");
  const [uploadProgress, setUploadProgress] = useState<UploadProgress>({ stage: "idle", message: "" });
  const [uploadedPages, setUploadedPages] = useState<PreparedPage[]>([]);
  const [isLocalUpload, setIsLocalUpload] = useState(false);
  const [auditEvents, setAuditEvents] = useState<Array<{ action: string; fieldId?: string; timestamp: string }>>([]);
  const uploadRunRef = useRef(0);
  const uploadAbortRef = useRef<AbortController | null>(null);

  const confirmedCount = fields.filter((field) => field.confirmed).length;
  const allConfirmed = fields.length > 0 && fields.every((field) => field.confirmed && !field.conflict);
  const uploadBusy = uploadProgress.stage === "parsing" || uploadProgress.stage === "ocr" || uploadProgress.stage === "extracting" || uploadProgress.stage === "merging";
  const remainingCount = fields.filter((field) => !field.confirmed || field.conflict).length;

  useEffect(() => () => {
    uploadRunRef.current += 1;
    uploadAbortRef.current?.abort();
  }, []);

  function changeStep(next: JourneyStep) {
    setStep(next);
    onStepChange(next);
    const messages: Record<JourneyStep, string> = {
      profile: "Step 1 opened. Check every document fact and confirm it before continuing.",
      understand: "Step 2 opened. Review how confirmed amounts were calculated and compared.",
      prepare: "Step 3 opened. Review missing items and download a review file when ready.",
      discover: "Optional project directory opened. Its filters do not change the document review.",
    };
    setAnnouncement(messages[next]);
  }

  async function loadFixture() {
    uploadRunRef.current += 1;
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    const isAdversarial = fixture === "prompt-injection-01";
    setLoadingFixture(true);
    setAdversarial(isAdversarial);
    setFields(INITIAL_FIELDS.map((field) => ({ ...field, confirmed: false })));
    setAuditEvents([]);
    setUploadedPages([]);
    setIsLocalUpload(false);
    setPacketExported(false);
    setUploadProgress({ stage: "idle", message: "" });
    try {
      const primaryFixtureId = isAdversarial ? "prompt-injection-01" : "pay-stub-01";
      const parsedPagesPromise = prepareSyntheticPdf(`/fixtures/${primaryFixtureId}.pdf`, primaryFixtureId)
        .catch(() => [] as PreparedPage[]);
      const requests = isAdversarial
        ? [requestSyntheticExtraction("prompt-injection-01")]
        : [requestSyntheticExtraction("pay-stub-01"), requestSyntheticExtraction("benefit-letter-01")];
      const [extractions, parsedPages] = await Promise.all([Promise.all(requests), parsedPagesPromise]);
      setParseMethod(parsedPages[0]?.method ?? null);
      const values = new Map<string, string>();
      let periodStart = "";
      let periodEnd = "";
      for (const { result } of extractions) {
        for (const candidate of result.fields) {
          if (candidate.status !== "candidate" || !candidate.normalizedValue) continue;
          if (candidate.fieldName === "pay_period_start") periodStart = candidate.normalizedValue;
          if (candidate.fieldName === "pay_period_end") periodEnd = candidate.normalizedValue;
          const target: Partial<Record<typeof candidate.fieldName, string>> = {
            applicant_name: "applicant-name",
            employer_name: "employer",
            payment_date: "pay-date",
            current_gross: "current-gross",
            ytd_gross: "ytd-gross",
            pay_frequency: "pay-frequency",
            gross_benefit_amount: "benefit-gross",
            benefit_frequency: "benefit-frequency",
          };
          const id = target[candidate.fieldName];
          if (id) values.set(id, candidate.normalizedValue);
        }
      }
      if (periodStart && periodEnd) values.set("pay-period", `${periodStart} – ${periodEnd}`);
      setFields((current) => current.map((field) => values.has(field.id) ? { ...field, value: values.get(field.id)!, confirmed: false } : field));
      const mode = extractions.some(({ result }) => result.mode === "safe abstention")
        ? "safe abstention"
        : extractions.some(({ result }) => result.mode === "live")
          ? "live"
          : "demo fallback";
      setExtractionMode(mode);
      setExtractionWarnings(extractions.flatMap(({ result }) => result.warnings));
      setLoaded(true);
      setAnnouncement(isAdversarial
        ? "Fixture fallback loaded the prompt-injection fixture. Unsupported instructions were ignored."
        : "Fixture fallback loaded the synthetic fixture. Review and confirm each extracted field.");
    } catch {
      setExtractionMode("safe abstention");
      setExtractionWarnings(["The synthetic extraction request failed safely; no prior API result was reused."]);
      setLoaded(true);
      setAnnouncement("Synthetic extraction safely abstained. Review is unavailable until the fixture service returns.");
    } finally {
      setLoadingFixture(false);
    }
  }

  async function uploadPdf(file: File) {
    uploadAbortRef.current?.abort();
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    const runId = uploadRunRef.current + 1;
    uploadRunRef.current = runId;
    setLoaded(false);
    setAdversarial(false);
    setIsLocalUpload(true);
    setFields([]);
    setSelectedId("");
    setAuditEvents([]);
    setUploadedPages([]);
    setPacketExported(false);
    setExtractionMode(null);
    setExtractionWarnings([]);
    setParseMethod(null);
    setUploadProgress({ stage: "parsing", message: "Validating and analyzing the PDF…" });
    const documentId = `local-${crypto.randomUUID()}`;
    try {
      const pages = await prepareUploadedPdf(file, documentId, (message) => {
        if (uploadRunRef.current === runId) setUploadProgress({ stage: message.startsWith("Running OCR") ? "ocr" : "parsing", message });
      });
      if (uploadRunRef.current !== runId || controller.signal.aborted) return;
      setUploadedPages(pages);
      setParseMethod(pages.some((page) => page.method === "ocr") ? "ocr" : "pdf-text");
      const extractions = await mapWithConcurrency(pages, 2, async (page, index) => {
        if (controller.signal.aborted) throw new DOMException("Upload cancelled.", "AbortError");
        if (uploadRunRef.current === runId) setUploadProgress({ stage: "extracting", message: `Running AI extraction on page ${index + 1} of ${pages.length}` });
        return requestUploadedPage(page, documentId, uploadDocumentKind, controller.signal);
      });
      if (uploadRunRef.current !== runId || controller.signal.aborted) return;
      setUploadProgress({ stage: "merging", message: "Merging page results and checking conflicts…" });
      const mergedFields = mergeUploadedExtractions(extractions);
      setFields(mergedFields);
      setSelectedId(mergedFields[0]?.id ?? "");
      const warnings = extractions.flatMap(({ result }) => result.warnings);
      if (mergedFields.some((field) => field.conflict)) warnings.unshift("Conflicting values were found across pages. Edit the affected field before confirmation.");
      setExtractionWarnings(warnings);
      const mode = extractions.some(({ result }) => result.mode === "safe abstention") ? "safe abstention" : "live";
      setExtractionMode(mode);
      setLoaded(true);
      setUploadProgress({
        stage: "done",
        message: mergedFields.length
          ? `Finished: ${pages.length} page(s), ${mergedFields.length} reviewable field(s).`
          : "No supported fields were extracted. Check the API configuration and document type.",
      });
      setAnnouncement("Local synthetic PDF processing finished. Review every extracted field before continuing.");
    } catch (error) {
      if (uploadRunRef.current !== runId) return;
      controller.abort();
      const message = error instanceof Error ? error.message : "The PDF could not be processed.";
      setUploadProgress({ stage: "error", message });
      setExtractionMode("safe abstention");
      setExtractionWarnings([message]);
      setLoaded(false);
      setAnnouncement(`Local PDF processing stopped: ${message}`);
    } finally {
      if (uploadAbortRef.current === controller) uploadAbortRef.current = null;
    }
  }

  function updateField(id: string, value: string) {
    setFields((current) => current.map((field) => field.id === id ? { ...field, value, confirmed: false, conflict: false } : field));
    setSelectedId(id);
  }

  function confirmField(id: string) {
    const item = fields.find((field) => field.id === id);
    const original = INITIAL_FIELDS.find((field) => field.id === id);
    const corrected = Boolean(item && original && item.value !== original.value);
    setFields((current) => current.map((field) => field.id === id ? { ...field, confirmed: true } : field));
    setAuditEvents((current) => [...current, { action: corrected ? "Field corrected" : "Field confirmed", fieldId: id, timestamp: new Date().toISOString() }]);
    setAnnouncement(corrected
      ? `${item?.label || "Field"} correction confirmed. Downstream amounts were recomputed from confirmed values.`
      : `${item?.label || "Field"} confirmed. Downstream amounts will use the confirmed value.`);
  }

  function confirmAll() {
    setFields((current) => current.map((field) => ({ ...field, confirmed: true })));
    setAuditEvents(fields.map((field) => ({ action: "Field confirmed", fieldId: field.id, timestamp: new Date().toISOString() })));
    setAnnouncement("All extracted fields confirmed. The deterministic comparison is now available.");
  }

  const { calculation } = confirmedCalculation(fields, householdSize);
  const annual = calculation.totalAnnualAmount === null ? null : Number(calculation.totalAnnualAmount);
  const stepGuide: Omit<ScreenGuideProps, "id"> = step === "profile"
    ? !loaded
      ? {
        context: "Step 1 of 3 · Check documents",
        title: "Start with an invented document set",
        description: "This screen turns document text into facts that you can check. Nothing enters the calculation yet.",
        action: "Choose a synthetic fixture and load it. The local uploader is for newly created synthetic PDFs only.",
        next: "The extracted facts appear beside their source so you can correct and confirm them.",
      }
      : !allConfirmed
        ? {
          context: "Step 1 of 3 · Check documents",
          title: "Check each fact against the document",
          description: "Only facts you confirm can be used later. Selecting a fact shows the exact source text and box.",
          action: `${remainingCount} ${remainingCount === 1 ? "fact needs" : "facts need"} your confirmation. Correct anything that is wrong, then confirm it.`,
          next: "When every fact is confirmed, step 2 opens and shows the calculation.",
        }
        : {
          context: "Step 1 of 3 · Check documents",
          title: "All document facts are confirmed",
          description: "The calculation can now use the values you checked. You can still edit a fact, which will require confirmation again.",
          action: "Continue to step 2, or select a fact if you need to review it again.",
          next: "Step 2 shows how the confirmed amounts become a yearly amount and compares it with one public value.",
        }
    : step === "understand"
      ? {
        context: "Step 2 of 3 · See the calculation",
        title: "See exactly how the yearly amount was calculated",
        description: "This screen uses only confirmed facts and places the result beside a published scenario value. It does not decide eligibility or approval.",
        action: "Check the household size, the multiplication shown for each source, and the effective date of the public value.",
        next: "Step 3 shows missing documents and lets you download a file for human review.",
      }
      : step === "prepare"
        ? {
          context: "Step 3 of 3 · Prepare a review file",
          title: "Make gaps clear before a human reviews the packet",
          description: "This screen lists what is ready, what is missing, and what still needs confirmation. A download is not an application submission.",
          action: "Review the checklist and note, then download the review ZIP when it is ready.",
          next: "The ZIP is saved to this device only. Nothing is sent to a property or reviewer.",
        }
        : {
          context: "Optional · Separate project directory",
          title: "Browse projects without changing the document review",
          description: "This directory is not step 4. It does not rank projects and has no vacancy, waitlist, current rent, or application data.",
          action: "Use city, ZIP, or bedroom inventory to narrow the alphabetical list.",
          next: "The filters only change this directory view. Your confirmed facts and review packet stay unchanged.",
        };

  return (
    <main id={visible ? "main" : undefined} className="workspace" hidden={!visible}>
      <div className="demo-banner" role="status">
        <span><strong>Fixture fallback</strong> Bundled synthetic data keeps the complete flow available without an API key. No real documents are accepted.</span>
        <a href="https://developers.openai.com/api/docs/guides/your-data" target="_blank" rel="noreferrer">API data controls ↗</a>
      </div>
      <div className="workspace-top">
        <div className="workspace-heading">
          <h1>Juniper Court</h1>
          <p>Fictional Los Angeles County readiness scenario</p>
        </div>
        <div className="scenario-card" aria-label="Scenario facts">
          <div><span>Program</span><strong>CTCAC LIHTC</strong></div>
          <div><span>Election</span><strong>40–60</strong></div>
          <div><span>Placed in service</span><strong>Jun 15, 2026</strong></div>
          <div><span>Applicant</span><strong>New · synthetic</strong></div>
        </div>
      </div>
      <nav className="journey-nav" aria-label="Readiness journey">
        <button className="journey-tab" aria-label="Profile" aria-current={step === "profile" ? "step" : undefined} onClick={() => changeStep("profile")}>
          <UserRound size={18} aria-hidden="true" /><span>1. Check documents<small>{loaded ? `${confirmedCount}/${fields.length} facts confirmed` : "start here"}</small></span>
        </button>
        <button className="journey-tab" aria-label="Understand" aria-describedby={!allConfirmed ? "journey-lock-message" : undefined} aria-current={step === "understand" ? "step" : undefined} onClick={() => changeStep("understand")} disabled={!allConfirmed}>
          <BookOpen size={18} aria-hidden="true" /><span>2. See the math<small>{allConfirmed ? (annual === null ? "needs more information" : money(annual)) : "locked until facts are confirmed"}</small></span>
        </button>
        <button className="journey-tab" aria-label="Prepare" aria-describedby={!allConfirmed ? "journey-lock-message" : undefined} aria-current={step === "prepare" ? "step" : undefined} onClick={() => changeStep("prepare")} disabled={!allConfirmed}>
          <FileCheck2 size={18} aria-hidden="true" /><span>3. Build review file<small>{allConfirmed ? (packetExported ? "downloaded" : "check gaps and download") : "locked until facts are confirmed"}</small></span>
        </button>
        <button className="journey-tab optional-tab" aria-label="Discover" aria-current={step === "discover" ? "step" : undefined} onClick={() => changeStep("discover")}>
          <Search size={18} aria-hidden="true" /><span>Find projects<small>optional · separate directory</small></span>
        </button>
      </nav>

      <p id="journey-lock-message" className={`journey-status ${allConfirmed ? "ready" : "locked"}`}>
        {allConfirmed
          ? <><CheckCircle2 size={16} aria-hidden="true" /> All facts are confirmed. Steps 2 and 3 are open.</>
          : <><LockKeyhole size={16} aria-hidden="true" /> {loaded ? `${remainingCount} ${remainingCount === 1 ? "fact remains" : "facts remain"}. Confirm every fact to open steps 2 and 3.` : "Load a document set, then confirm every fact to open steps 2 and 3."}</>}
      </p>

      <ScreenGuide
        key={step}
        id={`screen-guide-${step}`}
        {...stepGuide}
      />

      {announcement ? (
        <div className="transition-status" role="status" aria-live="polite" aria-atomic="true">
          <CheckCircle2 size={17} aria-hidden="true" />
          <span>{announcement}</span>
        </div>
      ) : null}

      <div className="main-grid">
        <div className="content-panel">
          {step === "profile" ? (
            <ProfileStep
              fixture={fixture}
              setFixture={setFixture}
              loaded={loaded}
              adversarial={adversarial}
              loadFixture={loadFixture}
              loadingFixture={loadingFixture}
              extractionMode={extractionMode}
              extractionWarnings={extractionWarnings}
              parseMethod={parseMethod}
              fields={fields}
              selectedId={selectedId}
              setSelectedId={setSelectedId}
              updateField={updateField}
              confirmAll={confirmAll}
              uploadDocumentKind={uploadDocumentKind}
              setUploadDocumentKind={setUploadDocumentKind}
              uploadPdf={uploadPdf}
              uploadProgress={uploadProgress}
              uploadedPages={uploadedPages}
              isLocalUpload={isLocalUpload}
              uploadBusy={uploadBusy}
              onNext={() => changeStep("understand")}
            />
          ) : null}
          {step === "understand" ? (
            <UnderstandStep
              fields={fields}
              householdSize={householdSize}
              setHouseholdSize={setHouseholdSize}
              onBack={() => changeStep("profile")}
              onNext={() => changeStep("prepare")}
            />
          ) : null}
          {step === "prepare" ? (
            <PrepareStep
              fields={fields}
              householdSize={householdSize}
              localTest={isLocalUpload}
              onBack={() => changeStep("understand")}
              onExported={() => {
                setPacketExported(true);
                setAnnouncement("Review ZIP download started. It was saved to this device only; nothing was submitted. Original documents and evidence crops were excluded.");
              }}
            />
          ) : null}
          {step === "discover" ? <DiscoverStep /> : null}
        </div>
        <aside className="side-panel" aria-labelledby="session-heading">
          <h3 id="session-heading">This session</h3>
          <p>Browser memory only. Nothing is written to an applicant database.</p>
          <div className="side-progress">
            <div className="side-progress-row"><span>Source</span><span>{loaded ? (isLocalUpload ? "Local PDF" : adversarial ? "Adversarial" : "Standard fixture") : "Not loaded"}</span></div>
            <div className="side-progress-row"><span>Confirmed fields</span><span>{confirmedCount} / {fields.length}</span></div>
            <div className="side-progress-row"><span>Visible gaps</span><span>{loaded ? "VOE + application" : "—"}</span></div>
            <div className="side-progress-row"><span>Packet</span><span>{packetExported ? "Exported" : "Not exported"}</span></div>
          </div>
          <div className="evidence-list" role="region" aria-labelledby="audit-heading">
            <h3 id="audit-heading">Audit activity</h3>
            {auditEvents.length ? (
              <ul>
                {auditEvents.map((event, index) => (
                  <li key={`${event.timestamp}-${index}`}>{event.action} · {event.fieldId || "session"}</li>
                ))}
              </ul>
            ) : <p>No actions yet.</p>}
          </div>
          <div className="privacy-note">
            <KeyRound size={15} aria-hidden="true" /> API requests use <strong>store:false</strong> and no Files API or vector store. This setting alone is not a Zero Data Retention guarantee.
          </div>
          <button className="danger-button" onClick={onDelete} style={{ width: "100%", marginTop: "1rem" }}>
            <Trash2 size={16} aria-hidden="true" /> Delete session
          </button>
          <p style={{ marginTop: ".65rem", fontSize: ".68rem" }}>Clears this work and returns to the safety screen. Loaded documents, confirmed facts, and the audit list cannot be restored.</p>
        </aside>
      </div>
    </main>
  );
}

export function RealDoorApp() {
  const [screen, setScreen] = useState<Screen>("landing");
  const [accepted, setAccepted] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [workspaceActive, setWorkspaceActive] = useState(false);
  const [workspaceStep, setWorkspaceStep] = useState<JourneyStep>("profile");
  const [sessionDeleted, setSessionDeleted] = useState(false);

  useEffect(() => {
    const targetId = screen === "landing"
      ? "hero-title"
      : screen === "consent"
        ? "screen-guide-consent"
        : `screen-guide-${workspaceStep}`;
    focusTransitionTarget(targetId);
  }, [screen, workspaceStep]);

  function moveToScreen(next: Screen, message = "") {
    setAnnouncement(message);
    setScreen(next);
  }

  function openWorkspace() {
    const returning = workspaceActive;
    setSessionDeleted(false);
    setWorkspaceActive(true);
    moveToScreen(
      "workspace",
      returning
        ? "Review resumed at the same step. Your loaded fixture, confirmed facts, and packet status were preserved."
        : "Step 1 opened. Load an invented document set, then check and confirm each fact.",
    );
  }

  function deleteSession() {
    window.localStorage.clear();
    window.sessionStorage.clear();
    setAccepted(false);
    setWorkspaceActive(false);
    setWorkspaceStep("profile");
    setSessionDeleted(true);
    moveToScreen("consent", "Session deleted. Loaded documents, confirmed facts, temporary URLs, and audit activity were cleared.");
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to main content</a>
      <SiteHeader
        onHome={() => moveToScreen(
          "landing",
          screen === "workspace" ? "Review paused. Your current step and work are preserved until you resume or delete the session." : "",
        )}
        onPrivacy={() => moveToScreen(
          "consent",
          screen === "workspace" ? "Review paused while you review the limits. Return to the workspace to continue at the same step." : "",
        )}
      />
      {screen === "landing" ? (
        <Landing
          hasActiveSession={workspaceActive}
          onStart={() => {
            setSessionDeleted(false);
            moveToScreen("consent");
          }}
          onResume={openWorkspace}
          onLearn={() => document.getElementById("safeguards")?.scrollIntoView({ behavior: "smooth" })}
        />
      ) : null}
      {screen === "consent" ? (
        <>
          <Consent
            accepted={accepted}
            resume={workspaceActive}
            setAccepted={setAccepted}
            onBack={() => moveToScreen(
              "landing",
              workspaceActive ? "Review remains paused. Resume returns to the same step with your work intact." : "",
            )}
            onContinue={openWorkspace}
          />
        </>
      ) : null}
      {workspaceActive ? (
        <Workspace
          visible={screen === "workspace"}
          onDelete={deleteSession}
          onStepChange={setWorkspaceStep}
          announcement={announcement}
          setAnnouncement={setAnnouncement}
        />
      ) : null}
      {screen !== "workspace" && (sessionDeleted || announcement) ? (
        <div role="status" aria-live="polite" className="session-announcement">
          {sessionDeleted ? "Session deleted. Loaded documents, confirmed facts, temporary URLs, and audit activity were cleared." : announcement}
        </div>
      ) : null}
    </div>
  );
}
