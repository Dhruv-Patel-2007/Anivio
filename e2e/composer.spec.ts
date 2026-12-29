import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function signIn(page: Page, username: string) {
  await page.goto("/auth/signin", { waitUntil: "domcontentloaded" });
  await page.getByText("Try a local account").click();
  await page.locator("[name=title]").fill(username);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator("header")).toContainText(username);
}

async function join(page: Page, slug: string, name: string) {
  await page.goto("/c/" + slug, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Join " + name, exact: true }).click();
  await expect(page.getByText("Create post", { exact: false })).toBeVisible();
}

function composer(page: Page) {
  return {
    title: page.locator("[name=title]"),
    body: page.locator(".tiptap[contenteditable=true]"),
    spoiler: page.getByLabel("Contains spoilers"),
  };
}

async function openComposer(page: Page, slug: string) {
  await page.goto("/c/" + slug + "/submit", {
    waitUntil: "domcontentloaded",
  });
  await expect(composer(page).body).toBeEditable();
}

test("draft recovery isolates title, body and spoiler by account and community in one tab", async ({
  page,
}) => {
  const stamp = Date.now();
  const first = "writer" + stamp;
  const second = "reader" + stamp;
  const { title, body, spoiler } = composer(page);
  const draftTitle = "A discussion I am still writing";
  const draftBody = "The ending changed my view of the story.";

  await signIn(page, first);
  await join(page, "anime", "Anime");
  await join(page, "manga", "Manga");
  await openComposer(page, "anime");
  await title.fill(draftTitle);
  await body.fill(draftBody);
  await spoiler.check();
  await expect(
    page.getByText("Draft saved in this tab", { exact: false }),
  ).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    page.getByText("Draft restored", { exact: false }),
  ).toBeVisible();
  await expect(title).toHaveValue(draftTitle);
  await expect(body).toHaveText(draftBody);
  await expect(spoiler).toBeChecked();

  await openComposer(page, "manga");
  await expect(title).toHaveValue("");
  await expect(body).toHaveText("");
  await expect(spoiler).not.toBeChecked();
  await title.fill("A separate Manga draft");
  await expect(
    page.getByText("Draft saved in this tab", { exact: false }),
  ).toBeVisible();

  // Keep the same tab and its sessionStorage while switching the signed-in account.
  const firstSession = await page.context().cookies();
  await page.context().clearCookies();
  await signIn(page, second);
  await join(page, "anime", "Anime");
  await openComposer(page, "anime");
  await expect(title).toHaveValue("");
  await expect(body).toHaveText("");
  await expect(spoiler).not.toBeChecked();
  await title.fill("The second account's draft");
  await body.fill("This text belongs only to the second account.");
  await expect(
    page.getByText("Draft saved in this tab", { exact: false }),
  ).toBeVisible();

  await page.context().clearCookies();
  await page.context().addCookies(firstSession);
  // Simulate another tab switching the active account while this form is open.
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Your account changed",
  );
  await expect(title).toHaveValue("The second account's draft");
  await openComposer(page, "anime");
  await expect(page.locator("header")).toContainText(first);
  await expect(title).toHaveValue(draftTitle);
  await expect(body).toHaveText(draftBody);
  await expect(spoiler).toBeChecked();
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Discard draft", exact: true })
    .click();
  await expect(title).toHaveValue("");
  await expect(body).toHaveText("");
  await expect(spoiler).not.toBeChecked();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(body).toBeEditable();
  await expect(title).toHaveValue("");

  await openComposer(page, "manga");
  await expect(title).toHaveValue("A separate Manga draft");
  await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find((key) =>
      key.endsWith(":manga:new"),
    );
    if (key) sessionStorage.setItem(key, "{bad-json");
  });
  await page.reload();
  await expect(title).toHaveValue("");
  await expect(body).toBeEditable();
});

test("keyboard anime tagging survives preview and publishes a linked post", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "tagger" + Date.now());
  await join(page, "anime", "Anime");
  await openComposer(page, "anime");
  const { title, body } = composer(page);
  const postTitle = "My season recommendation";
  await title.fill(postTitle);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Write a post",
  );
  await expect(title).toHaveValue(postTitle);

  await body.fill("I recommend @Steel");
  await body.press("End");
  await expect(
    page.getByText("Steel Ball Run: JoJo's Bizarre Adventure", { exact: true }),
  ).toBeVisible();
  await body.press("ArrowDown");
  await body.press("Enter");
  await expect(body.locator(".anime-token")).toContainText("Steel Ball Run");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(body.locator(".anime-token")).toContainText("Steel Ball Run");

  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: postTitle, exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Steel Ball Run/)).toBeVisible();
  await expect(page.getByText(/@Steel/)).toHaveCount(0);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(title).toHaveValue(postTitle);
  await expect(body).toContainText("I recommend");

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: postTitle, exact: true }),
  ).toBeVisible();
  await expect(page.locator(".tag")).toContainText("Steel Ball");
  const editLink = page.getByRole("link", { name: "Edit", exact: true });
  const editPath = await editLink.getAttribute("href");
  await editLink.click();
  await expect(title).toHaveValue(postTitle);
  await title.fill("An edit I have not published");
  await expect(
    page.getByText("Draft saved in this tab", { exact: false }),
  ).toBeVisible();

  await openComposer(page, "anime");
  await expect(title).toHaveValue("");
  await expect(body).toHaveText("");
  await page.goto(editPath!, { waitUntil: "domcontentloaded" });
  await expect(title).toHaveValue("An edit I have not published");

  const editId = new URL(editPath!, page.url()).searchParams.get("edit");
  await page.evaluate((id) => {
    const key = Object.keys(sessionStorage).find((key) =>
      key.endsWith(":" + id),
    );
    if (!key) throw new Error("Missing saved edit");
    const draft = JSON.parse(sessionStorage.getItem(key)!);
    sessionStorage.setItem(key, JSON.stringify({ ...draft, version: "stale" }));
  }, editId);
  await page.reload();
  await expect(title).toHaveValue(postTitle);
  await expect(body.locator(".anime-token")).toContainText("Steel Ball Run");
});

test("composer toolbar, preview, keyboard tagging, throttling safety and accessibility", async ({
  page,
}) => {
  await signIn(page, "cmp" + Date.now());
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

  const tools = page.getByRole("group", { name: "Post formatting" });
  for (const width of [320, 390, 640, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width === 640 ? 360 : 800 });
    expect(
      await tools.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          [...el.querySelectorAll("button")].every((button) => {
            const rect = button.getBoundingClientRect();
            return (
              rect.width >= 44 &&
              rect.height >= 44 &&
              rect.left >= 0 &&
              rect.right <= innerWidth
            );
          }),
      ),
      "Formatting controls at " + width,
    ).toBe(true);
  }
  await page.setViewportSize({ width: 320, height: 720 });
  for (const name of ["Heading", "Quote"]) {
    const button = tools.getByRole("button", { name, exact: true });
    await button.press("Enter");
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await button.press("Enter");
    await expect(button).toHaveAttribute("aria-pressed", "false");
  }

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
  await expect(editor).toContainText("First line @Steel");
  await expect(editor.locator(".anime-token")).toContainText("Blue");
  await expect(editor).toContainText("Second line");

  // Preview renders formatted bold text and resolved anime title
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByRole("button", { name: "Edit" })).toBeVisible();
  await expect(page.locator("strong").first()).toContainText("First line");
  await expect(page.locator("main form")).not.toContainText(/@\[\d+\]/);
});
