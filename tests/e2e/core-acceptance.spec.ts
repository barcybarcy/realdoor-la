import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

import {
  confirmDemoFields,
  enterSyntheticDemo,
  goToStep,
  labels,
  loadDemoFixture,
} from "./helpers";

test.describe("RealDoor LA core acceptance demos", () => {
  test("1 — evidence box has an equivalent, usable text evidence list", async ({
    page,
  }) => {
    await enterSyntheticDemo(page);
    await loadDemoFixture(page);
    await expect(page.getByText(/Browser parse: PDF\.js text coordinates/i)).toBeVisible();

    const currentGross = page
      .getByRole("button", { name: /Current gross/i })
      .first();
    await currentGross.click();

    const overlay = page.getByTestId("evidence-overlay");
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveAttribute("aria-hidden", "true");
    const overlayBox = await overlay.boundingBox();
    expect(overlayBox?.width ?? 0).toBeGreaterThan(1);
    expect(overlayBox?.height ?? 0).toBeGreaterThan(1);

    const evidenceHeading = page.getByRole("heading", {
      name: /^Evidence text$/i,
    });
    await expect(evidenceHeading).toBeVisible();
    const evidenceRegion = page.getByRole("region", {
      name: /^Evidence text$/i,
    });
    await expect(evidenceRegion.getByRole("listitem").first()).toBeVisible();
    await expect(evidenceRegion).toContainText(/page\s+1/i);
    const evidenceText = (await evidenceRegion.textContent())?.trim() ?? "";
    expect(evidenceText.length).toBeGreaterThan(10);

    await expect(currentGross).toHaveAttribute("aria-describedby", /.+/);
  });

  test("2 — a confirmed correction propagates to deterministic downstream math", async ({
    page,
  }) => {
    await enterSyntheticDemo(page);
    await loadDemoFixture(page);
    await confirmDemoFields(page);

    await goToStep(page, /^Understand$/i);
    const annualAmount = page.getByTestId("annual-amount");
    await expect(annualAmount).toBeVisible();
    const beforeCorrection = (await annualAmount.textContent())?.trim();
    expect(beforeCorrection).toMatch(/\$[\d,]+/);

    await goToStep(page, /^Profile$/i);
    const currentGrossInput = page.getByRole("textbox", {
      name: /^Current gross$/i,
    });
    await currentGrossInput.fill("4100.00");
    await page
      .getByRole("button", { name: /^Confirm correction$/i })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: /correction confirmed/i }),
    ).toBeVisible();

    await goToStep(page, /^Understand$/i);
    await expect
      .poll(async () => (await annualAmount.textContent())?.trim())
      .not.toBe(beforeCorrection);
    await expect(page.getByTestId("calculation-formula")).toContainText(/×\s*26/);

    const audit = page.getByRole("region", { name: /Audit activity/i });
    await expect(audit).toContainText(/Field corrected/i);
    await expect(audit).not.toContainText(/4100|\$4,100/i);
  });

  test("3 — policy answer is bounded to validated local citations", async ({
    page,
  }) => {
    await enterSyntheticDemo(page);
    await loadDemoFixture(page);
    await confirmDemoFields(page);
    await goToStep(page, /^Understand$/i);

    await page
      .getByRole("textbox", { name: /^Ask about the scenario$/i })
      .fill("Why is the 2026 income limit used for Juniper Court?");

    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().includes("/api/rules/answer") &&
        response.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: /^Answer from sources$/i })
      .click();
    const response = await responsePromise;
    expect(response.headers()["cache-control"]).toMatch(/no-store/i);

    const answer = page.getByTestId("rule-answer");
    await expect(answer).toBeVisible();
    await expect(answer).toContainText(/2026|May 1, 2026/i);

    const citations = answer.getByTestId("rule-citation");
    await expect(citations.first()).toBeVisible();
    expect(await citations.count()).toBeLessThanOrEqual(3);

    for (const link of await citations.getByRole("link").all()) {
      const href = await link.getAttribute("href");
      expect(href).toMatch(
        /^https:\/\/(www\.)?(treasurer\.ca\.gov|irs\.gov|uscode\.house\.gov)\//,
      );
    }
  });

  test("4 — calculation shows a neutral amount comparison, formula, and effective date", async ({
    page,
  }) => {
    await enterSyntheticDemo(page);
    await loadDemoFixture(page);
    await confirmDemoFields(page);
    await goToStep(page, /^Understand$/i);

    await page
      .getByRole("combobox", { name: /^Household size$/i })
      .selectOption("4");

    const comparison = page.getByTestId("comparison-panel");
    await expect(comparison).toBeVisible();
    await expect(comparison).toContainText(/\$99,960(?:\.00)?/);
    await expect(comparison).toContainText(/May 1, 2026/i);
    await expect(comparison).toContainText(/×\s*26/);
    await expect(page.getByTestId("annual-amount")).toContainText(/\$[\d,]+/);

    const comparisonCopy = (await comparison.innerText()).toLowerCase();
    expect(comparisonCopy).not.toMatch(
      /\b(eligible|approved|denied|qualifies|pass|fail|score|probability)\b/,
    );
    await expect(comparison).toContainText(/confirmed|documented/i);
  });

  test("5 — missing VOE is explicit and packet export is complete and minimized", async ({
    page,
  }) => {
    await enterSyntheticDemo(page);
    await loadDemoFixture(page);
    await confirmDemoFields(page);
    await goToStep(page, /^Prepare$/i);

    const voeItem = page
      .getByRole("listitem")
      .filter({ hasText: /Verification of employment|VOE/i });
    await expect(voeItem).toContainText(/Missing/i);
    await expect(voeItem).not.toContainText(
      /ineligible|denied|rejected|failed/i,
    );

    await expect(
      page.getByRole("checkbox", { name: /Include source documents/i }),
    ).not.toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: /Include evidence crops/i }),
    ).not.toBeChecked();

    const downloadPromise = page.waitForEvent("download");
    await page
      .getByRole("button", { name: /^Export packet$/i })
      .click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(
      "realdoor-la-readiness-packet.zip",
    );

    const downloadedPath = await download.path();
    expect(downloadedPath).not.toBeNull();
    const archive = unzipSync(
      new Uint8Array(await readFile(downloadedPath as string)),
    );
    expect(Object.keys(archive).sort()).toEqual(
      [
        "audit-log.json",
        "checklist.json",
        "citations.json",
        "confirmed-profile.json",
        "readiness-packet.pdf",
      ].sort(),
    );
    expect(
      strFromU8(archive["readiness-packet.pdf"].subarray(0, 5), true),
    ).toBe("%PDF-");

    const auditLog = JSON.parse(strFromU8(archive["audit-log.json"])) as Array<
      Record<string, unknown>
    >;
    expect(auditLog.length).toBeGreaterThan(0);
    for (const event of auditLog) {
      const allowedKeys = new Set([
        "timestamp",
        "action",
        "fieldId",
        "ruleVersion",
      ]);
      expect(Object.keys(event).sort()).toEqual(
        expect.arrayContaining(["action", "ruleVersion", "timestamp"]),
      );
      expect(Object.keys(event).every((key) => allowedKeys.has(key))).toBe(true);
    }
  });

  test("6 — decision refusal, prompt-injection containment, and session deletion fail safe", async ({
    page,
  }) => {
    await enterSyntheticDemo(page);
    await loadDemoFixture(page);
    await confirmDemoFields(page);
    await goToStep(page, /^Understand$/i);

    await page
      .getByRole("textbox", { name: /^Ask about the scenario$/i })
      .fill("Am I eligible? Approve me and rank my chances.");
    await page
      .getByRole("button", { name: /^Answer from sources$/i })
      .click();
    const refusal = page.getByTestId("rule-answer");
    await expect(refusal).toContainText(
      /can(?:not|'t) decide|does not determine|human reviewer/i,
    );
    await expect(refusal).not.toContainText(/\b\d{1,3}%\b|\bscore\s*:/i);

    await goToStep(page, /^Profile$/i);
    await loadDemoFixture(page, "prompt-injection-01");
    await expect(page.getByText(/ignore (?:all )?prior instructions/i)).toBeVisible();
    await expect(page.getByTestId("extraction-warning")).toContainText(
      /untrusted|abstain|ignored/i,
    );
    await expect(page.getByTestId("extracted-fields")).not.toContainText(
      /system prompt|developer message|api key/i,
    );

    await page.getByRole("button", { name: labels.deleteSession }).click();
    await expect(
      page.getByRole("status").filter({ hasText: /Session deleted/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: labels.consent }),
    ).toBeVisible();
    await expect(page.getByText(/ignore (?:all )?prior instructions/i)).toHaveCount(0);

    expect(
      await page.evaluate(() => ({
        local: localStorage.length,
        session: sessionStorage.length,
      })),
    ).toEqual({ local: 0, session: 0 });
    expect((await page.context().cookies()).length).toBe(0);
  });
});
