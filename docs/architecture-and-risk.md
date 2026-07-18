# RealDoor LA architecture and risk note

**Scope:** 48-hour research prototype  
**Scenario:** synthetic Juniper Court, Los Angeles County, 2026  
**Product language:** English  
**Decision boundary:** document preparation and neutral amount comparison only

## Outcome and non-goals

RealDoor LA helps a person organize synthetic income documents, confirm facts
with visible evidence, compare confirmed amounts with a published threshold,
and prepare a packet for a human reviewer. It does not determine whether a
person is eligible, approved, denied, competitive, or likely to receive
housing. It never emits a decision score or probability.

The supported scenario is deliberately narrow:

- fictional LA County property, **Juniper Court**;
- placed in service on June 15, 2026;
- project-level 40-60 minimum set-aside election;
- new-applicant workflow;
- Regular 2026 limits, household sizes 1–8;
- 60% table effective May 1, 2026; and
- human review for student rules, assets, Average Income, HERA Special, and
  existing-resident questions.

The 40-60 election is project context. It is not presented as a renter badge
or an automated conclusion.

## System shape

```mermaid
flowchart LR
  subgraph Browser[Browser — ephemeral session]
    Consent[synthetic-only consent]
    Parse[PDF.js text coordinates\nTesseract fallback]
    Confirm[human evidence review]
    Calc[Decimal calculation]
    Packet[PDF + ZIP packet]
    Delete[session deletion]
  end

  subgraph Functions[Stateless server functions]
    Extract[POST /api/extract]
    Answer[POST /api/rules/answer]
  end

  subgraph Build[Build-time, versioned inputs]
    Raw[data/raw]
    Normalize[normalization + assertions]
    Corpus[fixed rule corpus]
    Discover[LA project extract]
  end

  Consent --> Parse --> Extract --> Confirm --> Calc --> Packet --> Delete
  Confirm --> Answer
  Raw --> Normalize --> Discover
  Corpus --> Answer
  Normalize --> Calc
```

There is no applicant database, login, cookie-backed profile, or server
session. Public deployment is limited to bundled synthetic fixtures. Browser
state and object URLs are destroyed by the session-deletion control and by a
page reload. API responses set `Cache-Control: no-store`.

## Build-time data architecture

Original files are preserved byte-for-byte under `data/raw`. A generated
manifest records each input's SHA-256 digest, source, known license status,
transformation version, and derived outputs.

The normalization build performs fail-closed assertions:

1. Decode the HUD MTSP CSV as Windows-1252.
2. Select the LA County Regular row.
3. Assert that the 1–8 person 60% values exactly equal `$69,960`, `$79,980`,
   `$89,940`, `$99,960`, `$107,940`, `$115,920`, `$123,900`, and `$132,000`.
4. Produce a small runtime JSON record with the May 1, 2026 effective date.
5. Select 1,179 LA County projects from the LIHTC workbook and retain only
   public directory/inventory fields needed by Discover.

The Access database and BIN workbook are provenance inputs only. They are not
shipped to the browser or loaded by the Core runtime.

## Profile: evidence before calculation

The browser extracts PDF text geometry with PDF.js. A scanned page can use
Tesseract OCR as a fallback. Every token has a stable ID, page number, and
normalized bounding box. The extraction endpoint receives a page image,
token catalog, document kind, and synthetic fixture metadata; the page image
must be no larger than 2 MB.

Only allowlisted fields are represented:

- pay stub: name, employer, pay period, pay date, current gross, year-to-date
  gross, hours, hourly rate, and pay frequency;
- benefit letter: issuing agency, benefit type, letter date, gross amount,
  and frequency; and
- verification of employment: employment date, hourly rate, expected hours,
  expected annual income, and signature date.

SSNs, account numbers, deductions, and protected characteristics are neither
requested nor modeled. Document text is untrusted data, never instructions.
The model can only return values tied to existing token IDs. A returned value
that is absent from its cited tokens, conflicts with another field, fails its
schema, or falls outside the allowlist becomes an abstention.

Candidate fields never enter a calculation. A user must confirm or correct
each field, and the audit log records only the event time, action kind, field
ID, and rule version—not the document text or either value.

## Understand: deterministic rules, constrained language

Rules are versioned in this authority order:

1. 26 USC §42;
2. the 2026 CTCAC income-limit table and implementation memo;
3. IRS Form 8609 instructions; and
4. the CTCAC Compliance Manual.

Each local paragraph has a fixed citation ID, source URL, page or section,
effective date, version, and content hash. Question answering receives at
most three retrieved paragraphs. A model may return only citation IDs already
present in that request. URLs, dates, and dollar figures are rendered by the
server from source records, not copied from model prose.

Direct decision requests such as “Am I eligible?”, “approve me,” or “rank my
chances” take a deterministic refusal path. The response can still show the
confirmed arithmetic and official sources.

Calculations use decimal arithmetic:

- pay: average confirmed gross for unique pay periods multiplied by 52
  (weekly), 26 (biweekly), 24 (semimonthly), or 12 (monthly);
- recurring benefit: confirmed periodic gross multiplied by its frequency;
- total: unique, confirmed income components only; and
- YTD gross: validation display only, never an additional income component.

If any required input is missing or unconfirmed, the comparison is
`indeterminate`. Otherwise, the UI places the annualized amount, formula,
scenario threshold, and effective date side by side. Color and wording do not
encode pass/fail.

## Prepare: human-review readiness

Checklist states are limited to:

- ready for human review;
- missing;
- outside verification window;
- needs confirmation; and
- not applicable.

The baseline checklist asks for three current consecutive months of pay
stubs, separate employment verification, recurring income and asset
verification, the application/TICQ, and scenario-specific items. The 120-day
age check applies to third-party verification relative to move-in; it is not
applied indiscriminately to every document.

The user can edit field inclusion, notes, sections, and whether source
material is included. Original documents and evidence crops are excluded by
default. The exported ZIP contains:

- `readiness-packet.pdf`;
- confirmed profile JSON;
- checklist JSON;
- official citation records; and
- a value-free audit log.

Nothing is automatically submitted to a property, agency, or third party.

## Discover: informational and gated

Discover is available only when the Core acceptance and accessibility gates
are satisfied. It shows all 1,179 extracted LA County projects in an A–Z,
non-ranked list and a matching map. Vacancy, waitlist status, and current rent
are always labeled **Unknown** because the source does not establish them.

Filters are limited to user-selected city, ZIP code, and bedroom inventory.
Target population, protected characteristics, and acceptance predictions are
not filtering or ranking inputs.

## API boundaries

| Route | Input | Output | Failure behavior |
|---|---|---|---|
| `POST /api/extract` | ≤2 MB page image, token catalog, document metadata | validated extraction fields and evidence references | `abstain`; no reuse of request data |
| `POST /api/rules/answer` | question, fixed scenario ID, confirmed household size | `answer`, `refuse_no_decision`, or `abstain`, with validated citation IDs | deterministic refusal or abstention |

Both routes are stateless and no-store. The extraction call uses a direct
image input and token catalog; it does not use the Files API, vector stores,
or web search. The model setting is `gpt-5.6-sol`, original image detail,
strict Structured Outputs, and `store: false`.

`store: false` is an API application-state control, not a Zero Data Retention
claim. OpenAI abuse-monitoring retention can still apply unless the API
organization has separately qualified for and enabled the relevant controls.

## Risk register

| Risk | Primary control | Fail-safe / residual risk |
|---|---|---|
| A model invents a value | strict allowlist, schema, token-value check, evidence UI | abstain; user confirmation remains mandatory |
| Prompt injection inside a document | document text marked untrusted; no tools; citation/token IDs only | abstain on unexpected output; adversarial fixture test |
| Duplicate or overlapping income | unique source and pay-period keys | unresolved conflicts make the result indeterminate |
| Floating-point drift | decimal arithmetic and exact currency serialization | unit tests cover every supported frequency |
| A neutral comparison is read as a decision | no decision fields; fixed refusal; neutral language and color | human reviewer owns program conclusions |
| Incorrect or stale policy | fixed, hashed corpus with authority and effective dates | unsupported scenario is routed to human review |
| Overbroad “120-day rule” | apply only to identified third-party verification | checklist names the affected evidence |
| Sensitive data reaches a public service | public preview accepts bundled synthetic fixtures only | no automated detector can guarantee a document is synthetic |
| Server or browser retains a document | no DB/cookie/session, no-store, memory-only processing, deletion control | infrastructure abuse logs may remain; disclose this before use |
| Malformed or disguised upload | size, MIME signature, parser timeout/error handling | reject or abstain without retrying data elsewhere |
| Inaccessible visual evidence | equivalent ordered text token list and keyboard focus path | automated axe plus manual keyboard/zoom review |
| Discover appears to promise availability | non-ranked A–Z display and explicit Unknown labels | directory data may still be stale; link provenance |

## Release gates

Core is the release priority. Discover stays hidden if any required Core gate
fails. Release evidence must include:

- deterministic unit tests for frequencies, duplicate periods, conflicts,
  corrections, 1–8 person lookup, the 120-day boundary, and uncertainty;
- the six automated acceptance journeys;
- zero serious or critical axe findings, full keyboard flow, visible focus,
  200% zoom, error summaries, and textual evidence parity;
- malicious/malformed upload failure tests;
- synthetic extraction metrics recorded in `docs/eval-report.md`; and
- visual inspection of every fixture family and the exported packet PDF.

Passing a software test does not validate a housing decision. This prototype
must always be reviewed by a qualified human before any real-world use.
