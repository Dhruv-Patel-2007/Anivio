import { test, expect } from "@playwright/test";
test("watchlist is private and deleting account ends session", async ({
  page,
  browser,
}) => {
  const name = "owner" + Date.now();
  await page.goto("/auth/signin");
  await page.getByText("Try a local account").click();
  await page.locator("[name=title]").fill(name);
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText(name);
  const other = await browser.newPage();
  expect((await other.goto("/u/" + name))?.status()).toBe(200);
  expect((await other.goto("/u/" + name + "/watchlist"))?.status()).toBe(404);
  await expect(other.getByText("Page unavailable")).toBeVisible();
  await other.close();
  await page.goto("/me/settings");
  await page.locator("input[name=title]").fill("DELETE MY ACCOUNT");
  await page.getByText("Delete permanently").click();
  await expect(page.locator("header")).toContainText("Sign in");
  for (const suffix of ["", "/watchlist"]) {
    expect((await page.goto("/u/" + name + suffix))?.status()).toBe(404);
    await expect(page.getByText("Page unavailable")).toBeVisible();
  }
});
