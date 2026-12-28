import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function signIn(page: Page, prefix: string) {
  const name = prefix + Date.now();
  await page.goto("/auth/signin");
  await page.getByText("Try a local account").click();
  await page.locator("[name=title]").fill(name);
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText(name);
  return name;
}

test("composer toolbar, preview, keyboard tagging, throttling safety and accessibility", async ({
  page,
}) => {
  await signIn(page, "cmp");
  await page.goto("/communities");
  await page.getByRole("button", { name: "Join Anime", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Leave Anime", exact: true }),
  ).toBeVisible();

  await page.route("**/api/search/anime?*", (route) =>
    route.fulfill({ status: 429, json: { error: "Rate limited" } }),
  );
  await page.goto("/c/anime/submit");
  const editor = page.locator(".tiptap[contenteditable=true]");
  await expect(editor).toBeVisible();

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

  await page.getByRole("button", { name: "Bold" }).click();
  await expect(page.getByRole("button", { name: "Bold" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await editor.pressSequentially("First line");
  await page.getByRole("button", { name: "Bold" }).click();
  await editor.press("Enter");
  await editor.pressSequentially("Second line");

  // Jump back to end of paragraph 1 and trigger keyboard @ tagging (handles 429 gracefully)
  await editor.press("ArrowUp");
  await editor.press("End");
  await editor.pressSequentially(" @Steel");
  const suggestions = page.locator('[aria-label="Anime suggestions"] button');
  await expect(suggestions.first()).toBeVisible();
  await editor.press("Escape");
  await expect(suggestions).toHaveCount(0);

  // Trigger a fresh mention and accept with Enter
  await editor.pressSequentially(" @Blue");
  await expect(suggestions.first()).toBeVisible();
  await editor.press("ArrowDown");
  await editor.press("ArrowUp");
  await editor.press("Enter");
  await expect(editor).toContainText(/First line @Steel @\[\d+\]/);
  await expect(editor).toContainText("Second line");

  // Preview renders formatted bold text and resolved anime title
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByRole("button", { name: "Edit" })).toBeVisible();
  await expect(page.locator("strong").first()).toContainText("First line");
  await expect(page.locator("main form")).not.toContainText(/@\[\d+\]/);
});

test("composer drafts recover safely and stay isolated across communities, edits and accounts", async ({
  page,
}) => {
  await signIn(page, "draf");
  await page.goto("/communities");
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST"),
    page.getByRole("button", { name: "Join Anime", exact: true }).click(),
  ]);
  await expect(
    page.getByRole("button", { name: "Leave Anime", exact: true }),
  ).toBeVisible();
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST"),
    page.getByRole("button", { name: "Join Manga", exact: true }).click(),
  ]);
  await expect(
    page.getByRole("button", { name: "Leave Manga", exact: true }),
  ).toBeVisible();

  // Save draft in c/anime
  await page.goto("/c/anime/submit");
  const editor = page.locator(".tiptap[contenteditable=true]");
  await editor.fill("Anime-only draft");
  await page.reload();
  await expect(
    page.getByText("Draft restored from this session."),
  ).toBeVisible();
  await expect(editor).toContainText("Anime-only draft");

  // c/manga does not see c/anime's draft
  await page.goto("/c/manga/submit");
  await expect(page.locator(".tiptap[contenteditable=true]")).not.toContainText(
    "Anime-only draft",
  );

  // Corrupt draft recovers without crashing
  await page.evaluate(() => {
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k?.includes(":manga:new")) sessionStorage.setItem(k, "{bad-json");
    }
  });
  await page.reload();
  await expect(page.locator(".tiptap[contenteditable=true]")).toBeVisible();

  // Publish in c/anime and verify edit draft stays isolated from new-post draft
  const slug = "ed" + Date.now();
  await page.goto("/c/create");
  await page.locator("[name=slug]").fill(slug);
  await page.locator("[name=title]").fill("Edit Draft Club");
  await page.locator("textarea").fill("Testing edit drafts");
  await page.getByRole("button", { name: "Create" }).click();
  await page.getByRole("link", { name: /Create post/i }).click();
  await page.locator("[name=title]").fill("Original post");
  await page
    .locator(".tiptap[contenteditable=true]")
    .fill("Original saved body");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page).toHaveURL(new RegExp(`/c/${slug}/p/`));
  await expect(page.getByText("Original saved body")).toBeVisible();

  // New-post draft is empty relative to edit draft
  const postUrl = page.url();
  const postId = postUrl.split("/").pop()!;
  await page.goto(`/c/${slug}/submit?edit=${postId}`);
  await expect(page.locator(".tiptap[contenteditable=true]")).toContainText(
    "Original saved body",
  );
  await page
    .locator(".tiptap[contenteditable=true]")
    .fill("Unsaved edit draft text");
  await page.reload();
  await expect(
    page.getByText("Draft restored from this session."),
  ).toBeVisible();
  await expect(page.locator(".tiptap[contenteditable=true]")).toContainText(
    "Unsaved edit draft text",
  );
  await page.getByRole("button", { name: "Discard draft" }).click();
  await expect(page.locator(".tiptap[contenteditable=true]")).toContainText(
    "Original saved body",
  );

  // Same-tab account switch shares sessionStorage — uid prefix must isolate drafts!
  await page.goto("/me/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.locator("header")).toContainText("Sign in");
  await signIn(page, "oth");
  await page.goto("/communities");
  await page.getByRole("button", { name: "Join Anime", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Leave Anime", exact: true }),
  ).toBeVisible();
  await page.goto("/c/anime/submit");
  await expect(page.locator(".tiptap[contenteditable=true]")).not.toContainText(
    "Anime-only draft",
  );
  const draftKeys = await page.evaluate(() =>
    Object.keys(sessionStorage).filter((k) => k.startsWith("draft:")),
  );
  expect(draftKeys.some((k) => k.endsWith(":anime:new"))).toBe(true);
  expect(draftKeys.length).toBeGreaterThanOrEqual(1);
});
