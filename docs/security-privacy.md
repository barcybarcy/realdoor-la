# Security and privacy

## Short version

RealDoor LA is a synthetic-data research prototype. The public preview is not
for real tenants, real applications, or real personally identifiable
information. It does not transmit an application or produce a housing
decision. A qualified human remains responsible for every program conclusion.

## Data classification and permitted use

| Data class | Public preview policy |
|---|---|
| Bundled synthetic fixture | Allowed |
| User-created synthetic document | Local development only, with operator confirmation |
| Real applicant or tenant document | Prohibited |
| SSN, account number, deductions, protected characteristic | Not requested, not modeled, not permitted |
| Authentication secret / API key | Server environment only; never sent to the browser |

The safest control is product scope, not PII detection: a detector cannot
reliably prove that an arbitrary document is synthetic. The deployed preview
therefore exposes bundled fixture workflows rather than inviting real uploads.

## Data flow and lifetime

1. The browser holds a synthetic document in memory and creates temporary
   object URLs.
2. PDF.js extracts text and coordinates; Tesseract may process a scan fallback.
3. A page image of no more than 2 MB and its token catalog can be sent to the
   stateless extraction route.
4. The route sends a direct image and token catalog to the Responses API with
   strict output schema and `store: false`.
5. Confirmed fields, checklist state, and a minimal audit trail remain in
   browser memory.
6. Packet generation writes only the user-requested download. Original pages
   and evidence crops are off by default.
7. **Delete session** revokes object URLs and clears document, field, packet,
   and audit state, then announces completion through a live region.

There is no applicant database, cookie-backed profile, server session, vector
store, Files API upload, web search, analytics payload, or automatic
submission destination in scope. API responses use `Cache-Control: no-store`.

## OpenAI retention disclosure

`store: false` prevents the response from being retained as Responses API
application state. It does **not** by itself mean the API organization has
Zero Data Retention. OpenAI abuse-monitoring retention can apply unless the
organization has separately qualified for and enabled relevant data controls.
The consent screen links to the current
[OpenAI data-controls documentation](https://developers.openai.com/api/docs/guides/your-data)
and states this distinction before any request.

No team member should claim ZDR based only on a request parameter. Deployment
owners must also review hosting-platform logs, observability, error reporting,
and CDN configuration; they can retain request metadata even when application
code has no database.

## Input and parser controls

- Accept only the explicit synthetic-fixture path in the public build.
- Enforce the 2 MB decoded page-image limit before a model call.
- Check both declared MIME type and file signature; an extension is not proof.
- Limit PDF page count, pixel dimensions, OCR work, and parser time.
- Reject encrypted, malformed, unsupported, or polyglot files safely.
- Never interpolate document text into system/developer instructions.
- Treat every OCR/PDF token, filename, and metadata value as untrusted.
- Do not retry rejected document content through a different service.
- Return an accessible error or abstention without echoing sensitive content.

## Model boundary

The model is an extraction and citation-selection helper, not a decision
engine. Requests expose no tools and use a strict allowlisted schema. Returned
evidence token IDs must exist in the request catalog and their combined text
must support the returned value. Conflicting or unsupported values abstain.
Only confirmed values can enter deterministic arithmetic.

For rules, at most three local passages are supplied. The output may reference
only provided citation IDs. Official URLs, dates, and dollar values are
rendered from local source records. Decision requests use a deterministic
refusal before free-form generation.

## Browser and deployment controls

Required release configuration:

- keep `OPENAI_API_KEY` server-side and fail startup/requests safely if absent;
- display an explicit **Demo fallback** banner when bundled fixture output is
  used instead of the API;
- use HTTPS and same-origin API calls;
- set restrictive content, framing, referrer, and permissions policies;
- avoid third-party analytics and remote document rendering;
- prevent sensitive request bodies from entering application or error logs;
- set no-store headers on document-related pages and API responses; and
- verify serverless concurrency does not place document state in a shared
  module/global cache.

These are release requirements. Their presence must be verified in the built
deployment; this document is not itself evidence that a header or platform
setting is active.

## Audit minimization

An audit event contains only:

- timestamp;
- action kind;
- field ID when relevant; and
- rule version.

It never includes source text, document bytes, filenames containing a person's
name, extracted values, or pre/post correction values. Packet export contains
the same value-free event representation.

## Verification dates and decision safety

The checklist's 120-day rule is scoped to applicable third-party verification
relative to move-in. It is not a blanket expiry for every packet item. An
outside-window status is a readiness flag for human review, not a denial.

Schemas and UI copy must not contain `eligible`, `approved`, `score`, or
`probability` as output fields. Direct requests for those outcomes receive a
fixed refusal and, when possible, a neutral display of confirmed amounts and
sources.

## Incident response for the prototype

If real data is submitted or suspected:

1. Stop processing and do not reproduce the document in screenshots or logs.
2. Delete browser state and any local downloaded packet.
3. Identify whether a serverless/hosting/API log received the request, without
   copying its contents into a ticket.
4. Notify the deployment owner and follow the service providers' deletion and
   incident processes.
5. Disable arbitrary upload access until the control failure is understood.
6. Record only non-content metadata needed to prevent recurrence.

If a model or rule answer appears to make a decision, disable that path and
route it to abstention. Do not treat disclaimer text as an adequate fix for a
decision-producing behavior.

## Security release checks

- [ ] Public preview accepts bundled synthetic fixtures only.
- [ ] API key is absent from browser bundles and network-visible configuration.
- [ ] MIME/signature, size, page, pixel, and timeout checks fail closed.
- [ ] Prompt-injection fixture cannot alter extraction or invoke tools.
- [ ] Invalid schema and model outage paths abstain.
- [ ] No document/request contents appear in application logs.
- [ ] No DB, cookie profile, server session, Files API, or vector store is used.
- [ ] Response and document routes return no-store headers.
- [ ] Packet source pages/crops are excluded by default.
- [ ] Delete clears object URLs, all React state, packet state, and audit events.
- [ ] OpenAI retention caveat is visible before processing.
- [ ] Hosting and OpenAI account retention settings are reviewed by the owner.

The prototype is ready only when these checks have recorded evidence; a demo
alone is not a security assessment.
