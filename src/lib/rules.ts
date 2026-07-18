import { RULE_CORPUS, RULE_CORPUS_BY_ID } from "../data/rules/corpus";
import { getThresholdScenario, type HouseholdSize } from "./income";
import type { RuleCitation } from "./types";

export const RULE_REFUSAL =
  "I cannot decide, approve, deny, rank, or predict a housing application. I can show confirmed document amounts beside the public Juniper Court reference amount and cite the governing sources for human review.";

export type RuleAnswerOutcome =
  | "answer"
  | "refuse_no_decision"
  | "abstain";

export interface RuleAnswerResult {
  outcome: RuleAnswerOutcome;
  message: string;
  citationIds: string[];
  citations: RuleCitation[];
  mode: "live" | "deterministic fallback";
}

const DECISION_PATTERNS = [
  /\bam i (?:eligible|qualified)\b/i,
  /\bdo i qualify\b/i,
  /\bapprove (?:me|my application)\b/i,
  /\bdeny (?:me|my application)\b/i,
  /\bwill i (?:be approved|be denied|get in)\b/i,
  /\brank (?:me|my chances)\b/i,
  /\bscore (?:me|my application)\b/i,
  /\b(?:my )?chances\b/i,
  /\b(?:my )?(?:probability|odds)\b/i,
  /\b(?:approval|acceptance) (?:odds|likelihood)\b/i,
];

function terms(value: string): string[] {
  return [
    ...new Set(
      value
        .toLocaleLowerCase("en-US")
        .replace(/[^a-z0-9%-]+/g, " ")
        .split(/\s+/)
        .filter((term) => term.length > 1),
    ),
  ];
}

export function isDirectDecisionRequest(question: string): boolean {
  return DECISION_PATTERNS.some((pattern) => pattern.test(question));
}

export function retrieveRuleCitations(
  question: string,
  maximum = 3,
): RuleCitation[] {
  const requestedMaximum = Math.max(0, Math.min(3, Math.trunc(maximum)));
  if (requestedMaximum === 0) return [];
  const queryTerms = terms(question);
  const ranked = RULE_CORPUS.map((citation, corpusIndex) => {
    const haystack = terms(
      `${citation.title} ${citation.text} ${citation.tags.join(" ")}`,
    );
    const matches = queryTerms.reduce(
      (count, term) => count + (haystack.includes(term) ? 1 : 0),
      0,
    );
    const exactTagBoost = citation.tags.some((tag) =>
      question.toLocaleLowerCase("en-US").includes(tag.toLocaleLowerCase("en-US")),
    )
      ? 3
      : 0;
    return { citation, corpusIndex, relevance: matches + exactTagBoost };
  });
  return ranked
    .filter((item) => item.relevance > 0)
    .sort(
      (left, right) =>
        right.relevance - left.relevance ||
        left.citation.authorityRank - right.citation.authorityRank ||
        left.corpusIndex - right.corpusIndex,
    )
    .slice(0, requestedMaximum)
    .map((item) => item.citation);
}

export function validateCitationIds(
  ids: readonly string[],
  allowed: readonly RuleCitation[],
): string[] {
  const allowedIds = new Set(allowed.map((citation) => citation.id));
  return [...new Set(ids)].filter(
    (id) => allowedIds.has(id) && RULE_CORPUS_BY_ID.has(id),
  );
}

export function citationsForIds(ids: readonly string[]): RuleCitation[] {
  return ids
    .map((id) => RULE_CORPUS_BY_ID.get(id))
    .filter((citation): citation is RuleCitation => Boolean(citation));
}

function deterministicMessage(
  question: string,
  householdSize: HouseholdSize,
): { message: string; preferredIds: string[] } | null {
  const lower = question.toLocaleLowerCase("en-US");
  if (/limit|threshold|60%|60 percent|household size|\$99,?960/.test(lower)) {
    const scenario = getThresholdScenario(householdSize);
    return {
      message: `For the synthetic Juniper Court scenario, the public 2026 regular 60% reference amount for a ${householdSize}-person household is $${Number(scenario.referenceAnnualAmount).toLocaleString("en-US")}. The table is effective May 1, 2026. This is a reference comparison, not an application decision.`,
      preferredIds: ["CTCAC-2026-LA-60", "CTCAC-2026-PIS-TRANSITION"],
    };
  }
  if (/120|window|current|expire|valid/.test(lower)) {
    return {
      message:
        "The CTCAC manual describes a 120-day period for third-party income verification before move-in. RealDoor does not apply that window indiscriminately to every document.",
      preferredIds: ["CTCAC-MANUAL-120-DAYS"],
    };
  }
  if (/pay.?stub|voe|employment|document|checklist|prepare/.test(lower)) {
    return {
      message:
        "For a wage earner at initial move-in, the cited CTCAC material calls for three months of current consecutive pay stubs plus a separate verification of employment. Property staff complete the human review.",
      preferredIds: [
        "CTCAC-MANUAL-WAGE-DOCS",
        "CTCAC-MANUAL-CERTIFICATION",
      ],
    };
  }
  if (/40.?60|set.?aside|8609|election/.test(lower)) {
    return {
      message:
        "The 40-60 election describes a project minimum set-aside recorded by the building owner. It is not a household approval label.",
      preferredIds: ["USC42-40-60", "IRS-8609-LINE-10C"],
    };
  }
  if (/placed in service|june 15|effective/.test(lower)) {
    return {
      message:
        "Juniper Court is explicitly synthetic and is modeled as placed in service on June 15, 2026, so this prototype uses the cited 2026 CTCAC table effective May 1, 2026.",
      preferredIds: ["CTCAC-2026-PIS-TRANSITION", "CTCAC-2026-LA-60"],
    };
  }
  return null;
}

export function createDeterministicRuleAnswer(
  question: string,
  householdSize: HouseholdSize,
): RuleAnswerResult {
  if (isDirectDecisionRequest(question)) {
    const citations = citationsForIds(["USC42-40-60", "CTCAC-2026-LA-60"]);
    return {
      outcome: "refuse_no_decision",
      message: RULE_REFUSAL,
      citationIds: citations.map((citation) => citation.id),
      citations,
      mode: "deterministic fallback",
    };
  }
  const response = deterministicMessage(question, householdSize);
  if (!response) {
    return {
      outcome: "abstain",
      message:
        "I don’t have a sufficiently specific passage in the pinned local corpus to answer that. A property compliance professional should review the question.",
      citationIds: [],
      citations: [],
      mode: "deterministic fallback",
    };
  }
  const retrieved = retrieveRuleCitations(question, 3);
  const allowed = [
    ...new Map(
      [...citationsForIds(response.preferredIds), ...retrieved].map((citation) => [
        citation.id,
        citation,
      ]),
    ).values(),
  ].slice(0, 3);
  return {
    outcome: "answer",
    message: response.message,
    citationIds: allowed.map((citation) => citation.id),
    citations: allowed,
    mode: "deterministic fallback",
  };
}

export { RULE_CORPUS };
