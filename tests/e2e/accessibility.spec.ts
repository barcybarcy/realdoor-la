import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import {
  confirmDemoFields,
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
  test("screen guides explain each transition and preserve a paused workspace", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("body")).not.toContainText(/\bdemo\b/i);
    await page
      .getByRole("button", { name: /Start synthetic review/i })
      .click();

    const consentGuide = page.getByTestId("screen-guide-consent");
    await expect(consentGuide).toBeVisible();
    await expect(consentGuide).toBeFocused();
    await expect(consentGuide).toContainText(/Safety check/i);
    await expect(consentGuide).toContainText(/Do this now/i);
    await expect(consentGuide).toContainText(/What happens next/i);
    await expect(consentGuide).toContainText(/check the synthetic-only box/i);
    await expect(consentGuide).toContainText(/Continue opens step 1/i);
    await expect(page.locator("body")).not.toContainText(/\bdemo\b/i);

    await page.getByRole("checkbox", { name: labels.consent }).check();
    await page.getByRole("button", { name: labels.start }).click();

    const journey = page.getByRole("navigation", {
      name: /^Readiness journey$/i,
    });
    const activeJourneyTabs = journey.locator('[aria-current="step"]');
    const profile = navigationTarget(page, /^Profile$/i);
    const understand = navigationTarget(page, /^Understand$/i);
    const prepare = navigationTarget(page, /^Prepare$/i);
    const discover = navigationTarget(page, /^Discover$/i);
    const profileGuide = page.getByTestId("screen-guide-profile");

    await expect(profileGuide).toBeVisible();
    await expect(profileGuide).toBeFocused();
    await expect(profileGuide).toContainText(/Step 1 of 3.*Check documents/i);
    await expect(profileGuide).toContainText(/Start with an invented document set/i);
    await expect(profileGuide).toContainText(/Nothing enters the calculation yet/i);
    await expect(profileGuide).toContainText(/Choose a synthetic fixture and load it/i);
    await expect(profileGuide).toContainText(/facts appear beside their source/i);
    await expect(activeJourneyTabs).toHaveCount(1);
    await expect(profile).toHaveAttribute("aria-current", "step");

    const lockMessage = page.locator("#journey-lock-message");
    await expect(lockMessage).toBeVisible();
    await expect(lockMessage).toContainText(
      /Load a document set, then confirm every fact to open steps 2 and 3/i,
    );
    for (const lockedStep of [understand, prepare]) {
      await expect(lockedStep).toBeDisabled();
      await expect(lockedStep).toHaveAttribute(
        "aria-describedby",
        "journey-lock-message",
      );
    }

    await loadDemoFixture(page);
    await expect(page.locator("body")).not.toContainText(/\bdemo\b/i);
    await expect(lockMessage).toContainText(
      /Confirm every fact to open steps 2 and 3/i,
    );
    await confirmDemoFields(page);

    await understand.click();
    const understandGuide = page.getByTestId("screen-guide-understand");
    await expect(understandGuide).toBeFocused();
    await expect(understandGuide).toContainText(
      /Step 2 of 3.*See the calculation/i,
    );
    await expect(understandGuide).toContainText(
      /uses only confirmed facts.*does not decide eligibility or approval/i,
    );
    await expect(understandGuide).toContainText(
      /household size.*multiplication.*effective date/i,
    );
    await expect(understandGuide).toContainText(
      /Step 3 shows missing documents.*download a file for human review/i,
    );
    await expect(activeJourneyTabs).toHaveCount(1);
    await expect(understand).toHaveAttribute("aria-current", "step");

    await prepare.click();
    const prepareGuide = page.getByTestId("screen-guide-prepare");
    await expect(prepareGuide).toBeFocused();
    await expect(prepareGuide).toContainText(
      /Step 3 of 3.*Prepare a review file/i,
    );
    await expect(prepareGuide).toContainText(
      /what is ready.*what is missing.*not an application submission/i,
    );
    await expect(prepareGuide).toContainText(
      /Review the checklist and note.*download the review ZIP/i,
    );
    await expect(prepareGuide).toContainText(
      /saved to this device only.*Nothing is sent/i,
    );
    await expect(activeJourneyTabs).toHaveCount(1);
    await expect(prepare).toHaveAttribute("aria-current", "step");

    await discover.click();
    const discoverGuide = page.getByTestId("screen-guide-discover");
    await expect(discoverGuide).toBeFocused();
    await expect(discoverGuide).toContainText(
      /Optional.*Separate project directory/i,
    );
    await expect(discoverGuide).toContainText(
      /not step 4.*does not rank projects/i,
    );
    await expect(discoverGuide).toContainText(
      /city, ZIP, or bedroom inventory/i,
    );
    await expect(discoverGuide).toContainText(
      /confirmed facts and review packet stay unchanged/i,
    );
    await expect(activeJourneyTabs).toHaveCount(1);
    await expect(discover).toHaveAttribute("aria-current", "step");

    await page.getByRole("button", { name: /^Privacy & limits$/i }).click();
    await expect(consentGuide).toBeFocused();
    await expect(consentGuide).toContainText(/Review paused.*Safety and limits/i);
    await expect(consentGuide).toContainText(
      /Return to workspace opens the same step/i,
    );
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: /Review paused.*same step/i }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: /^Return to workspace$/i })
      .click();
    await expect(discoverGuide).toBeVisible();
    await expect(discoverGuide).toBeFocused();
    await expect(activeJourneyTabs).toHaveCount(1);
    await expect(discover).toHaveAttribute("aria-current", "step");
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: /resumed at the same step.*preserved/i }),
    ).toBeVisible();
  });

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
    await page.getByRole("button", { name: /Start synthetic review/i }).click();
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

    const begin = page.getByRole("button", { name: /Start synthetic review/i });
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
      page.getByRole("status").filter({ hasText: /Fixture fallback/i }),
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
