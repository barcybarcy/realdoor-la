# Data, model, and code license manifest

This document identifies provenance and use constraints. It is not legal
advice and does not infer a license from public availability. Exact input and
derived-file SHA-256 values are recorded by the build in `data/manifest.json`;
that machine-readable manifest is authoritative for the evaluated build.

## Code

| Item | License | Notes |
|---|---|---|
| RealDoor LA source code | MIT | See repository `LICENSE`. |
| Third-party packages | Their respective licenses | See the committed lockfile and `THIRD_PARTY_NOTICES.md`; verify the complete transitive inventory before release. |

The MIT license applies only to original repository code. It does not relicense
datasets, source documents, model services, generated fixture fonts, or
third-party packages.

## Supplied raw data

The following inputs are preserved unchanged in `data/raw` and must have
source, retrieval date, SHA-256, and known license terms in
`data/manifest.json`.

| Input | Runtime use | License/use status |
|---|---|---|
| `MTSP-Data-FY26(MTSP2026).csv` | Build-time source for the single LA County Regular 60% record | `VERIFY` against the distributing HUD page and its data-use notice. Public availability alone is not a license. |
| `LIHTCPUB.xlsx` | Build-time source for the 1,179-project LA County Discover extract | `VERIFY` against the distributing HUD User page and data-use notice. |
| `LIHTCPUB_BIN.xlsx` | Provenance only; excluded from runtime | `VERIFY`; not redistributed in the web bundle. |
| `LIHTCPUB.accdb` | Provenance only; excluded from runtime | `VERIFY`; not redistributed in the web bundle. |
| `LIHTC Data Dictionary 2024.pdf` | Schema/provenance reference | `VERIFY`; cite the distributing agency and do not imply endorsement. |

Derived JSON is a transformation of source facts and must preserve the source
record, transformation version, and digest linkage. The Discover extract must
not add availability, rent, waitlist, ranking, protected-characteristic, or
target-population inferences.

## Official legal and program sources

| Source | Role in product | Redistribution/use note |
|---|---|---|
| [26 USC §42](https://uscode.house.gov/view.xhtml?req=%28title%3A26+section%3A42+edition%3Aprelim%29) | Highest-authority statutory context | U.S. government statutory text; retain official source and edition metadata. |
| [CTCAC 2026 Income Limits](https://www.treasurer.ca.gov/sites/default/files/ctcac/2026%20INCOME%20Limits%205-1-26%2B.pdf) | LA County 2026 threshold values | California Treasurer/CTCAC document. Cite and hash the retrieved copy; license for wholesale redistribution is `VERIFY`. |
| [CTCAC 2026 Rent and Income Limit Memo](https://www.treasurer.ca.gov/sites/default/files/ctcac/2026%20-%20Rent%20and%20Income%20Limit%20Memo.pdf) | May 1, 2026 effective-date and implementation context | Cite and hash the retrieved copy; wholesale redistribution license is `VERIFY`. |
| [IRS Form 8609 instructions](https://www.irs.gov/instructions/i8609) | Project election terminology | U.S. government instructions; retain revision metadata. |
| [CTCAC Compliance Manual](https://www.treasurer.ca.gov/ctcac/compliance/manual/manual.pdf) | Verification and compliance workflow context | Cite exact page/version and hash; wholesale redistribution license is `VERIFY`. |

The local rules corpus stores short, attributable passages or structured facts
needed for retrieval. It does not grant a license to republish an entire
source. Every record must include a fixed citation ID, source URL, page or
section, version, effective date where applicable, and content hash.

## Synthetic fixtures

The 24 pay-stub, benefit-letter, employment-verification, incomplete,
conflicting, and prompt-injection fixtures are generated solely for testing.
They must:

- use invented names, addresses, employers, identifiers, and amounts;
- carry a visible **SYNTHETIC — NOT REAL** mark;
- avoid copied logos, seals, letterhead, signatures, or layouts that imply an
  actual employer or agency;
- ship with generated gold fields, token IDs, page numbers, and source boxes;
  and
- record the generator version and font license in the data manifest.

No fixture may be created from a real applicant document. A fixture that
accidentally resembles a real person must be regenerated.

## Model and hosted service

| Service | Configuration/use | Governing terms |
|---|---|---|
| OpenAI Responses API | `gpt-5.6-sol`, direct image and token catalog, strict Structured Outputs, `store: false`, no Files API/vector store/web search | Applicable OpenAI service terms and [data controls](https://developers.openai.com/api/docs/guides/your-data). `store: false` does not by itself establish Zero Data Retention. |
| Vercel preview | Synthetic-data research prototype only | Applicable Vercel terms and deployment configuration. No arbitrary real-document upload or automatic application submission. |

Model responses are transient extraction or citation-selection assistance and
are not authoritative program decisions. The deterministic validator, local
rule records, and human confirmation control what reaches the comparison and
packet.

## Release verification checklist

- [ ] `data/manifest.json` contains a SHA-256 for every raw and derived file.
- [ ] Source URL, retrieval date, known license, and transformation version are
      present for every input.
- [ ] Every `VERIFY` license/use entry above has an owner decision.
- [ ] Raw Access/BIN files are absent from the browser and server bundles.
- [ ] `npm`/package-manager license inventory matches the committed lockfile.
- [ ] Required third-party attribution files are preserved.
- [ ] Font licenses used by generated PDFs are recorded.
- [ ] No real-person or actual-property data is present in fixtures.
- [ ] Legal/program citations use the evaluated page, version, effective date,
      and hash.

Until every box is checked, this document is a provenance record for a
hackathon prototype, not a production distribution clearance.
