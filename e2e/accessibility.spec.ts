import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("catalogue and discussions meet automated WCAG AA checks", async ({
  page,
}) => {
  for (const url of ["/", "/feed", "/communities", "/auth/signin", "/top"]) {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await expect(page.locator("main h1")).toBeVisible();
    const report = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    const failures = report.violations.map((v) => [
      v.id,
      v.nodes[0].target,
      v.nodes[0].failureSummary,
    ]);
    expect.soft(failures, url).toEqual([]);
  }
});
