import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("feed sorting, mobile cards, accessibility and stale cursors stay navigable", async ({
  page,
}) => {
  await page.goto("/feed", { waitUntil: "domcontentloaded" });
  const nav = page.getByRole("navigation", { name: "Feed sort" });
  await expect(nav.getByRole("link", { name: "Hot" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    if (width === 320)
      await page.screenshot({
        path: "test-results/feed-320.png",
        timeout: 8000,
      });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    report.violations.map((v) => [
      v.id,
      v.nodes[0].target,
      v.nodes[0].failureSummary,
    ]),
  ).toEqual([]);

  await nav.getByRole("link", { name: "New" }).click();
  await expect(page).toHaveURL(/\?sort=New/);
  await expect(nav.getByRole("link", { name: "New" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await nav.getByRole("link", { name: "Best" }).click();
  await expect(page).toHaveURL(/\?sort=Best/);
  await expect(nav.getByRole("link", { name: "Best" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.goto("/feed?sort=invalid", { waitUntil: "domcontentloaded" });
  await expect(nav.getByRole("link", { name: "Hot" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.goto("/feed?after=00000000-0000-0000-0000-000000000000", {
    waitUntil: "domcontentloaded",
  });
  await expect(page.getByText(/outdated/i)).toBeVisible();
  await expect(page.locator("main section.panel").first()).toBeVisible();

  await page.goto("/c/anime", { waitUntil: "domcontentloaded" });
  await expect(page.locator("main section.panel").first()).toBeVisible();
  await page.setViewportSize({ width: 320, height: 860 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("empty community feed, pinned ordering and spoiler-safe excerpts", async ({
  page,
}) => {
  const user = "feed" + Date.now();
  const slug = "fclub" + Date.now();
  const secret = "UNIQUE-SPOILER-SECRET-" + Date.now();
  await page.goto("/auth/signin");
  await page.getByText("Try a local account").click();
  await page.locator("[name=title]").fill(user);
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText(user);

  await page.goto("/c/create");
  await page.locator("[name=slug]").fill(slug);
  await page.locator("[name=title]").fill("Feed Check Club");
  await page.locator("textarea").fill("Testing empty feeds and pinning");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(
    page.getByText(`No discussions in c/${slug} yet.`),
  ).toBeVisible();
  await page.getByRole("link", { name: /Start the first discussion/i }).click();

  await page.locator("[name=title]").fill("Pinned spoiler discussion");
  await page.locator(".tiptap[contenteditable=true]").fill(secret);
  await page.getByLabel("Contains spoilers").check();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Reveal spoiler")).toBeVisible();

  await page.goto(`/c/${slug}/submit`);
  await page.locator("[name=title]").fill("Newer regular post");
  await page
    .locator(".tiptap[contenteditable=true]")
    .fill("Regular non-spoiler body");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Regular non-spoiler body")).toBeVisible();

  await page.goto(`/c/${slug}?sort=New`);
  const firstBeforePin = page.locator("main section.panel h2").first();
  await expect(firstBeforePin).toContainText("Newer regular post");

  const spoilerCard = page
    .locator("main section.panel")
    .filter({ hasText: "Pinned spoiler discussion" });
  await spoilerCard.getByRole("button", { name: "Pin", exact: true }).click();

  for (const sort of ["Hot", "New", "Best"]) {
    await page.goto(`/c/${slug}?sort=${sort}`);
    await expect(page.locator("main section.panel h2").first()).toContainText(
      "Pinned spoiler discussion",
    );
    expect(await page.content()).not.toContain(secret);
  }

  await page.goto("/feed?sort=New");
  expect(await page.content()).not.toContain(secret);
});
