import type { RuleCitation } from "../../lib/types";

/**
 * Curated, version-pinned excerpts for the single Juniper Court demo scenario.
 * Text is intentionally concise and is not a substitute for the linked sources.
 */
export const RULE_CORPUS: readonly RuleCitation[] = Object.freeze([
  {
    id: "USC42-40-60",
    title: "26 USC §42(g)(1)(B) — 40-60 minimum set-aside",
    authority: "26 USC §42",
    authorityRank: 1,
    sourceUrl:
      "https://uscode.house.gov/view.xhtml?req=%28title%3A26+section%3A42+edition%3Aprelim%29",
    locator: "§42(g)(1)(B)",
    page: "HTML statutory locator",
    version: "2026-07-18 snapshot",
    effectiveDate: "2026-07-18",
    hash: "712970262e1d6334c875802da08afd94b003aee5654ce167e338fc610ef6c220",
    text: "The 40-60 election is a project minimum set-aside: at least 40 percent of units are rent-restricted and occupied by households whose income does not exceed 60 percent of area median gross income. This project rule is not an applicant approval decision.",
    tags: ["40-60", "set-aside", "project election", "minimum set-aside"],
  },
  {
    id: "CTCAC-2026-LA-60",
    title: "CTCAC 2026 regular income limits — Los Angeles County",
    authority: "CTCAC",
    authorityRank: 2,
    sourceUrl:
      "https://www.treasurer.ca.gov/sites/default/files/ctcac/2026%20INCOME%20Limits%205-1-26%2B.pdf",
    locator: "Los Angeles County, regular 60% column",
    page: "1",
    version: "2026 limits published 2026-05-01",
    effectiveDate: "2026-05-01",
    hash: "8ea11b1e4f2b12070409036c24ff25c8efec43f5a0f93e8e145f1fce42aa80fc",
    text: "For Los Angeles County, the 2026 regular 60 percent income limits for household sizes one through eight are $69,960, $79,980, $89,940, $99,960, $107,940, $115,920, $123,900, and $132,000. The limits are effective May 1, 2026.",
    tags: [
      "income limit",
      "threshold",
      "household size",
      "Los Angeles",
      "60 percent",
      "effective date",
    ],
  },
  {
    id: "CTCAC-2026-PIS-TRANSITION",
    title: "CTCAC 2026 rent and income limit implementation memo",
    authority: "CTCAC",
    authorityRank: 2,
    sourceUrl:
      "https://www.treasurer.ca.gov/sites/default/files/ctcac/2026%20-%20Rent%20and%20Income%20Limit%20Memo.pdf",
    locator: "2026 placed-in-service transition",
    page: "1",
    version: "2026 implementation memo",
    effectiveDate: "2026-05-01",
    hash: "421f7f5b5a778f8e9c37ddba10e3382ca31f2539a46cae87baf7a4aa4df55515",
    text: "The CTCAC implementation memo states that projects placed in service on or after June 15, 2026 must use the 2026 income and rent limits.",
    tags: ["placed in service", "June 15", "2026 limits", "transition"],
  },
  {
    id: "IRS-8609-LINE-10C",
    title: "IRS Form 8609 instructions — line 10c",
    authority: "IRS Form 8609",
    authorityRank: 3,
    sourceUrl: "https://www.irs.gov/instructions/i8609",
    locator: "Line 10c, minimum set-aside election",
    page: "HTML instruction locator",
    version: "Instructions for Form 8609 (Rev. December 2025)",
    effectiveDate: "2025-12-01",
    hash: "cf0e4feaa7e02f9e3b01c73ed93e08cd8974227c6b1c8f41c04859465a013f44",
    text: "Form 8609 line 10c records the minimum set-aside election, including the 40-60 test. The building owner makes this election; it is not a household-level determination.",
    tags: ["8609", "line 10c", "election", "40-60"],
  },
  {
    id: "CTCAC-MANUAL-WAGE-DOCS",
    title: "CTCAC Compliance Manual — wage documentation",
    authority: "CTCAC",
    authorityRank: 4,
    sourceUrl:
      "https://www.treasurer.ca.gov/ctcac/compliance/manual/manual.pdf",
    locator: "Part 4.4(B)(1)(e); Part 5.5(F)",
    page: "58 and 84–85 (PDF 70 and 96–97)",
    version: "April 2023 online manual",
    effectiveDate: "2023-04-01",
    hash: "2a9e2d6e1ac2e1d911f8d5c2970c57c6cf586e163ffdcb6e5facbd9b0eeb3672",
    text: "For wage earners at initial move-in, CTCAC calls for three months of current consecutive pay stubs and a separate verification of employment.",
    tags: ["pay stubs", "three months", "consecutive", "VOE", "employment"],
  },
  {
    id: "CTCAC-MANUAL-120-DAYS",
    title: "CTCAC Compliance Manual — effective term of verification",
    authority: "CTCAC",
    authorityRank: 4,
    sourceUrl:
      "https://www.treasurer.ca.gov/ctcac/compliance/manual/manual.pdf",
    locator: "Part 4.4(A)",
    page: "58 (PDF 70)",
    version: "April 2023 online manual",
    effectiveDate: "2023-04-01",
    hash: "56b52e8b12129d1f7b3a862970fb249c02c3647ea8fc64f78af385effb33fa34",
    text: "Third-party income verifications are valid for 120 days before move-in. If move-in has not occurred after 120 days, a new written verification is needed; the window is specific to third-party verification.",
    tags: ["120 days", "third-party", "verification", "move-in", "window"],
  },
  {
    id: "CTCAC-MANUAL-CERTIFICATION",
    title: "CTCAC Compliance Manual — tenant file review",
    authority: "CTCAC",
    authorityRank: 4,
    sourceUrl:
      "https://www.treasurer.ca.gov/ctcac/compliance/manual/manual.pdf",
    locator: "Part 7.2(G)",
    page: "109 (PDF 121)",
    version: "April 2023 online manual",
    effectiveDate: "2023-04-01",
    hash: "426298bc0395d9ffcf76febfe5165c2a1ccc647cddb06ba9f043bdb450322864",
    text: "The tenant file review covers the application, Tenant Income Certification Questionnaire, income and asset documentation, pay stubs, verification of employment, and conditional forms when applicable.",
    tags: ["application", "TICQ", "assets", "tenant file", "conditional"],
  },
]);

export const RULE_CORPUS_BY_ID: ReadonlyMap<string, RuleCitation> = new Map(
  RULE_CORPUS.map((citation) => [citation.id, citation]),
);

