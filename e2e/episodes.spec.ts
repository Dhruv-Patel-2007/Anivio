import { expect, test } from "@playwright/test";
import sample from "../src/modules/metadata/sample.json";

test("local account tracks known and unknown totals across detail and list views", async ({
  page,
}) => {
  const known = sample.find((a) => a.episodes && a.episodes > 1)!;
  const ongoing = sample.find((a) => !a.episodes)!;
  await page.route("https://**/*", (route) => route.abort());
  await page.goto("/auth/signin");
  const login = page.getByText("Try a local account");
  await expect(login).toBeVisible();
  await login.click();
  const username = "tracker" + Date.now();
  await page.locator("[name=title]").fill(username);
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText(username);
  for (const anime of [known, ongoing]) {
    const path = "/anime/" + anime.id;
    await page.goto(path + "?episodePage=1");
    await expect(page.locator(".detail aside .missing-art")).toBeVisible();
    await expect(page.locator("#episodes a.row")).toHaveCount(
      anime.episodes ?? 0,
    );
    const edit = page.locator(".detail > div > button[aria-label^='Edit ']");
    await page.locator(".detail > div > button[aria-label^='Save ']").click();
    await edit.click();
    const modal = page.getByRole("dialog");
    const progress = modal.locator("[name=episodes]");
    if (anime.episodes) {
      await progress.fill(String(anime.episodes + 1));
      expect(await progress.evaluate((el) => el.matches(":invalid"))).toBe(
        true,
      );
    }
    const n = anime.episodes ? 1 : 101;
    await progress.fill(String(n));
    await modal.locator("[name=status]").selectOption("watching");
    await modal.locator("[name=score]").fill("8");
    await modal.getByText("Save changes").click();
    await expect(edit).toContainText("watching · " + n + "/");
    await page.reload();
    await expect(page.getByText("My rating · 8/10")).toBeVisible();
    if (anime.episodes) {
      await page.locator("#episodes a.row").first().click();
      await expect(
        page.locator("main > button[aria-label^='Edit ']"),
      ).toContainText("watching · 1/");
      await page.getByText("Next episode").click();
      await expect(page).toHaveURL(path + "/episodes/2");
      await page.getByText("All episodes").click();
      await expect(page.locator("#episodes a.row").first()).toContainText(
        "Watched",
      );
    }
    await page.goto("/u/" + username + "/watchlist?view=list");
    const row = page
      .locator(".row")
      .filter({ has: page.locator('a[href="' + path + '"]') });
    await expect(row).toContainText("8/10");
    await row.getByRole("button").click();
    await modal.getByText("+1 episode").click();
    await expect(row).toContainText("watching · " + (n + 1) + "/");
    await row.getByRole("button").click();
    await modal.getByText("Remove from watchlist").click();
    await expect(row).toHaveCount(0);
  }
});
