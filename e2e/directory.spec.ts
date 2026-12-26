import { expect, test } from "@playwright/test";

test("directory search, sorting, reset and unified search stay navigable", async ({
  page,
}) => {
  await page.goto("/communities", { waitUntil: "domcontentloaded" });
  const cards = page.locator(".community-card");
  await expect(cards.first()).toBeVisible();
  for (const [width, columns] of [
    [320, 1],
    [390, 1],
    [640, 2],
    [768, 2],
    [1024, 3],
    [1440, 3],
  ]) {
    await page.setViewportSize({ width, height: 830 });
    expect(
      await page
        .locator(".directory-grid")
        .evaluate(
          (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
        ),
    ).toBe(columns);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  const form = page.getByRole("search", { name: "Community directory" });
  await form.getByRole("searchbox").fill("c/MANGA");
  await form.getByRole("combobox").selectOption("name");
  await form.getByRole("button").click();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("c/manga");
  await page.reload();
  await expect(form.getByRole("combobox")).toHaveValue("name");
  await form.getByRole("searchbox").fill("nothing-matches-%_");
  await form.getByRole("button").click();
  await expect(
    page.getByRole("heading", { name: "No matching communities" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Reset", exact: true }).click();
  await expect(cards.nth(1)).toBeVisible();
  await page.goto("/search?tab=Communities&q=reviews");
  await expect(cards.first()).toContainText("c/reviews");
  const tabs = page.getByRole("navigation", { name: "Search results" });
  await expect(tabs.getByRole("link", { name: "Anime" })).toHaveAttribute(
    "href",
    /q=reviews/,
  );
  await page
    .getByRole("navigation", { name: "Community filters" })
    .getByText("Joined")
    .click();
  await expect(
    page.getByText("Sign in to filter by your memberships."),
  ).toBeVisible();
  await expect(cards).toHaveCount(0);
});

test("joined and discover follow the current account after join and leave", async ({
  page,
}) => {
  const name = "dir" + Date.now();
  await page.goto("/auth/signin");
  await page.getByText("Try a local account").click();
  await page.locator("[name=title]").fill(name);
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText(name);
  await page.goto("/communities?scope=joined");
  await expect(
    page.getByText("You haven’t joined any communities yet"),
  ).toBeVisible();
  const filters = page.getByRole("navigation", { name: "Community filters" });
  await filters.getByText("Discover").click();
  const manga = page.locator(".community-card").filter({ hasText: "c/manga" });
  await manga.getByRole("button", { name: "Join Manga" }).click();
  await expect(manga).toHaveCount(0);
  await filters.getByText("Joined").click();
  await expect(manga).toBeVisible();
  await manga.getByRole("button", { name: "Leave Manga" }).click();
  await expect(
    page.getByText("You haven’t joined any communities yet"),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator(".community-card")).toHaveCount(0);
  await expect(
    page.getByText("You haven’t joined any communities yet"),
  ).toBeVisible();
});
