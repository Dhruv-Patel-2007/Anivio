import { test, expect } from "@playwright/test";
test("create community, tag anime, comment and open preview", async ({
  page,
}) => {
  const slug = "club" + Date.now();
  await page.goto("/auth/signin");
  await page.getByText("Try a local account").click();
  await page.locator("[name=title]").fill("user" + Date.now());
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText("user");
  await page.goto("/c/create");
  await page.locator("[name=slug]").fill("anime");
  await page.locator("[name=title]").fill("Season Club");
  await page.locator("textarea").fill("For seasonal fans");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.locator("#creation-error")).toContainText("already taken");
  await expect(page.getByLabel("Community name")).toHaveValue("Season Club");
  await expect(page.getByLabel("Description")).toHaveValue("For seasonal fans");
  await expect(page.locator("[name=slug]")).toBeFocused();
  await page.locator("[name=slug]").fill(slug);
  await page.getByRole("button", { name: "Create" }).click();
  await page.getByText("Create post").click();
  await page.locator("[name=title]").fill("Weekly recommendations");
  await page
    .locator(".tiptap[contenteditable=true]")
    .fill("I recommend @Steel");
  await page.getByRole("button", { name: /Steel Ball/ }).click();
  await page.getByText("Publish").click();
  await expect(page.locator(".tag")).toBeVisible();
  // Two tabs share an account but can send independent, overlapping requests.
  const other = await page.context().newPage();
  await other.goto(page.url());
  const text = "Great recommendation!";
  await Promise.all(
    [page, other].map(async (tab) => {
      await tab.getByLabel("Reply text").fill(text);
      await tab.getByRole("button", { name: "Reply" }).click();
      await expect(tab.getByText(text, { exact: true })).toBeVisible();
    }),
  );
  await other.close();
  await page.reload();
  await expect(page.getByText(text, { exact: true })).toHaveCount(1);
  // Identical text under a different parent must still be accepted.
  await page
    .locator("summary")
    .filter({ hasText: /^Reply$/ })
    .click();
  await page.locator("li textarea").fill(text);
  await page.locator("li").getByRole("button", { name: "Reply" }).click();
  await expect(page.getByText(text, { exact: true })).toHaveCount(2);
  const guest = await page.context().browser()!.newPage();
  try {
    await guest.goto(page.url());
    await expect(guest.getByText(text, { exact: true })).toHaveCount(2);
    await expect(guest.locator("main form")).toHaveCount(0);
    await expect(
      guest.getByRole("link", { name: "Sign in to reply, vote or report" }),
    ).toHaveAttribute(
      "href",
      "/auth/signin?back=" + encodeURIComponent(new URL(page.url()).pathname),
    );
  } finally {
    await guest.close();
  }
  await page.locator(".tag").click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
