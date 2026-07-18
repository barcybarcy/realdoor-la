import { NextResponse } from "next/server";

import { getThresholdScenario, type HouseholdSize } from "../../../../lib/income";
import { answerWithOpenAI } from "../../../../lib/openai-rules";
import {
  createDeterministicRuleAnswer,
  isDirectDecisionRequest,
  retrieveRuleCitations,
} from "../../../../lib/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
};

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export async function POST(request: Request) {
  let payload: Record<string, unknown>;
  try {
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > 8_192) throw new RangeError("request too large");
    const body = await request.text();
    if (body.length > 8_192) throw new RangeError("request too large");
    const parsed = object(JSON.parse(body));
    if (!parsed) throw new TypeError("invalid request");
    payload = parsed;
  } catch {
    return NextResponse.json(
      {
        outcome: "abstain",
        message: "The question request was invalid.",
        citationIds: [],
        citations: [],
        mode: "deterministic fallback",
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  const question = payload.question;
  const scenarioId = payload.scenarioId;
  const householdSize = payload.confirmedHouseholdSize;
  if (
    typeof question !== "string" ||
    question.trim().length === 0 ||
    question.length > 500 ||
    scenarioId !== "juniper-court-2026-40-60" ||
    !Number.isInteger(householdSize) ||
    Number(householdSize) < 1 ||
    Number(householdSize) > 8
  ) {
    return NextResponse.json(
      {
        outcome: "abstain",
        message:
          "A valid Juniper Court scenario and confirmed household size from 1 through 8 are required.",
        citationIds: [],
        citations: [],
        mode: "deterministic fallback",
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  const size = Number(householdSize) as HouseholdSize;
  const scenario = getThresholdScenario(size);
  if (isDirectDecisionRequest(question)) {
    const result = createDeterministicRuleAnswer(question, size);
    return NextResponse.json(
      { ...result, scenario },
      { headers: NO_STORE_HEADERS },
    );
  }
  const apiKey = process.env.OPENAI_API_KEY;
  const result = apiKey
    ? await answerWithOpenAI({
        apiKey,
        question,
        citations: retrieveRuleCitations(question, 3),
      })
    : createDeterministicRuleAnswer(question, size);
  return NextResponse.json(
    { ...result, scenario },
    {
      status: result.outcome === "abstain" ? 422 : 200,
      headers: NO_STORE_HEADERS,
    },
  );
}

