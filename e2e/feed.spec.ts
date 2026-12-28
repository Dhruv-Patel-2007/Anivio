import { expect, test, type Page } from "@playwright/test";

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
