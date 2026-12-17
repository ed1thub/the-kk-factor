// T2.19 S2-05: real Chromium rendering with a hostile synthetic API payload.
// No staging accounts, writes, provider calls or live content are used.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const base = "http://localhost:4173";
const id = "507f1f77bcf86cd799439013";
const guardianId = "technology/2026/dec/09/synthetic";
const safeUrl = "https://example.invalid/source";
const imageUrl = "https://example.invalid/test.png";
const payload = [
  '<p onclick="window.__t219Executed = true"><strong>Safe formatting</strong></p>',
  '<script>window.__t219Executed = true</script>',
  '<p><a href="javascript:window.__t219Executed=true">Unsafe link</a></p>',
  '<iframe srcdoc="<script>parent.__t219Executed=true</script>"></iframe>',
  '<img src="' + imageUrl + '" onerror="window.__t219Executed = true" alt="Synthetic image">',
  '<img src="http://example.invalid/insecure.png">',
  '<p><a href="' + safeUrl + '">Safe link</a></p>',
].join("");
const shared = {
  title: "Synthetic T2.19 article",
  summary: "Isolated browser fixture",
  publishedAt: "2026-12-10T00:00:00Z",
  imageUrl: null,
};

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const routePath of ["/article/" + id, "/guardian/" + guardianId]) {
      const external = routePath.startsWith("/guardian/");
      const page = await browser.newPage();
      await page.addInitScript(() => { window.__t219Executed = false; });
      await page.route("**/*", async route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort();
        if (url.pathname === "/api/articles/" + id) {
          return route.fulfill({ json: {
            ...shared, id, content: payload, author: "Synthetic author",
            category: { name: "Technology", slug: "technology" },
          } });
        }
        if (url.pathname === "/api/external-news/article") {
          return route.fulfill({ json: {
            article: { ...shared, id: guardianId, body: payload, byline: "Synthetic author", category: "technology", url: safeUrl },
            source: { name: "Synthetic source" },
          } });
        }
        if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: { error: "Unauthorized" } });
        if (url.pathname === "/api/articles") return route.fulfill({ json: { articles: [] } });
        if (url.pathname === "/api/weather") return route.fulfill({ status: 503, json: { error: "Unavailable" } });
        if (url.pathname.startsWith("/api/")) return route.fulfill({ json: [] });
        return route.continue();
      });

      await page.goto(base + routePath);
      await page.getByRole("heading", { name: shared.title, exact: true }).waitFor();
      const body = page.locator(".article-body");
      await body.getByText("Safe formatting", { exact: true }).waitFor();
      assert.equal(await body.locator("strong").textContent(), "Safe formatting");
      assert.equal(await body.locator("script, iframe, [onclick], [onerror], [onload], a[href^='javascript:']").count(), 0);
      assert.equal(await body.getByText("Unsafe link", { exact: true }).getAttribute("href"), null);
      assert.equal(await body.getByRole("link", { name: "Safe link", exact: true }).getAttribute("href"), safeUrl);
      await body.getByText("Safe formatting", { exact: true }).click();
      assert.equal(await page.evaluate(() => window.__t219Executed), false);
      assert.equal(await body.locator("img[src^='http:']").count(), 0);
      if (external) {
        assert.equal(await body.locator("img").count(), 1);
        assert.equal(await body.locator("img").getAttribute("src"), imageUrl);
      } else {
        assert.equal(await body.locator("img").count(), 0);
      }
      console.log("T2.19 real Chromium article rendering passed:", routePath);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
