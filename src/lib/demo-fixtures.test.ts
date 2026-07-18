import { readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  loadSyntheticFixtureExtraction,
  verifyBundledSyntheticInput,
} from "./demo-fixtures";
import type { EvidenceToken } from "./types";

async function goldFixture(id: string) {
  const payload = JSON.parse(
    await readFile(path.join(process.cwd(), "public/fixtures/gold.json"), "utf8"),
  ) as { fixtures: Array<{ id: string; tokens: EvidenceToken[] }> };
  const fixture = payload.fixtures.find((candidate) => candidate.id === id);
  if (!fixture) throw new Error(`Missing test fixture: ${id}`);
  return fixture;
}

describe("bundled synthetic fixture boundary", () => {
  it("accepts the exact bundled image and gold token catalog", async () => {
    const fixture = await goldFixture("pay-stub-01");
    const imageBytes = await readFile(
      path.join(process.cwd(), "public/fixtures/pay-stub-01.png"),
    );
    await expect(
      verifyBundledSyntheticInput({
        fixtureId: fixture.id,
        mimeType: "image/png",
        imageBytes,
        tokens: fixture.tokens,
      }),
    ).resolves.toBe(true);
  });

  it("blocks altered image bytes and unrelated token content", async () => {
    const fixture = await goldFixture("pay-stub-01");
    const imageBytes = Buffer.from(
      await readFile(path.join(process.cwd(), "public/fixtures/pay-stub-01.png")),
    );
    imageBytes[imageBytes.length - 1] ^= 1;
    await expect(
      verifyBundledSyntheticInput({
        fixtureId: fixture.id,
        mimeType: "image/png",
        imageBytes,
        tokens: fixture.tokens,
      }),
    ).resolves.toBe(false);

    const originalImage = await readFile(
      path.join(process.cwd(), "public/fixtures/pay-stub-01.png"),
    );
    await expect(
      verifyBundledSyntheticInput({
        fixtureId: fixture.id,
        mimeType: "image/png",
        imageBytes: originalImage,
        tokens: [{ ...fixture.tokens[0], text: "UNRELATED PRIVATE CONTENT" }],
      }),
    ).resolves.toBe(false);
  });

  it("maps gold aliases and abstains on the conflicting gross field", async () => {
    const ordinary = await goldFixture("pay-stub-01");
    const ordinaryResult = await loadSyntheticFixtureExtraction({
      fixtureId: ordinary.id,
      documentId: ordinary.id,
      expectedDocumentKind: "pay_stub",
      tokens: ordinary.tokens,
    });
    expect(ordinaryResult?.mode).toBe("demo fallback");
    expect(ordinaryResult?.fields.map((field) => field.fieldName)).toContain(
      "current_gross",
    );
    expect(ordinaryResult?.fields.map((field) => field.fieldName)).toContain(
      "payment_date",
    );

    const conflict = await goldFixture("conflict-document-01");
    const conflictResult = await loadSyntheticFixtureExtraction({
      fixtureId: conflict.id,
      documentId: conflict.id,
      expectedDocumentKind: "pay_stub",
      tokens: conflict.tokens,
    });
    expect(
      conflictResult?.fields.find((field) => field.fieldName === "current_gross")
        ?.status,
    ).toBe("abstained");
  });
});

