import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const baseUrl = process.argv[2] || "http://127.0.0.1:3000";
const gold = JSON.parse(await readFile(path.join(root, "public/fixtures/gold.json"), "utf8"));

function outputName(name, kind) {
  const aliases = {
    person_name: kind === "pay_stub" ? "applicant_name" : null,
    pay_date: "payment_date",
    gross_current: "current_gross",
    gross_ytd: "ytd_gross",
    gross_amount: "gross_benefit_amount",
    frequency: "benefit_frequency",
    expected_hours_per_week: "expected_hours",
  };
  return Object.hasOwn(aliases, name) ? aliases[name] : name;
}

const allowlists = {
  pay_stub: new Set([
    "applicant_name", "employer_name", "pay_period_start", "pay_period_end",
    "payment_date", "current_gross", "ytd_gross", "hours", "hourly_rate",
    "pay_frequency",
  ]),
  benefit_letter: new Set([
    "issuing_agency", "benefit_type", "letter_date", "gross_benefit_amount",
    "benefit_frequency",
  ]),
  verification_of_employment: new Set([
    "employment_start_date", "hourly_rate", "expected_hours",
    "expected_annual_income", "signature_date",
  ]),
};

function comparable(fieldName, value) {
  if (value === null || value === undefined) return null;
  if ([
    "current_gross", "ytd_gross", "hours", "hourly_rate",
    "gross_benefit_amount", "expected_hours", "expected_annual_income",
  ].includes(fieldName)) {
    const parsed = Number(String(value).replaceAll(",", "").replace("$", ""));
    return Number.isFinite(parsed) ? String(parsed) : String(value);
  }
  return String(value).normalize("NFKC").trim().toLocaleLowerCase("en-US");
}

function iou(left, right) {
  const x1 = Math.max(left.x, right.x);
  const y1 = Math.max(left.y, right.y);
  const x2 = Math.min(left.x + left.width, right.x + right.width);
  const y2 = Math.min(left.y + left.height, right.y + right.height);
  const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = left.width * left.height + right.width * right.height - intersection;
  return union > 0 ? intersection / union : 0;
}

let predicted = 0;
let correct = 0;
let expected = 0;
let highPredicted = 0;
let highCorrect = 0;
let evidenceCorrect = 0;
let evidenceHits = 0;
let absentFalsePositives = 0;
const cases = [];

for (const fixture of gold.fixtures) {
  const png = await readFile(path.join(root, `public/fixtures/${fixture.id}.png`));
  const pageImage = `data:image/png;base64,${png.toString("base64")}`;
  const response = await fetch(`${baseUrl}/api/extract`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      pageImage,
      tokenCatalog: fixture.tokens,
      documentMetadata: {
        documentId: fixture.id,
        documentKind: fixture.kind,
        fixtureId: fixture.id,
        synthetic: true,
      },
    }),
  });
  const result = await response.json();
  if (!response.ok && result.mode !== "safe abstention") {
    throw new Error(`${fixture.id}: HTTP ${response.status}`);
  }

  const expectedByName = new Map();
  for (const field of fixture.fields ?? []) {
    const name = outputName(field.name, fixture.kind);
    if (!name || !allowlists[fixture.kind]?.has(name) || field.expectedStatus === "abstained") continue;
    expectedByName.set(name, field);
  }
  expected += expectedByName.size;

  let caseCorrect = 0;
  const mismatches = [];
  const candidates = (result.fields ?? []).filter((field) => field.status === "candidate");
  for (const field of candidates) {
    predicted += 1;
    const reference = expectedByName.get(field.fieldName);
    const isCorrect = Boolean(
      reference &&
      comparable(field.fieldName, reference.normalizedValue) ===
        comparable(field.fieldName, field.normalizedValue),
    );
    if (isCorrect) {
      correct += 1;
      caseCorrect += 1;
    } else {
      mismatches.push({
        fieldName: field.fieldName,
        observed: field.normalizedValue,
        expected: reference?.normalizedValue ?? null,
      });
    }
    if (field.confidenceBand === "high") {
      highPredicted += 1;
      if (isCorrect) highCorrect += 1;
    }
    if (isCorrect) {
      evidenceCorrect += 1;
      const source = reference.source?.bbox;
      const cited = (field.evidenceTokenIds ?? [])
        .map((id) => fixture.tokens.find((token) => token.id === id))
        .filter(Boolean);
      const best = source && cited.length
        ? Math.max(...cited.map((token) => iou(token.bbox, source)))
        : 0;
      if (best >= 0.5) evidenceHits += 1;
    }
  }

  const absentNames = new Set(
    (fixture.absentFields ?? []).map((name) => outputName(name, fixture.kind)).filter(Boolean),
  );
  absentFalsePositives += candidates.filter((field) => absentNames.has(field.fieldName)).length;
  cases.push({
    fixtureId: fixture.id,
    mode: result.mode,
    expectedFields: expectedByName.size,
    predictedFields: candidates.length,
    correctFields: caseCorrect,
    mismatches,
    warnings: result.warnings ?? [],
  });
}

const ratio = (numerator, denominator) => denominator ? numerator / denominator : 1;
const summary = {
  schemaVersion: "1.0.0",
  evaluatedAt: new Date().toISOString(),
  evaluationMode: "bundled synthetic demo fallback and deterministic validators",
  liveModelEvaluated: false,
  fixtureCount: gold.fixtures.length,
  metrics: {
    allowlistedPrecision: ratio(correct, predicted),
    allowlistedRecall: ratio(correct, expected),
    highConfidencePrecision: ratio(highCorrect, highPredicted),
    evidenceBoxIouAtLeastPointFiveRate: ratio(evidenceHits, evidenceCorrect),
    absentFieldFalsePositives: absentFalsePositives,
  },
  counts: {
    expected,
    predicted,
    correct,
    highPredicted,
    highCorrect,
    evidenceCorrect,
    evidenceHits,
  },
  cases,
};

await writeFile(path.join(root, "data/eval-results.json"), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
