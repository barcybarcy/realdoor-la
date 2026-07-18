import { chromium } from "playwright";

const baseUrl = process.argv[2] || "http://127.0.0.1:3000";
const destination = process.argv[3] || "/private/tmp/realdoor-la-readiness-packet.zip";
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(baseUrl);
  await page.getByRole("button", { name: /Start synthetic demo/i }).click();
  await page.getByRole("checkbox", { name: /synthetic-only/i }).check();
  await page.getByRole("button", { name: /^Start demo$/i }).click();
  await page.getByRole("button", { name: /^Load demo fixture$/i }).click();
  await page.getByRole("button", { name: /^Confirm all extracted fields$/i }).click();
  await page.getByRole("button", { name: /^Prepare$/i }).click();
  const download = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^Export packet$/i }).click(),
  ]).then(([item]) => item);
  await download.saveAs(destination);
  console.log(destination);
} finally {
  await browser.close();
}
