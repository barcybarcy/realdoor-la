import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import {
  enterSyntheticDemo,
  expectVisibleFocus,
  labels,
  loadDemoFixture,
  navigationTarget,
  tabTo,
} from "./helpers";

async function expectNoBlockingAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );
  expect(
    blocking,
    blocking
      .map(
        (violation) =>
          `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`,
      )
      .join("\n"),
  ).toEqual([]);
}

test.describe("RealDoor LA accessibility gates", () => {
  test("Profile, Understand, and Prepare have no serious or critical axe violations", async ({
    page,
  }) => {
    await enterSyntheticDemo(page);
    await loadDemoFixture(page);
    await expectNoBlockingAxeViolations(page);

    await page.getByRole("button", { name: labels.confirmAll }).click();

    await navigationTarget(page, /^Understand$/i).click();
    await expect(
      page.getByRole("heading", { name: /^Understand$/i }),
    ).toBeVisible();
    await expectNoBlockingAxeViolations(page);

    await navigationTarget(page, /^Prepare$/i).click();
    await expect(
      page.getByRole("heading", { name: /^Prepare$/i }),
    ).toBeVisible();
    await expectNoBlockingAxeViolations(page);
  });

  test("consent validation exposes an announced, linked error summary", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Start synthetic demo/i }).click();
    await page.getByRole("button", { name: labels.start }).click();

    const summary = page.getByRole("alert", { name: /Please fix/i });
    await expect(summary).toBeVisible();
    const consentLink = summary.getByRole("link", { name: /synthetic-only/i });
    await consentLink.click();
    await expect(
      page.getByRole("checkbox", { name: labels.consent }),
    ).toBeFocused();
  });

  test("the complete core journey and deletion are keyboard reachable with visible focus", async ({
    page,
  }) => {
    await page.goto("/");

    const begin = page.getByRole("button", { name: /Start synthetic demo/i });
    await tabTo(page, begin);
    await expectVisibleFocus(begin);
    await page.keyboard.press("Enter");

    const consent = page.getByRole("checkbox", { name: labels.consent });
    await tabTo(page, consent);
    await expectVisibleFocus(consent);
    await page.keyboard.press("Space");
    await expect(consent).toBeChecked();

    const start = page.getByRole("button", { name: labels.start });
    await tabTo(page, start);
    await expectVisibleFocus(start);
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: /^Profile$/i }),
    ).toBeVisible();

    const load = page.getByRole("button", { name: labels.loadFixture });
    await tabTo(page, load);
    await expectVisibleFocus(load);
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("status").filter({ hasText: /Demo fallback/i }),
    ).toBeVisible();

    const confirmAll = page.getByRole("button", { name: labels.confirmAll });
    await tabTo(page, confirmAll);
    await expectVisibleFocus(confirmAll);
    await page.keyboard.press("Enter");

    const understand = navigationTarget(page, /^Understand$/i);
    await tabTo(page, understand);
    await expectVisibleFocus(understand);
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: /^Understand$/i }),
    ).toBeVisible();

    const prepare = navigationTarget(page, /^Prepare$/i);
    await tabTo(page, prepare);
    await expectVisibleFocus(prepare);
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: /^Prepare$/i }),
    ).toBeVisible();

    const deleteSession = page.getByRole("button", {
      name: labels.deleteSession,
    });
    await tabTo(page, deleteSession);
    await expectVisibleFocus(deleteSession);
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("status").filter({ hasText: /Session deleted/i }),
    ).toBeVisible();
  });

  test("200% reflow keeps core content and controls usable without page-level horizontal scroll", async ({
    page,
  }) => {
    // A 640 CSS-pixel viewport represents a 1280-pixel desktop viewport at
    // 200% zoom and tests reflow rather than only scaling a screenshot.
    await page.setViewportSize({ width: 640, height: 720 });
    await enterSyntheticDemo(page);
    await loadDemoFixture(page);

    const hasPageOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1,
    );
    expect(hasPageOverflow).toBe(false);

    for (const target of [
      page.getByRole("heading", { name: /^Profile$/i }),
      page.getByRole("button", { name: labels.loadFixture }),
      navigationTarget(page, /^Understand$/i),
      navigationTarget(page, /^Prepare$/i),
    ]) {
      await expect(target).toBeVisible();
      const box = await target.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(640);
    }
  });

  test("visual evidence remains paired with text evidence at reflow size", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 640, height: 720 });
    await enterSyntheticDemo(page);
    await loadDemoFixture(page);
    await page
      .getByRole("button", { name: /Current gross/i })
      .first()
      .click();

    await expect(page.getByTestId("evidence-overlay")).toBeVisible();
    const textRegion = page.getByRole("region", {
      name: /^Evidence text$/i,
    });
    await expect(textRegion).toBeVisible();
    await expect(textRegion.getByRole("listitem").first()).toBeVisible();
  });
});
