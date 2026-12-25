import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("catalogue and discussions meet automated WCAG AA checks", async ({
  page,
}) => {
  for (const url of [
    "/",
    "/feed",
    "/communities",
    "/auth/signin",
    "/top",
    "/season",
  ]) {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await expect(page.locator("main h1")).toBeVisible();
    const report = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    const failures = report.violations.map((v) => [
      v.id,
      v.nodes[0].target,
      v.nodes[0].failureSummary,
    ]);
    expect.soft(failures, url).toEqual([]);
  }
});

test("skip navigation and search suggestions work by keyboard", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/search/anime?*", (route) =>
    route.fulfill({
      json: [
        { id: 1, title: "Cowboy Bebop", image: "" },
        { id: 21, title: "One Piece", image: "" },
      ],
    }),
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("article .save").first()).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(page.getByText("Skip to content")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  const input = page.getByRole("combobox", { name: "Search", exact: true });
  await input.fill("o");
  await expect(input).toHaveAttribute("aria-expanded", "true");
  await input.press("ArrowUp");
  const last = page.getByRole("option", { name: "One Piece" });
  await expect(last).toHaveAttribute("aria-selected", "true");
  await expect(input).toHaveAttribute(
    "aria-activedescendant",
    (await last.getAttribute("id"))!,
  );
  await input.press("ArrowDown");
  await expect(
    page.getByRole("option", { name: "Cowboy Bebop" }),
  ).toHaveAttribute("aria-selected", "true");
  await input.press("Escape");
  await expect(input).toHaveAttribute("aria-expanded", "false");
  await expect(input).toBeFocused();
});
