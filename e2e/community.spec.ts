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
  await page.locator("[name=slug]").fill(slug);
  await page.locator("[name=title]").fill("Season Club");
  await page.locator("textarea").fill("For seasonal fans");
  await page.getByRole("button", { name: "Create" }).click();
  await page.getByText("Create post").click();
  await page.locator("[name=title]").fill("Weekly recommendations");
  await page
    .locator(".tiptap[contenteditable=true]")
    .fill("I recommend @Steel");
  await page.getByRole("button", { name: /Steel Ball/ }).click();
  await page.getByText("Publish").click();
  await expect(page.locator(".tag")).toBeVisible();
  await page.locator("textarea").first().fill("Great recommendation!");
  await page.getByRole("button", { name: "Reply" }).first().click();
  await expect(
    page.getByText("Great recommendation!", { exact: true }),
  ).toBeVisible();
  await page.locator(".tag").click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
