import { expect, test } from "@playwright/test";
import sample from "../src/modules/metadata/sample.json";

async function signInLocal(
  page: import("@playwright/test").Page,
  name: string,
) {
  await page.goto("/auth/signin");
  await page.getByText("Try a local account").click();
  await page.locator("[name=title]").fill(name);
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText(name);
}

test("deep thread navigation, HTTP 404 guards, and search 429 resilience", async ({
  page,
}) => {
  const show = sample.find((a) => a.episodes && a.episodes > 1)!;
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/search/anime**", (route) =>
    route.fulfill({
      status: 429,
      contentType: "application/json",
      body: JSON.stringify({ error: "rate limited" }),
    }),
  );

  // Malformed and nonexistent post URLs return real HTTP 404.
  const badRes = await page.goto("/c/anime/p/not-a-uuid");
  expect(badRes?.status()).toBe(404);
  const missingRes = await page.goto(
    "/c/anime/p/00000000-0000-4000-8000-000000000000",
  );
  expect(missingRes?.status()).toBe(404);

  // Header SearchBox handles HTTP 429 non-array JSON without crashing.
  await page.goto("/season");
  const search = page.locator("header input[name='q']");
  await search.click();
  await search.fill("bebop");
  await page.waitForTimeout(450);
  expect(pageErrors).toEqual([]);

  const stamp = Date.now();
  await signInLocal(page, "threadA" + stamp);
  await page.goto("/c/anime");
  const joinBtn = page.getByRole("button", { name: /^Join/ });
  if (await joinBtn.isVisible()) {
    await joinBtn.click();
    await expect(page.getByRole("button", { name: /^Leave/ })).toBeVisible();
  }

  await page.goto("/c/anime/submit");
  await page.locator("[name=title]").fill("Deep thread check " + stamp);
  const editor = page.locator("[role='textbox']");
  await editor.click();
  await editor.fill(`Tagged @[${show.id}] discussion`);
  await page.locator("main form button.primary").click();
  await expect(page).toHaveURL(/\/c\/anime\/p\/[a-f0-9-]+$/i);
  const postUrl = page.url();
  const postId = postUrl.split("/").pop()!;

  // Cross-community post URL returns real HTTP 404.
  const wrongComm = await page.goto("/c/manga/p/" + postId);
  expect(wrongComm?.status()).toBe(404);
  await page.goto(postUrl);

  // Post a 4-level reply chain so "Continue this thread →" appears at level 3.
  const rootForm = page
    .locator("main form")
    .filter({ has: page.locator("input[name='op'][value='comment']") })
    .first();
  await rootForm.locator("textarea[name='body']").fill("Reply level 1");
  await rootForm.getByRole("button", { name: "Reply" }).click();
  await expect(page.getByText("Reply level 1")).toBeVisible();

  for (let level = 2; level <= 4; level++) {
    const parentText = "Reply level " + (level - 1);
    const parentItem = page
      .locator("main li > details")
      .filter({ has: page.locator("> p", { hasText: parentText }) })
      .first();
    await parentItem.locator("> div.line > details > summary").click();
    const form = parentItem.locator("> div.line > details > form");
    await form.locator("textarea[name='body']").fill("Reply level " + level);
    await form.getByRole("button", { name: "Reply" }).click();
    if (level < 4) {
      await expect(page.getByText("Reply level " + level)).toBeVisible();
    } else {
      await expect(page.getByText("Continue this thread →")).toBeVisible();
    }
  }

  // Bogus branch query recovers to full discussion instead of an empty screen.
  await page.goto(postUrl + "?branch=00000000-0000-4000-8000-000000000000");
  await expect(page.getByText("Reply level 1")).toBeVisible();

  // Following "Continue this thread →" reveals depth 4 and a return link.
  await page.getByText("Continue this thread →").click();
  await expect(page).toHaveURL(/branch=/);
  await expect(page.getByText("Reply level 4")).toBeVisible();
  await page.getByText("← Full discussion").click();
  await expect(page).toHaveURL(postUrl);
  await expect(page.getByText("Reply level 1")).toBeVisible();

  expect(pageErrors).toEqual([]);
});

test("mobile anime preview, private watchlist isolation, and episode thread reuse", async ({
  browser,
}) => {
  const show = sample.find((a) => a.episodes && a.episodes > 1)!;
  const stamp = Date.now();
  const aliceName = "watchA" + stamp;
  const bobName = "watchB" + stamp;

  const ctxA = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const ctxB = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  await pageA.route("https://**/*", (route) => route.abort());
  await pageB.route("https://**/*", (route) => route.abort());

  try {
    await signInLocal(pageA, aliceName);
    await signInLocal(pageB, bobName);

    // Alice joins anime and creates a tagged post.
    await pageA.goto("/c/anime");
    const joinBtn = pageA.getByRole("button", { name: /^Join/ });
    if (await joinBtn.isVisible()) {
      await joinBtn.click();
      await expect(pageA.getByRole("button", { name: /^Leave/ })).toBeVisible();
    }
    await pageA.goto("/c/anime/submit");
    await pageA.locator("[name=title]").fill("Mobile preview " + stamp);
    const editor = pageA.locator("[role='textbox']");
    await editor.click();
    await editor.fill(`Check @[${show.id}] now`);
    await pageA.locator("main form button.primary").click();
    await expect(pageA).toHaveURL(/\/c\/anime\/p\/[a-f0-9-]+$/i);
    const postUrl = pageA.url();

    // Mobile tap opens the anime tag preview dialog and saves to Alice's list.
    await pageA.locator("button.tag").first().click();
    const preview = pageA.getByRole("dialog", { name: show.title });
    await expect(preview).toBeVisible();
    await preview.locator("button[aria-label^='Save ']").click();
    await expect(preview.locator("button[aria-label^='Edit ']")).toContainText(
      "planned · 0/",
    );
    await pageA.keyboard.press("Escape");
    await expect(preview).toBeHidden();

    // Bob opens the same post -> sees Save (not Alice's status) and gets 404 on Alice's watchlist.
    await pageB.goto(postUrl);
    await pageB.locator("button.tag").first().click();
    const previewB = pageB.getByRole("dialog", { name: show.title });
    await expect(previewB.locator("button[aria-label^='Save ']")).toBeVisible();
    const privateList = await pageB.goto("/u/" + aliceName + "/watchlist");
    expect(privateList?.status()).toBe(404);

    // Alice starts an episode thread (if not already present) and Bob sees the exact same thread.
    await pageA.goto(`/anime/${show.id}/episodes/1`);
    const startBtn = pageA.getByRole("button", {
      name: "Start episode discussion",
    });
    await startBtn.or(pageA.getByText("Conversation")).first().waitFor();
    if (await startBtn.count()) await startBtn.click();
    await expect(pageA.getByText("Conversation")).toBeVisible();
    const threadHref = await pageA
      .locator('a[href^="/c/episodes/p/"]')
      .first()
      .getAttribute("href");
    expect(threadHref).toMatch(/^\/c\/episodes\/p\/[a-f0-9-]+$/i);
    await pageB.goto(`/anime/${show.id}/episodes/1`);
    await expect(pageB.getByText("Conversation")).toBeVisible();
    await expect(
      pageB.getByRole("button", { name: "Start episode discussion" }),
    ).toHaveCount(0);
    await expect(
      pageB.locator('a[href^="/c/episodes/p/"]').first(),
    ).toHaveAttribute("href", threadHref!);

    // Alice clicks +1 episode and confirms the modal input reflects the updated count.
    await pageA.locator("main > button[aria-label^='Edit ']").click();
    const modal = pageA.getByRole("dialog");
    await modal.getByRole("button", { name: "+1 episode" }).click();
    await expect(
      pageA.locator("main > button[aria-label^='Edit ']"),
    ).toContainText("watching · 1/");
    await pageA.locator("main > button[aria-label^='Edit ']").click();
    await expect(modal.locator("[name=episodes]")).toHaveValue("1");
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
});
