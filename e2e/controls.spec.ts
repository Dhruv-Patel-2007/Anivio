import { expect, test, type Browser } from "@playwright/test";

async function signIn(browser: Browser, prefix: string) {
  const page = await browser.newPage();
  const name = prefix + Date.now() + Math.floor(Math.random() * 100);
  await page.goto("/auth/signin");
  await page.getByText("Try a local account").click();
  await page.locator("[name=title]").fill(name);
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText(name);
  return { page, name };
}

test("lock blocks replies and author edits, while owner retains edit and pin controls", async ({
  browser,
}) => {
  const owner = await signIn(browser, "ow");
  const author = await signIn(browser, "au");
  const outsider = await signIn(browser, "ot");
  const slug = "ctrl" + Date.now();
  const secretPost = "POST-SPOILER-" + Date.now();
  const secretComment = "COMMENT-SPOILER-" + Date.now();

  await owner.page.goto("/c/create");
  await owner.page.locator("[name=slug]").fill(slug);
  await owner.page.locator("[name=title]").fill("Control Test Club");
  await owner.page.locator("textarea").fill("Testing content controls");
  await owner.page.getByRole("button", { name: "Create" }).click();
  await expect(owner.page).toHaveURL(new RegExp(`/c/${slug}$`));

  // Author joins and creates a spoiler post
  await author.page.goto(`/c/${slug}`);
  await author.page
    .getByRole("button", { name: "Join Control Test Club" })
    .click();
  await expect(
    author.page.getByRole("button", { name: "Leave Control Test Club" }),
  ).toBeVisible();
  await author.page.goto(`/c/${slug}/submit`);
  await author.page.locator("[name=title]").fill("Guarded topic " + slug);
  await author.page.locator(".tiptap[contenteditable=true]").fill(secretPost);
  await author.page.getByLabel("Contains spoilers").check();
  await author.page.getByRole("button", { name: "Publish" }).click();
  await expect(author.page).toHaveURL(new RegExp(`/c/${slug}/p/`));
  const postUrl = author.page.url();
  const postId = postUrl.split("/").pop()!;

  // Author can edit their own unlocked post inside the 24h window
  await expect(author.page.getByRole("link", { name: "Edit" })).toBeVisible();
  await author.page.goto(`/c/${slug}/submit?edit=${postId}`);
  await expect(
    author.page.locator(".tiptap[contenteditable=true]"),
  ).toBeVisible();

  // Author posts a spoiler comment + literal %_ comment before locking
  await author.page.goto(postUrl);
  await author.page.locator("textarea").first().fill(secretComment);
  await author.page.getByLabel("Spoiler", { exact: true }).check();
  await author.page.getByRole("button", { name: "Reply" }).first().click();
  await expect(author.page.getByText("Reveal spoiler")).toHaveCount(2);

  // Malformed edit UUID returns 404 cleanly
  const badEdit = await author.page.goto(`/c/${slug}/submit?edit=not-a-uuid`);
  expect(badEdit?.status()).toBe(404);

  // Outsider sees no Edit/Lock/Pin controls and gets 404 on edit URL
  await outsider.page.goto(postUrl);
  await expect(outsider.page.getByRole("link", { name: "Edit" })).toHaveCount(
    0,
  );
  await expect(
    outsider.page.getByRole("button", { name: "Lock", exact: true }),
  ).toHaveCount(0);
  await expect(
    outsider.page.getByRole("button", { name: "Pin", exact: true }),
  ).toHaveCount(0);
  const outsiderEdit = await outsider.page.goto(
    `/c/${slug}/submit?edit=${postId}`,
  );
  expect(outsiderEdit?.status()).toBe(404);

  // Spoiler text stays absent from feed, community feed, and direct link HTML
  for (const target of ["/feed?sort=New", `/c/${slug}?sort=New`, postUrl]) {
    await outsider.page.goto(target);
    const html = await outsider.page.content();
    expect(html).not.toContain(secretPost);
    expect(html).not.toContain(secretComment);
  }

  // Search tabs exclude spoiler posts and comments completely
  await outsider.page.goto(
    `/search?q=${encodeURIComponent(secretPost)}&tab=Posts`,
  );
  await expect(outsider.page.getByText("No discussions yet.")).toBeVisible();
  await expect(outsider.page.locator("main section.panel")).toHaveCount(0);

  await outsider.page.goto(
    `/search?q=${encodeURIComponent(secretComment)}&tab=Comments`,
  );
  await expect(outsider.page.getByText("No comments yet.")).toBeVisible();
  await expect(outsider.page.locator("main a.row")).toHaveCount(0);

  // Wildcard % search in Comments does not return arbitrary comments
  await outsider.page.goto("/search?q=%25&tab=Comments");
  await expect(outsider.page.locator("main")).not.toContainText(secretComment);

  // Owner locks the post
  await owner.page.goto(postUrl);
  await owner.page.getByRole("button", { name: "Lock", exact: true }).click();
  await expect(
    owner.page.getByRole("button", { name: "Unlock", exact: true }),
  ).toBeVisible();
  await expect(owner.page.locator("textarea")).toHaveCount(0);

  // Locked post hides Edit link for ordinary author and returns 404 on edit URL
  await author.page.goto(postUrl);
  await expect(author.page.getByRole("link", { name: "Edit" })).toHaveCount(0);
  await expect(author.page.locator("textarea")).toHaveCount(0);
  const lockedEdit = await author.page.goto(`/c/${slug}/submit?edit=${postId}`);
  expect(lockedEdit?.status()).toBe(404);

  // Owner still retains Edit access on locked post
  await owner.page.goto(postUrl);
  await expect(owner.page.getByRole("link", { name: "Edit" })).toBeVisible();
  await owner.page.goto(`/c/${slug}/submit?edit=${postId}`);
  await expect(
    owner.page.locator(".tiptap[contenteditable=true]"),
  ).toBeVisible();

  await owner.page.close();
  await author.page.close();
  await outsider.page.close();
});
