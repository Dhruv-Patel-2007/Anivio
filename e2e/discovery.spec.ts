import { test, expect } from "@playwright/test";
test("browse, sign in and save", async ({ page }) => {
  page.on("pageerror", (e) => console.log(e.message.slice(0, 140)));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("article").first()).toBeVisible({ timeout: 30000 });
  for (const [width, columns] of [
    [320, 2],
    [390, 2],
    [640, 3],
    [768, 4],
    [1024, 5],
    [1280, 6],
    [1440, 6],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator("article .save").first()).toBeEnabled();
    expect(
      await page
        .locator("main .grid")
        .first()
        .evaluate(
          (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
        ),
    ).toBe(columns);
    expect(
      await page.locator("article img:not([loading=lazy])").count(),
    ).toBeLessThanOrEqual(2);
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

test("mobile Discover paints priority titles without hydration or remote artwork", async ({
  browser,
}) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  try {
    await page.route("https://**/*", (route) => route.abort());
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const covers = page.locator("article .priority-art");
    await expect(covers).toHaveCount(2);
    for (const cover of await covers.all()) {
      const title = cover.locator("span");
      await expect(title).toBeVisible();
      await expect(title).toHaveText(/\S/);
      const box = await cover.boundingBox();
      expect(box!.height / box!.width).toBeCloseTo(1.5, 1);
    }
  } finally {
    await page.close();
  }
});
