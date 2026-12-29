import { expect, test, type Page } from "@playwright/test";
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

test("global and community feeds keep their selected sort after navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const main = page.getByRole("main");

  for (const path of ["/feed", "/c/anime"]) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(
      main.getByRole("link", { name: "Hot", exact: true }),
    ).toHaveAttribute("aria-current", "page");

    for (const sort of ["New", "Best"]) {
      const tab = main.getByRole("link", { name: sort, exact: true });
      await tab.click();
      await expect(page).toHaveURL(
        (url) =>
          url.pathname === path &&
          url.searchParams.get("sort")?.toLowerCase() === sort.toLowerCase(),
      );
      await expect(tab).toHaveAttribute("aria-current", "page");
    }

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      main.getByRole("link", { name: "Best", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    const hot = main.getByRole("link", { name: "Hot", exact: true });
    await hot.click();
    await expect(hot).toHaveAttribute("aria-current", "page");
  }
});

async function publish(
  page: Page,
  community: string,
  title: string,
  body: string,
  spoiler = false,
) {
  await page.goto(community + "/submit", { waitUntil: "domcontentloaded" });
  await page.locator("[name=title]").fill(title);
  await page.locator(".tiptap[contenteditable=true]").fill(body);
  if (spoiler) await page.getByLabel("Contains spoilers").check();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
}

test("a pinned and locked spoiler stays protected until a reader reveals it", async ({
  page,
  browser,
}) => {
  const stamp = Date.now();
  const username = "feedowner" + stamp;
  const slug = "feed" + stamp;
  const community = "/c/" + slug;
  const spoilerTitle = "Ending discussion " + stamp;
  const spoilerBody = "SpoilerMarker" + stamp;
  const publicTitle = "Newer discussion " + stamp;

  await page.goto("/auth/signin");
  await page.getByText("Try a local account").click();
  await page.locator("[name=title]").fill(username);
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText(username);

  await page.goto("/c/create");
  await page.locator("[name=slug]").fill(slug);
  await page.locator("[name=title]").fill("Feed test club");
  await page.locator("textarea").fill("A discussion group for this test.");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Feed test club" }),
  ).toBeVisible();

  await expect(
    page.getByText(`No discussions in c/${slug} yet.`),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Start the first discussion/i }),
  ).toHaveAttribute("href", community + "/submit");
  await publish(page, community, spoilerTitle, spoilerBody, true);
  const thread = page.url();
  await publish(page, community, publicTitle, "A general discussion.");
  await page.goto(community + "?sort=New");

  const main = page.getByRole("main");
  const discussions = main.getByRole("heading", {
    name: new RegExp(spoilerTitle + "|" + publicTitle),
  });
  await expect(discussions).toHaveText([publicTitle, spoilerTitle]);
  const card = main
    .getByRole("heading", { name: spoilerTitle, exact: true })
    .locator("xpath=ancestor::*[self::section or self::article][1]");
  await card.getByRole("button", { name: "Pin", exact: true }).click();
  await expect(discussions).toHaveText([spoilerTitle, publicTitle]);
  await card.getByRole("button", { name: "Lock", exact: true }).click();
  await expect(card).toContainText("Locked");
  for (const sort of ["Hot", "Best"]) {
    await page.goto(community + "?sort=" + sort);
    await expect(discussions).toHaveText([spoilerTitle, publicTitle]);
  }

  const reader = await browser.newPage();
  try {
    for (const path of ["/feed?sort=New", community + "?sort=New", thread]) {
      const response = await reader.goto(path, {
        waitUntil: "domcontentloaded",
      });
      expect(response?.ok()).toBe(true);
      expect((await response!.text()).includes(spoilerBody)).toBe(false);
      await expect(
        reader.getByRole("heading", { name: spoilerTitle, exact: true }),
      ).toBeVisible();
      await expect(reader.getByText(spoilerBody, { exact: true })).toHaveCount(
        0,
      );
    }
    await expect(
      reader.getByRole("textbox", { name: "Reply text" }),
    ).toHaveCount(0);
    await reader.getByRole("button", { name: "Reveal spoiler" }).click();
    await expect(reader.getByText(spoilerBody, { exact: true })).toBeVisible();
    await reader.getByRole("button", { name: "Hide spoiler" }).click();
    await expect(reader.getByText(spoilerBody, { exact: true })).toHaveCount(0);
  } finally {
    await reader.close();
  }
});
