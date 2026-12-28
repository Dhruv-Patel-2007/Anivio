import { test, expect, type Page } from "@playwright/test";

async function login(page: Page, name: string) {
  await page.goto("/auth/signin", { waitUntil: "domcontentloaded" });
  await page.getByText("Try a local account").click();
  await page.locator("[name=title]").fill(name);
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText(name);
}

test("expired sign-in rolls back an optimistic join in the directory", async ({
  page,
}) => {
  await login(page, "expired" + Date.now());
  await page.goto("/communities");
  const join = page.getByRole("button", { name: "Join Anime", exact: true });
  await expect(join).toBeVisible();
  const row = page.locator(".community-card").filter({ has: join });
  const count = await row.locator("[aria-live]").innerText();
  await page.context().clearCookies();
  await join.click();
  await expect(row.getByRole("alert")).toContainText(
    "Couldn’t update membership",
  );
  await expect(join).toBeEnabled();
  await expect(row.locator("[aria-live]")).toHaveText(count);
});

test("owner manages a separate member only in their community", async ({
  page,
  browser,
}) => {
  test.setTimeout(240000);
  const member = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  try {
    const stamp = Date.now(),
      slug = "group" + stamp,
      name = "reader" + stamp;
    await login(page, "leader" + stamp);
    await page.goto("/c/create");
    await page.locator("[name=slug]").fill(slug);
    await page.locator("[name=title]").fill("Test club");
    await page.locator("textarea").fill("Membership checks");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByText("Owner", { exact: true })).toBeVisible();
    await expect(page.getByText("1 member", { exact: true })).toBeVisible();
    await member.goto("/c/" + slug);
    await expect(member.getByText("Sign in to join")).toBeVisible();
    await login(member, name);
    await member.goto("/c/" + slug);
    await expect(member.getByText("Create post →")).toHaveCount(0);
    await member.getByRole("button", { name: "Join Test club" }).click();
    await expect(member.getByText("Create post →")).toBeVisible();
    await member.reload();
    await expect(member.getByText("2 members", { exact: true })).toBeVisible();
    await expect(member.getByText("Manage moderators")).toHaveCount(0);
    await page.reload();
    await page.getByText("Manage moderators").click();
    const assign = async (role: string) => {
      await page.getByLabel("Member username").fill(name);
      await page.getByLabel("Community role").selectOption(role);
      await page.getByRole("button", { name: "Save role" }).click();
      await expect(
        page.getByText(
          role === "moderator"
            ? "Moderator appointed."
            : "Moderator returned to member.",
        ),
      ).toBeVisible();
    };
    await assign("moderator");
    await member.reload();
    await expect(member.getByText("Moderator", { exact: true })).toBeVisible();
    await expect(member.getByText("Manage moderators")).toHaveCount(0);
    await member.goto("/c/anime");
    await expect(
      member.getByRole("button", { name: "Lock", exact: true }),
    ).toHaveCount(0);
    await expect(
      member.getByRole("button", { name: "Join Anime" }),
    ).toBeVisible();
    await assign("member");
    await member.goto("/c/" + slug);
    await member.getByRole("button", { name: "Leave Test club" }).click();
    await expect(
      member.getByRole("button", { name: "Join Test club" }),
    ).toBeEnabled();
    await expect(member.getByText("Create post →")).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("1 member", { exact: true })).toBeVisible();
    await expect(page.getByText("Owner", { exact: true })).toBeVisible();
  } finally {
    await member.close();
  }
});
