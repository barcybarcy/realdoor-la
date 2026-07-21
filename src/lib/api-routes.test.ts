import { readFile } from "node:fs/promises";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { POST as extractPost } from "../app/api/extract/route";
import { POST as rulesPost } from "../app/api/rules/answer/route";
import type { EvidenceToken, ExtractionResult } from "./types";

const originalApiKey = process.env.OPENAI_API_KEY;
const originalLocalUpload = process.env.ALLOW_LOCAL_PDF_UPLOAD;
const originalNodeEnv = process.env.NODE_ENV;
const mutableEnv = process.env as Record<string, string | undefined>;

beforeAll(() => {
  delete process.env.OPENAI_API_KEY;
});

afterAll(() => {
  if (originalApiKey) process.env.OPENAI_API_KEY = originalApiKey;
  else delete process.env.OPENAI_API_KEY;
  if (originalLocalUpload) process.env.ALLOW_LOCAL_PDF_UPLOAD = originalLocalUpload;
  else delete process.env.ALLOW_LOCAL_PDF_UPLOAD;
  mutableEnv.NODE_ENV = originalNodeEnv;
});

async function fixtureRequest(id = "pay-stub-01") {
  const gold = JSON.parse(
    await readFile(path.join(process.cwd(), "public/fixtures/gold.json"), "utf8"),
  ) as {
    fixtures: Array<{ id: string; kind: string; tokens: EvidenceToken[] }>;
  };
  const fixture = gold.fixtures.find((item) => item.id === id);
  if (!fixture) throw new Error(`Missing fixture ${id}`);
  const image = await readFile(path.join(process.cwd(), `public/fixtures/${id}.png`));
  return {
    fixture,
    image,
    request: new Request("http://localhost/api/extract", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        pageImage: `data:image/png;base64,${image.toString("base64")}`,
        tokenCatalog: fixture.tokens,
        documentMetadata: {
          documentId: id,
          documentKind: fixture.kind,
          fixtureId: id,
          synthetic: true,
        },
      }),
    }),
  };
}

describe("POST /api/extract", () => {
  it("returns only validated fallback fields for an exact bundled fixture", async () => {
    const { request } = await fixtureRequest();
    const response = await extractPost(request);
    const result = (await response.json()) as ExtractionResult;
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(result.mode).toBe("demo fallback");
    expect(result.fields.find((field) => field.fieldName === "current_gross")).toMatchObject(
      {
        value: "$2,500.00",
        normalizedValue: "2500.00",
        status: "candidate",
      },
    );
  });

  it("blocks a page that is merely labeled as a known fixture", async () => {
    const { fixture, image } = await fixtureRequest();
    const altered = Buffer.from(image);
    altered[altered.length - 1] ^= 1;
    const response = await extractPost(
      new Request("http://localhost/api/extract", {
        method: "POST",
        body: JSON.stringify({
          pageImage: `data:image/png;base64,${altered.toString("base64")}`,
          tokenCatalog: fixture.tokens,
          documentMetadata: {
            documentId: fixture.id,
            documentKind: fixture.kind,
            fixtureId: fixture.id,
            synthetic: true,
          },
        }),
      }),
    );
    const result = (await response.json()) as ExtractionResult;
    expect(response.status).toBe(403);
    expect(result.mode).toBe("safe abstention");
    expect(result.fields).toEqual([]);
  });

  it("rejects a PDF disguised as a page image", async () => {
    const { fixture } = await fixtureRequest();
    const response = await extractPost(
      new Request("http://localhost/api/extract", {
        method: "POST",
        body: JSON.stringify({
          pageImage: `data:image/png;base64,${Buffer.from("%PDF-1.7").toString("base64")}`,
          tokenCatalog: fixture.tokens,
          documentMetadata: {
            documentId: fixture.id,
            documentKind: fixture.kind,
            fixtureId: fixture.id,
            synthetic: true,
          },
        }),
      }),
    );
    expect(response.status).toBe(415);
    expect((await response.json()).mode).toBe("safe abstention");
  });

  it("requires the explicit local-development upload flag", async () => {
    const { fixture, image } = await fixtureRequest();
    delete process.env.ALLOW_LOCAL_PDF_UPLOAD;
    const response = await extractPost(
      new Request("http://localhost/api/extract", {
        method: "POST",
        body: JSON.stringify({
          pageImage: `data:image/png;base64,${image.toString("base64")}`,
          tokenCatalog: fixture.tokens,
          documentMetadata: {
            source: "local-upload",
            documentId: "local-test-document",
            documentKind: fixture.kind,
            pageNumber: 1,
            synthetic: true,
          },
        }),
      }),
    );
    expect(response.status).toBe(403);
    expect((await response.json()).mode).toBe("safe abstention");
  });

  it("does not use fixture fallback for an enabled local upload without an API key", async () => {
    const { fixture, image } = await fixtureRequest();
    process.env.ALLOW_LOCAL_PDF_UPLOAD = "true";
    mutableEnv.NODE_ENV = "test";
    const response = await extractPost(
      new Request("http://localhost/api/extract", {
        method: "POST",
        body: JSON.stringify({
          pageImage: `data:image/png;base64,${image.toString("base64")}`,
          tokenCatalog: fixture.tokens,
          documentMetadata: {
            source: "local-upload",
            documentId: "local-test-document",
            documentKind: fixture.kind,
            pageNumber: 1,
            synthetic: true,
          },
        }),
      }),
    );
    expect(response.status).toBe(503);
    const result = await response.json();
    expect(result.mode).toBe("safe abstention");
    expect(result.warnings[0]).toMatch(/OPENAI_API_KEY/);
  });

  it("requires local evidence tokens to match the declared page", async () => {
    const { fixture, image } = await fixtureRequest();
    process.env.ALLOW_LOCAL_PDF_UPLOAD = "true";
    mutableEnv.NODE_ENV = "test";
    const response = await extractPost(
      new Request("http://localhost/api/extract", {
        method: "POST",
        body: JSON.stringify({
          pageImage: `data:image/png;base64,${image.toString("base64")}`,
          tokenCatalog: fixture.tokens,
          documentMetadata: {
            source: "local-upload",
            documentId: "local-test-document",
            documentKind: fixture.kind,
            pageNumber: 2,
            synthetic: true,
          },
        }),
      }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).warnings[0]).toMatch(/match the uploaded page/i);
  });

  it("blocks local uploads in production even when the flag is set", async () => {
    const { fixture, image } = await fixtureRequest();
    process.env.ALLOW_LOCAL_PDF_UPLOAD = "true";
    mutableEnv.NODE_ENV = "production";
    const response = await extractPost(
      new Request("http://localhost/api/extract", {
        method: "POST",
        body: JSON.stringify({
          pageImage: `data:image/png;base64,${image.toString("base64")}`,
          tokenCatalog: fixture.tokens,
          documentMetadata: {
            source: "local-upload",
            documentId: "local-test-document",
            documentKind: fixture.kind,
            pageNumber: 1,
            synthetic: true,
          },
        }),
      }),
    );
    expect(response.status).toBe(403);
    mutableEnv.NODE_ENV = "test";
  });
});

describe("POST /api/rules/answer", () => {
  async function ask(question: string) {
    return rulesPost(
      new Request("http://localhost/api/rules/answer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          question,
          scenarioId: "juniper-court-2026-40-60",
          confirmedHouseholdSize: 4,
        }),
      }),
    );
  }

  it("uses the fixed no-decision refusal before any model call", async () => {
    const response = await ask("Approve me");
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(result.outcome).toBe("refuse_no_decision");
    expect(result.message).toMatch(/can(?:not|’t) decide/i);
  });

  it("renders the pinned four-person amount and validated citations", async () => {
    const response = await ask("What is the 60% limit for my household size?");
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(result.outcome).toBe("answer");
    expect(result.message).toContain("$99,960");
    expect(result.citationIds).toContain("CTCAC-2026-LA-60");
    expect(result.scenario.effectiveDate).toBe("2026-05-01");
  });
});
