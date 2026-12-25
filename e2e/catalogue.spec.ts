import { expect, test } from "@playwright/test";

test("catalogue navigation keeps filters and never truncates a provider page", async ({
  page,
}) => {
  await page.goto("/season?count=1", { waitUntil: "domcontentloaded" });
  const posters = page.locator("main article");
  await expect(posters.nth(1)).toBeVisible();
  const genre = page.getByRole("combobox", { name: "Genre" });
  const menu = page.getByRole("navigation", { name: "Anime pages" });
  // Local fixtures have one page. A live catalogue has multiple pages.
  if (await menu.isVisible()) {
    const ids = () =>
      page
        .locator("main article > a")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    const first = await ids();
    await menu.getByText("Next page").click();
    await expect(menu).toContainText("Page 2");
    await expect(posters.first()).toBeVisible();
    expect((await ids()).some((id) => first.includes(id))).toBe(false);
  }
  await genre.selectOption("Action");
  await page.waitForURL(
    (url) =>
      url.searchParams.get("genre") === "Action" &&
      !url.searchParams.has("page"),
  );
  await expect(genre).toHaveValue("Action");
  await expect(posters.first()).toBeVisible();
  if (await menu.isVisible()) {
    await menu.getByText("Next page").click();
    await expect(menu).toContainText("Page 2");
    await expect(genre).toHaveValue("Action");
    await menu.getByText("Previous page").click();
    await expect(menu).toContainText("Page 1");
    await expect(genre).toHaveValue("Action");
  }
});
