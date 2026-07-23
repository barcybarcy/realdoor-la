import { expect, type Locator, type Page } from "@playwright/test";

export const labels = {
  consent: /I understand this is synthetic-only/i,
  start: /^Start synthetic review$/i,
  loadFixture: /^Load synthetic fixture$/i,
  confirmAll: /^Confirm all fields$/i,
  deleteSession: /^Delete session$/i,
} as const;

export async function enterSyntheticDemo(page: Page): Promise<void> {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Your documents/i }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Start synthetic review/i }).click();
  await page.getByRole("checkbox", { name: labels.consent }).check();
  await page.getByRole("button", { name: labels.start }).click();
  await expect(
    page.getByRole("heading", { name: /^Profile$/i }),
  ).toBeVisible();
}

export async function loadDemoFixture(
  page: Page,
  fixtureId?: string,
): Promise<void> {
  if (fixtureId) {
    const fixturePicker = page.getByRole("combobox", {
      name: /^Synthetic fixture$/i,
    });
    await fixturePicker.selectOption(fixtureId);
  }

  await page.getByRole("button", { name: labels.loadFixture }).click();
  await expect(
    page.getByRole("status").filter({ hasText: /Fixture fallback/i }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Current gross/i }).first(),
  ).toBeVisible();
}

export async function confirmDemoFields(page: Page): Promise<void> {
  const confirmAll = page.getByRole("button", { name: labels.confirmAll });
  await expect(confirmAll).toBeEnabled();
  await confirmAll.click();
  await expect(
    page.getByRole("status").filter({ hasText: /fields confirmed/i }),
  ).toBeVisible();
}

export function navigationTarget(page: Page, name: RegExp): Locator {
  return page
    .getByRole("link", { name })
    .or(page.getByRole("button", { name }))
    .first();
}

export async function goToStep(page: Page, name: RegExp): Promise<void> {
  await navigationTarget(page, name).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

/**
 * Reaches a control using Tab only. This is intentionally stricter than
 * locator.focus(), because the acceptance criterion is keyboard reachability.
 */
export async function tabTo(
  page: Page,
  target: Locator,
  maxTabs = 80,
): Promise<void> {
  for (let index = 0; index < maxTabs; index += 1) {
    const focused = await target.evaluate(
      (element) => document.activeElement === element,
    );
    if (focused) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Target was not reachable after ${maxTabs} Tab presses.`);
}

export async function expectVisibleFocus(target: Locator): Promise<void> {
  const hasVisibleIndicator = await target.evaluate((element) => {
    const style = getComputedStyle(element);
    const outlineVisible =
      style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) > 0;
    const shadowVisible = style.boxShadow !== "none";
    return outlineVisible || shadowVisible;
  });
  expect(hasVisibleIndicator).toBe(true);
}
