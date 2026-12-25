import { test, expect, Browser } from "@playwright/test";
import sample from "../src/modules/metadata/sample.json";
async function user(browser: Browser) {
  const page = await browser.newPage();
  await page.goto("/auth/signin");
  await page.getByText("Try a local account").click();
  await page.locator("[name=title]").fill("u" + Date.now());
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText(/u\d+/);
  return page;
}
test("spoilers, votes, independent reports and owner review", async ({
  browser,
}) => {
  const admin = await user(browser),
    slug = "safe" + Date.now();
  await admin.goto("/c/create");
  await admin.locator("[name=slug]").fill(slug);
  await admin.locator("[name=title]").fill("Spoiler control");
  await admin.locator("textarea").fill("A test group");
  await admin.getByRole("button", { name: "Create" }).click();
  await admin.getByText("Create post").click();
  await admin.locator("[name=title]").fill("Discussion");
  await admin.locator(".tiptap[contenteditable=true]").fill("hidden story");
  await admin.getByLabel("Contains spoilers").check();
  await admin.getByText("Publish").click();
  await admin.getByText("Reveal spoiler").waitFor();
  const url = admin.url();
  for (let i = 0; i < 3; i++) {
    const page = await user(browser);
    if (i === 0) {
      const target = url.split("/").pop();
      await page.goto("/c/" + slug + "/submit?edit=" + target);
      await expect(page.locator(".tiptap")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText("hidden story");
    }
    await page.goto(url);
    await expect(page.getByText("hidden story")).toHaveCount(0);
    await page.getByText("Reveal spoiler").click();
    await expect(page.getByText("hidden story")).toBeVisible();
    await page.getByRole("button", { name: "Upvote" }).click();
    await expect(page.locator(".panel form").first()).toContainText(
      String(i + 1),
    );
    await page.getByText("Report", { exact: true }).click();
    await Promise.all([
      page.waitForResponse((r) => r.request().method() === "POST"),
      page.getByRole("button", { name: "Send report" }).click(),
    ]);
    await page.close();
  }
  await admin.goto(url);
  await expect(admin.getByText("[Removed]")).toBeVisible();
  await admin.goto("/mod");
  await admin.getByText("resolve", { exact: true }).first().click();
  await expect(admin.locator(".panel")).toHaveCount(0);
  await admin.goto(url);
  await expect(admin.getByText("Reveal spoiler")).toBeVisible();
});
test("episode discussion is reused", async ({ browser }) => {
  const page = await user(browser);
  const show = sample.find((anime) => anime.episodes && anime.episodes > 0)!;
  await page.goto("/anime/" + show.id + "?episodePage=1");
  await page.locator('#episodes a[href$="/episodes/1"]').click();
  await page
    .getByText("Start episode discussion")
    .or(page.getByText("Conversation"))
    .first()
    .waitFor();
  if (await page.getByText("Start episode discussion").count())
    await page.getByText("Start episode discussion").click();
  await expect(page.getByText("Conversation")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Conversation")).toBeVisible();
});
