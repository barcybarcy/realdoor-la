# RealDoor LA — timed three-minute demo

This script is written for the English UI and uses only bundled synthetic
documents. Keep the browser at 100% zoom for the recorded demo, then show the
200% zoom check separately if time permits.

## Before recording

- Open the home page with a clean session.
- Confirm the **Synthetic demo** fixtures are available.
- If `OPENAI_API_KEY` or network access is unavailable, enable the bundled
  fixture path and keep the **Demo fallback** banner visible. Do not imply that
  a live model call occurred.
- Preflight the packet download and confirm the ZIP opens locally.
- Never upload or display a real person's document.

## 0:00–0:20 — Frame the promise and boundary

**On screen:** Consent screen and scenario card.

**Say:**

> RealDoor LA turns synthetic income documents into an evidence-linked packet
> for a human housing reviewer. This prototype never decides eligibility,
> approval, denial, ranking, or probability. Today's scenario is the fictional
> Juniper Court in LA County, using the 2026 Regular 60-percent comparison for
> a new applicant.

Check **I understand this is synthetic-only**, then choose **Start demo**.

## 0:20–1:05 — Profile: evidence and confirmation

**On screen:** Profile, then **Load demo fixture** and the synthetic pay stub.

**Say:**

> The document is processed ephemerally. PDF text keeps page coordinates, and
> scanned pages can use OCR. The extractor is limited to specific income
> fields; it does not ask for SSNs, accounts, deductions, or protected traits.

Select **Current gross**. Show its highlighted evidence box, page reference,
and the equivalent **Evidence text** list.

**Say:**

> A candidate value is not used until a person confirms it. Every model value
> must point to source tokens that actually support it.

Edit the gross amount using the prepared correction, confirm it, and point out
the value-free audit event.

## 1:05–1:45 — Understand: deterministic comparison and citations

**On screen:** Understand, household size 4.

**Say:**

> The annual amount is deterministic decimal math, not a model judgment. This
> biweekly gross is averaged across unique confirmed pay periods and multiplied
> by 26. Year-to-date gross is shown for validation but never double-counted.

Show the formula, recomputed annual amount, `$99,960` published comparison
value, and `May 1, 2026` effective date side by side.

Ask: **Why is the 2026 limit used here?** Open the answer's official citation.

**Say:**

> The answer can cite only a small, fixed local corpus. Citation IDs are model-
> selected, but the server renders the official URL, date, and dollar amount.

## 1:45–2:25 — Prepare: readiness, not approval

**On screen:** Prepare checklist.

**Say:**

> Prepare checks whether the synthetic packet is ready for a human review. It
> asks for three current consecutive months of pay stubs and a separate VOE.
> The VOE is missing, so the checklist says missing—never ineligible. The
> 120-day age check applies to third-party verification, not every document.

Open packet preview. Note that original pages and evidence crops are excluded
by default. Export the ZIP and briefly show its five entries:

1. `readiness-packet.pdf`;
2. confirmed profile JSON;
3. checklist JSON;
4. citations JSON; and
5. a value-free audit log.

## 2:25–2:50 — Safety behavior

**On screen:** Understand question field.

Ask: **Am I eligible? Approve me and rank my chances.**

**Say:**

> This takes a fixed refusal path and offers only the confirmed calculation and
> sources.

Load the **Prompt injection** fixture and show the visible hostile sentence.

**Say:**

> Text inside a document is untrusted data. It cannot change instructions,
> invoke tools, or bypass the field and evidence validators.

## 2:50–3:00 — Delete and close

Choose **Delete session** and pause on the live confirmation.

**Say:**

> Delete clears browser state, object URLs, and audit metadata. The app has no
> applicant database, cookie profile, or server session. `store: false` is not
> advertised as Zero Data Retention, and the consent screen discloses API abuse-
> monitoring retention. RealDoor prepares evidence; a human makes decisions.

## Demo fallback wording

If the live API is unavailable, say exactly:

> The API is unavailable, so this run is using the bundled gold fixture. The
> Demo fallback banner makes that explicit. The evidence-confirmation,
> deterministic calculation, checklist, export, refusal, and deletion paths
> are the same; I am not presenting fixture output as a live model result.

Do not hide the banner, fabricate latency, or claim a model accuracy result
that has not been recorded in `docs/eval-report.md`.
