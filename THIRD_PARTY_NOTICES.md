# Third-party notices

RealDoor LA includes or invokes open-source packages and public reference
materials. The project code is licensed under the repository's `LICENSE`.
Third-party components remain subject to their own licenses and notices.

## Release procedure

This file is a human-readable notice, not a substitute for the package
manager lockfile. Before a public release:

1. Generate the dependency inventory from the committed lockfile.
2. Confirm every production and development dependency's resolved version and
   license.
3. Preserve any attribution or notice files required by those licenses.
4. Compare the inventory with
   `docs/data-model-code-license-manifest.md` and resolve every `VERIFY` item.

Do not describe a dataset or document as open licensed merely because it is
publicly downloadable.

## Expected direct software dependencies

The implementation may use the packages below. Exact versions and transitive
dependencies are authoritative only in the lockfile generated for the build.

| Component | Typical purpose | License to verify from resolved package |
|---|---|---|
| Next.js | Web application framework | MIT |
| React / React DOM | User interface | MIT |
| TypeScript | Type checking and compilation | Apache-2.0 |
| OpenAI JavaScript SDK | Stateless Responses API calls | Apache-2.0 |
| Zod | Runtime schema validation | MIT |
| decimal.js | Deterministic decimal arithmetic | MIT |
| PDF.js | Browser PDF text and coordinate extraction | Apache-2.0 |
| Tesseract.js | OCR fallback for scanned images | Apache-2.0 |
| pdf-lib | Browser packet PDF generation | MIT |
| fflate | ZIP archive generation | MIT |
| Lucide React | Interface icons | ISC |
| Playwright | End-to-end testing | Apache-2.0 |
| axe-core / axe Playwright integration | Accessibility testing | MPL-2.0 |
| Vitest | Unit-test runner | MIT |
| Testing Library | Component and interaction testing | MIT |
| ESLint / Next.js ESLint configuration | Static analysis | MIT; verify each resolved package |
| jsdom | Browser-like unit-test environment | MIT |
| React and Node type declarations | TypeScript declarations | MIT |

The entries above are planning-level notices. Remove packages not present in
the final lockfile and add any package that is present. No third-party author
endorses RealDoor LA.

## Public reference materials

RealDoor LA cites public legal and program materials rather than asserting
ownership over them. Source URLs, retrieval metadata, hashes, and license-use
notes are listed in `docs/data-model-code-license-manifest.md` and the
generated data manifest. Extracted facts and short citations must retain their
source attribution.

## Service terms

Use of the OpenAI API is governed by the applicable OpenAI terms and data
controls, not by this repository's MIT license. `store: false` is configured
for application-state handling where the Responses API is used; it is not a
claim that an API account has Zero Data Retention.
