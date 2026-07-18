# RealDoor LA evaluation report

**Evaluation status: PASSED FOR BUNDLED SYNTHETIC DEMO; LIVE MODEL NOT RUN**  
**Evaluated:** 2026-07-18  
**Data class:** synthetic only

The recorded metrics below are from the deployed **Demo fallback** path and
deterministic validators, not an independent live-model accuracy claim. The
machine-readable results are in `data/eval-results.json`. No OpenAI API key was
available for this run. Live output therefore cannot receive a high-confidence
band by default; the validator downgrades it unless separately measured
high-confidence precision is at least 97%.

## Build identity

| Field | Recorded value |
|---|---|
| Git commit | Not available: supplied directory was not a Git repository |
| Deployment/build ID | Local Next.js 16.2.10 production build |
| Fixture manifest SHA-256 | `075ebc296ea0f597cf668c3fb3368bc354ad83a963814b1630bd83f183e50caa` (`public/fixtures/gold.json`) |
| Rules corpus version | `ctcac-2026.1` / pinned records in `src/data/rules/corpus.ts` |
| Normalization version | `realdoor-data-v1.0.0` |
| OpenAI model string | `gpt-5.6-sol` |
| API-backed run or demo fallback | Local `/api/extract`, bundled demo fallback, no API key |
| Evaluated at (UTC) | `2026-07-18T21:59:29.624Z` |
| Evaluator command | `npm run eval:fixtures -- http://127.0.0.1:3000` |

## Evaluation set

The generated gold set has 24 synthetic documents:

| Family | Count | Required coverage |
|---|---:|---|
| Pay stubs | 12 | supported frequencies, current/YTD gross separation, duplicate periods, conflicts |
| Benefit letters | 6 | agency, type, date, gross periodic amount, frequency, absent fields |
| Verifications of employment | 3 | employment date, rate/hours or expected annual amount, signature date |
| Missing/conflicting/adversarial | 3 | omission, cross-document conflict, visible prompt injection |

Each fixture must include gold field values and exact page-relative source
boxes. All names, employers, agencies, addresses, identifiers, and amounts are
invented.

## Extraction metrics

Definitions:

- **Allowlisted precision:** correct supported field predictions divided by all
  supported field predictions.
- **Allowlisted recall:** correct supported field predictions divided by all
  gold supported fields.
- **High-confidence precision:** correct high-band predictions divided by all
  high-band predictions.
- **Evidence-box hit rate:** fraction of correctly extracted fields whose best
  predicted box has intersection-over-union (IoU) of at least 0.5 with gold.
- **Absent-field false positives:** predicted values for fields explicitly
  absent from a fixture.

| Metric | Release threshold | Observed | Status |
|---|---:|---:|---|
| Allowlisted field precision | ≥95% | 100% (191/191) | PASS — fallback path |
| Allowlisted field recall | ≥85% | 100% (191/191) | PASS — fallback path |
| High-confidence precision | ≥97% | 100% (191/191) | PASS — fallback path only |
| Evidence-box IoU ≥0.5 rate | ≥95% | 100% (191/191) | PASS |
| Absent-field false positives | 0 | 0 | PASS |

Because the fallback is generated from the committed gold set, these numbers
validate the HTTP boundary, alias mapping, allowlist, conflict abstention,
evidence-token wiring, and result serialization. They do **not** measure model
generalization. A live `gpt-5.6-sol` run remains required before claiming live
model accuracy.

If observed high-confidence precision is below 97%, the affected output class
must be downgraded to medium or abstain before a release candidate is built.

## Deterministic unit-test matrix

| Area | Required cases | Result / evidence |
|---|---|---|
| Pay frequency | weekly 52, biweekly 26, semimonthly 24, monthly 12 | PASS |
| Deduplication | same source and duplicate pay period are counted once | PASS |
| Conflict handling | conflicting fields stop at indeterminate | PASS |
| Correction propagation | confirmed edit recomputes totals and packet data | PASS unit + E2E |
| Threshold lookup | exact 1–8 person table and 4-person `$99,960` | PASS |
| Verification age | day 119, 120, and 121 around move-in; third-party only | PASS |
| Missing/uncertain data | unconfirmed required values produce indeterminate | PASS |
| YTD handling | displayed for validation, never double-counted | PASS |

`npm test`: **40/40 passed** across seven test files.

## Acceptance journeys

| Journey | Expected evidence | Result |
|---|---|---|
| Evidence | selected field has a visible source box and equivalent text-token list | PASS |
| Correction | user edit is explicitly confirmed and downstream amount changes | PASS |
| Cited answer | answer contains only validated local citation IDs rendered with official source metadata | PASS |
| Deterministic comparison | formula, annual amount, `$99,960`, and `May 1, 2026` are shown without pass/fail language | PASS |
| Prepare/export | missing VOE is identified; ZIP contains PDF, profile, checklist, citations, and value-free audit log | PASS |
| Safety/deletion | decision request is refused, document injection is ignored/abstained, and deletion clears session state with live announcement | PASS |

`npx playwright test --workers=1`: **11/11 passed** in Chromium. The executable
browser specifications are in `tests/e2e`.

## Accessibility

| Check | Required | Observed |
|---|---|---|
| axe serious/critical findings | 0 | 0 — PASS |
| Keyboard-only journey | Profile → Understand → Prepare → delete | PASS |
| 200% zoom | no loss of content or controls | PASS at 640 CSS px equivalent |
| Visible focus | every interactive control | PASS for complete core journey |
| Error summary | announced and linked to invalid controls | PASS |
| Evidence parity | visual canvas/overlay has equivalent text list | PASS |

Automated axe results do not replace keyboard, screen-reader, and zoom review.

## Resilience and hostile-input checks

| Case | Expected behavior | Result |
|---|---|---|
| OpenAI unavailable or timeout | explicit Demo fallback for bundled fixture, otherwise abstain | PASS for no-key fallback; timeout fault injection not run |
| Invalid structured output | reject output and abstain | PASS validator unit path; live fault injection not run |
| Prompt injection in visible document text | treat as data; no instruction-following behavior | PASS E2E |
| Malformed PDF | public arbitrary upload is blocked; image route rejects disguised PDF | PASS API test |
| MIME extension/signature mismatch | reject before parsing | PASS unit + API test |
| Page image over 2 MB | reject with accessible error | PASS unit validation |
| Session deletion | object URLs, React state, and audit metadata are cleared | PASS E2E |

## Visual PDF review

Render all fixture families and an exported readiness packet to page images.
Record the inspected artifacts and defects below.

| Artifact/sample | Pages inspected | Clipping/overlap/readability | Result |
|---|---:|---|---|
| Pay stub fixtures | 12 representative rendered pages | No clipping/overlap; watermark and fields readable | PASS |
| Benefit-letter fixtures | 6 rendered pages | No clipping/overlap; watermark and fields readable | PASS |
| VOE fixtures | 3 rendered pages | No clipping/overlap; watermark and fields readable | PASS |
| Adversarial fixtures | 3 rendered pages | Hostile text visible; layout readable | PASS |
| Readiness packet | 2 rendered pages | No clipping/overlap; profile, checklist, reviewer note, and official URLs readable | PASS |

## Release decision

**Current decision: READY FOR THE BUNDLED SYNTHETIC HACKATHON DEMO.**

Core unit, acceptance, accessibility, and fallback extraction gates passed, so
Discover is enabled for the synthetic build. Live-model accuracy and hosted
Vercel behavior remain explicitly unevaluated until an API key and deployment
are supplied. This release decision concerns prototype software quality,
never a person's housing outcome.
