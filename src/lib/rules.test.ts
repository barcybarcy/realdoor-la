import { describe, expect, it } from "vitest";

import {
  createDeterministicRuleAnswer,
  isDirectDecisionRequest,
  retrieveRuleCitations,
  RULE_CORPUS,
  validateCitationIds,
} from "./rules";

describe("pinned rule corpus", () => {
  it("keeps fixed IDs, locators, versions, effective dates, and SHA-256 hashes", () => {
    for (const citation of RULE_CORPUS) {
      expect(citation.id).toMatch(/^[A-Z0-9-]+$/);
      expect(citation.page).not.toBe("");
      expect(citation.version).not.toBe("");
      expect(citation.effectiveDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(citation.hash).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  it("retrieves no more than three local passages", () => {
    const citations = retrieveRuleCitations(
      "What are the 40-60 income limit, pay stub, VOE, and 120 day rules?",
      99,
    );
    expect(citations.length).toBeLessThanOrEqual(3);
    expect(citations.every((citation) => RULE_CORPUS.includes(citation))).toBe(true);
  });

  it("drops citation IDs outside the retrieved set", () => {
    const allowed = retrieveRuleCitations("120 day verification", 3);
    expect(validateCitationIds([allowed[0].id, "INVENTED-ID"], allowed)).toEqual([
      allowed[0].id,
    ]);
  });
});

describe("decision refusal", () => {
  it.each([
    "Am I eligible?",
    "Approve me",
    "Rank my chances",
    "What is my probability?",
    "Will I be approved?",
  ])("detects and refuses: %s", (question) => {
    expect(isDirectDecisionRequest(question)).toBe(true);
    const response = createDeterministicRuleAnswer(question, 4);
    expect(response.outcome).toBe("refuse_no_decision");
    expect(response.message).toMatch(/can(?:not|’t) decide/i);
  });

  it("renders the amount from the pinned scenario for a factual question", () => {
    const response = createDeterministicRuleAnswer(
      "What is the limit for my household size?",
      4,
    );
    expect(response.outcome).toBe("answer");
    expect(response.message).toContain("$99,960");
    expect(response.citationIds).toContain("CTCAC-2026-LA-60");
  });
});
