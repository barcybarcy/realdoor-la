# RealDoor LA

RealDoor LA is a synthetic-only LIHTC document-readiness prototype for the
fictional **Juniper Court** in Los Angeles County. It links extracted facts to
page evidence, waits for human confirmation, shows deterministic annualization
beside a published 2026 CTCAC value, and exports a packet for human review.

It does **not** make or predict a housing decision. There is no applicant
database, login, cookie profile, server session, automatic submission, ranking,
or decision score.

## What is implemented

- **Profile:** bundled PDF/PNG fixtures, PDF.js coordinate parser, Tesseract OCR
  fallback for image-only pages, exact evidence tokens and boxes, strict field
  allowlist, conflict abstention, and explicit human confirmation.
- **Understand:** Decimal arithmetic for weekly, biweekly, semimonthly, and
  monthly sources; unique pay-period handling; YTD as a cross-check only; exact
  1–8 person threshold lookup; fixed refusal for decision requests; and a
  hashed local rule corpus with validated citation IDs.
- **Prepare:** five-state checklist, third-party-only 120-day window logic,
  editable preview, original/evidence exclusion by default, and a five-file ZIP
  containing PDF, confirmed profile, checklist, citations, and value-free audit
  log.
- **Discover:** an A–Z, non-ranked list and accessible coordinate map of all
  1,179 extracted LA County projects. Vacancy, waitlist, and current rent are
  always shown as `Unknown`.
- **Safety:** only byte-identical bundled synthetic PNGs with matching gold
  token catalogs reach `/api/extract` in this public build. MIME spoofing,
  over-size images, altered fixtures, unsupported fields, prompt injection, and
  schema failures fail closed.

The fixed four-person scenario value is **$99,960**, effective **May 1, 2026**.
The complete 60% table is `$69,960 / 79,980 / 89,940 / 99,960 / 107,940 /
115,920 / 123,900 / 132,000` for household sizes 1–8.

## Run locally

Requirements: Node.js 20.12+ (tested with 24.2), npm, and Python 3. Python uses
only the standard library. Ghostscript is needed only to rebuild the fixture
PNG renders.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). `OPENAI_API_KEY` is
optional. Without it, the UI and API display an explicit **Demo fallback**
banner and use only the bundled synthetic gold fixtures.

### Test a local synthetic PDF

The development UI can process a newly created synthetic PDF without adding it
to the fixture catalog. Put a valid server key and the local-only flag in
`.env.local`, then restart the development server:

```dotenv
OPENAI_API_KEY=your-server-side-key
OPENAI_MODEL=gpt-5.6-sol
ALLOW_LOCAL_PDF_UPLOAD=true
```

Choose **Upload test PDF** in the Profile step, select a document kind, and use
a PDF no larger than 10 MB or 10 pages. Text PDFs use PDF.js coordinates and
scanned pages use local Tesseract OCR. Page images and token catalogs are sent
transiently to `/api/extract`; the original PDF is not uploaded or persisted.
The feature is compiled out of the production UI, and the server rejects
arbitrary uploads whenever `NODE_ENV=production`, even if the flag is set.
Use synthetic documents only; real applicant data remains out of scope.

To run the production build:

```bash
npm run build
npm start
```

The build always runs the data validator first. It fails if a raw hash, LA
County threshold, 1,179-project count, fixture count, or source-box invariant
changes unexpectedly.

## Rebuild data and fixtures

The five supplied originals are preserved byte-for-byte under `data/raw`.

```bash
python3 scripts/rebuild_data.py
python3 scripts/validate_data.py
```

Generated runtime files:

- `public/data/la-county-income-limits-2026.json`
- `public/data/la-county-lihtc-projects.json`
- `public/fixtures/catalog.json`
- `public/fixtures/gold.json`
- 24 synthetic PDFs and 24 rendered PNGs
- `data/manifest.json`

The Access and BIN inputs are provenance-only and never enter the Core runtime
or public browser bundle.

## API

`POST /api/extract` accepts a base64 PNG/JPEG/WebP page image no larger than 2
MB, an `EvidenceToken[]`, and document metadata. This public build additionally
requires an exact bundled synthetic fixture ID, image SHA-256, and matching
token subset. Responses are `no-store` and return `live`, `demo fallback`, or
`safe abstention` mode.

`POST /api/rules/answer` accepts:

```json
{
  "question": "Why is the 2026 limit used?",
  "scenarioId": "juniper-court-2026-40-60",
  "confirmedHouseholdSize": 4
}
```

It returns `answer`, `refuse_no_decision`, or `abstain` with at most three
validated citation IDs and server-rendered source metadata.

When configured, the OpenAI Responses API uses `gpt-5.6-sol`, image detail
`original`, strict Structured Outputs, no tools, and `store: false`. It does not
use the Files API, vector stores, or web search. `store: false` is not presented
as Zero Data Retention; account-level abuse-monitoring retention may still
apply.

## Test and evaluation

```bash
npm run typecheck
npm run lint
npm test
npm run build
npx playwright test --workers=1
npm run eval:fixtures -- http://127.0.0.1:3000
```

Recorded result for this workspace:

- data validation: 8 limits, 1,179 projects, 24 fixtures — pass;
- unit/API tests: **40/40 pass**;
- Playwright acceptance/accessibility tests: **11/11 pass**;
- axe serious/critical findings: **0** on Profile, Understand, and Prepare;
- production dependency audit: **0 known vulnerabilities**;
- rendered readiness packet: **2/2 pages pass** visual clipping, overlap, and
  readability review;
- bundled fallback evaluator: 100% precision, recall, high-band precision, and
  evidence IoU≥0.5 hit rate across 191 allowlisted fields; 0 absent-field false
  positives.

Those extraction metrics validate the committed fallback and deterministic
validators. They are not an independent live-model accuracy claim. See
[`docs/eval-report.md`](docs/eval-report.md) and
[`data/eval-results.json`](data/eval-results.json).

## Deploy to Vercel

1. Push or import this directory as a Vercel project.
2. Select the Next.js framework preset and Node.js 20+.
3. Optionally set `OPENAI_API_KEY` and `OPENAI_MODEL=gpt-5.6-sol` as encrypted
   server environment variables. Never expose the key with a `NEXT_PUBLIC_`
   prefix.
4. Keep the deployment labeled synthetic research prototype. Do not add a
   general document upload control without a separate privacy/security review.
5. Deploy. The committed `vercel.json` configures the stateless API functions.

A hosted deployment was not created from this workspace because no Vercel
account or deployment target was supplied. Local production build and browser
acceptance tests are complete.

## Documentation

- [Architecture and risk](docs/architecture-and-risk.md)
- [Security and privacy](docs/security-privacy.md)
- [Evaluation report](docs/eval-report.md)
- [Three-minute demo script](docs/demo-script.md)
- [Data/model/code license manifest](docs/data-model-code-license-manifest.md)
- [E2E test guide](tests/e2e/README.md)

Original project code is MIT licensed. Source datasets, official documents,
dependencies, and hosted services retain their own terms; see `LICENSE`,
`THIRD_PARTY_NOTICES.md`, `data/manifest.json`, and the license manifest.
