import { expect, test } from "@playwright/test";

test("moderation routes return HTTP 404 for unauthorized users and operational endpoints enforce contracts", async ({
  page,
  request,
}) => {
  await page.route("https://**/*", (route) => route.abort());

  // Unauthenticated /mod and /mod/log return real HTTP 404.
  expect((await page.goto("/mod"))?.status()).toBe(404);
  expect((await page.goto("/mod/log"))?.status()).toBe(404);

  // Operational endpoints fail closed and disable caching.
  const cronPost = await request.post("/api/cron/daily");
  expect(cronPost.status()).toBe(403);
  expect(cronPost.headers()["cache-control"]).toBe("no-store");
  const cronGet = await request.get("/api/cron/daily");
  expect(cronGet.status()).toBe(403);

  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(health.headers()["cache-control"]).toBe("no-store");
  const healthBody = await health.json();
  expect(healthBody.database).toBe(true);

  // Policy pages and sitemap render cleanly.
  for (const route of ["/about", "/guidelines", "/terms", "/privacy"]) {
    expect((await page.goto(route))?.status()).toBe(200);
  }
  const map = await request.get("/sitemap.xml");
  expect(map.status()).toBe(200);
  expect(await map.text()).toContain("/privacy");
  const robotsTxt = await request.get("/robots.txt");
  expect(robotsTxt.status()).toBe(200);
  const robotsBody = await robotsTxt.text();
  expect(robotsBody).toContain("Disallow: /mod");
  expect(robotsBody).toContain("Disallow: /c/*/submit");
  expect(robotsBody).toContain("/sitemap.xml");
  const icon = await request.get("/icon.svg");
  expect(icon.status()).toBe(200);
  expect(icon.headers()["content-type"]).toContain("image/svg+xml");

  // Regular signed-in user still receives real HTTP 404 on /mod and /mod/log,
  // can load /notifications cleanly, and /c/anime/submit sets noindex.
  await page.goto("/auth/signin");
  await page.getByText("Try a local account").click();
  const username = "safe" + Date.now();
  await page.locator("[name=title]").fill(username);
  await page.getByText("Continue", { exact: true }).click();
  await expect(page.locator("header")).toContainText(username);
  expect((await page.goto("/mod"))?.status()).toBe(404);
  expect((await page.goto("/mod/log"))?.status()).toBe(404);
  expect((await page.goto("/notifications"))?.status()).toBe(200);
  await page.goto("/c/anime/submit");
  expect(
    await page.locator('meta[name="robots"]').first().getAttribute("content"),
  ).toContain("noindex");
});
