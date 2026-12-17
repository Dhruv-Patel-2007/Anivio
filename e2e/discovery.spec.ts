import { test, expect } from "@playwright/test";
test("browse, sign in and save", async ({ page }) => {
  page.on("pageerror", (e) => console.log(e.message.slice(0, 140)));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("article").first()).toBeVisible({ timeout: 30000 });
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator("article .save").first()).toBeEnabled();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: "test-results/home-" + width + ".png",
      timeout: 8000,
    });
    expect
      .soft(await page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  }
  await page.locator("article a").first().click();
  await expect(page.getByText("Overview")).toBeVisible();
  await page.getByText("Sign in", { exact: true }).first().click();
  await page.getByText("Try a local account").click();
  await page.locator("[name=title]").fill("reader" + Date.now());
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText("reader");
  await expect(page.getByText("Overview")).toBeVisible();
  await page.locator("header .brand").click();
  await page.locator("article .save").first().click();
  await expect(page.locator("article .save").first()).toHaveAttribute(
    "aria-label",
    /^Edit/,
    { timeout: 15000 },
  );
  await page.locator("header a[aria-label=Watchlist]").click();
  await expect(page.getByText(/planned ·/)).toBeVisible();
});
