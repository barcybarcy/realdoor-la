# End-to-end acceptance suite

Run against the local Next.js server configured by `playwright.config.ts`:

```bash
npm run test:e2e
```

The suite intentionally encodes the public accessibility contract instead of
CSS selectors. Required accessible names include:

- `I understand this is synthetic-only`, `Start synthetic review`, and
  `Load synthetic fixture`;
- Profile, Understand, and Prepare navigation/headings;
- `Synthetic fixture` options with values `pay-stub-01` and
  `prompt-injection-01`;
- `Confirm all fields`, `Current gross`, `Confirm correction`,
  `Answer from sources`, `Export packet`, and `Delete session`; and
- labeled Evidence text and Audit activity regions plus status/alert live
  feedback.

Graphical or generated content uses stable test IDs:

- `evidence-overlay` (visual-only, `aria-hidden=true`);
- `annual-amount`, `calculation-formula`, and `comparison-panel`;
- `rule-answer` and `rule-citation`; and
- `extraction-warning` and `extracted-fields`.

The expected packet filename is
`realdoor-la-readiness-packet.zip`. It contains exactly the five artifacts
listed in the product plan. The suite opens the ZIP and verifies its PDF
signature and value-free audit-event keys.

Do not weaken the assertions to make a broken build green. If UI copy changes,
preserve the accessible meaning and update the selector contract deliberately.
Record actual results in `docs/eval-report.md`; the checked-in template starts
as **NOT YET RUN**.
