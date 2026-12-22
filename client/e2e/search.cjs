// T2.14 keyword search checks in Chromium against a mocked API.
// Run from client/: npm run build -w client, then npx vite preview --port 4173 --strictPort,
// then node e2e/search.cjs (Playwright and axe-core installed). SEARCH_SHOTS=<folder> also saves screenshots.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BASE = "http://localhost:4173";
const axeSource = fs.readFileSync(require.resolve("axe-core"), "utf8");

const portal = (n) => ({
  id: `p${n}`, title: `Budget story ${n}`, summary: "What the budget changes.", content: "<p>Text</p>", imageUrl: null,
  category: { id: "c1", name: "Business", slug: "business" }, author: "News Editor",
  publishedAt: new Date(Date.UTC(2026, 11, 20) - n * 60000).toISOString(), isBreaking: false,
});
const guardian = {
  id: "business/budget", category: "business", title: "Budget night explained", summary: "The main points.",
  byline: "Jane Reporter", imageUrl: null, url: "https://www.theguardian.com/business/budget", publishedAt: "2026-12-21T00:00:00Z",
};

// `searches` collects every search the page sends; `down` lists the sources that fail.
async function open(browser, { width = 1280, at = "/", stories = 2, down = [] } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  page.searches = [];
  await page.route((url) => url.origin !== BASE, (route) => route.abort());
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get("q");
    if (q) {
      page.searches.push(url);
      if (down.includes(url.pathname)) return route.fulfill({ status: 503, json: { error: "x" } });
    }
    const found = q && q !== "unicorn";
    if (url.pathname === "/api/articles") return route.fulfill({ json: { articles: found ? Array.from({ length: stories }, (_, n) => portal(n)) : [], pagination: {} } });
    if (url.pathname === "/api/external-news") return route.fulfill({ json: { items: found ? [guardian] : [], updatedAt: null } });
    if (url.pathname.includes("/stations")) return route.fulfill({ json: { items: [] } });
    if (url.pathname === "/api/weather" || url.pathname === "/api/markets") return route.fulfill({ status: 503, json: { error: "x" } });
    return route.fulfill({ status: url.pathname.includes("/auth/") ? 401 : 200, json: [] });
  });
  await page.goto(BASE + at);
  return page;
}

const siteSearch = (page) => page.getByRole("search", { name: "Site" });
const searchForm = (page) => page.getByRole("search", { name: "News" });
const status = (page, text) => page.locator(".search-page [role=status]").filter({ hasText: text }).waitFor({ timeout: 5000 });

const checks = {
  async "the header search box has no ring around it when used"(browser) {
    const page = await open(browser);
    const box = siteSearch(page).getByRole("searchbox");
    const style = () => box.evaluate((element) => [getComputedStyle(element).outlineStyle, getComputedStyle(element).borderTopColor]);
    const [, before] = await style();
    await box.click();
    const [outline, after] = await style();
    assert.equal(outline, "none");
    assert.notEqual(after, before, "the thin border still shows keyboard users where they are");
    await page.close();
  },

  async "search from the header with the keyboard"(browser) {
    const page = await open(browser);
    await siteSearch(page).getByRole("searchbox", { name: "Search news" }).fill("  budget ");
    await page.keyboard.press("Enter");
    await page.waitForURL("**/search?q=budget");
    await status(page, '3 stories for "budget"');
    assert.equal(await searchForm(page).getByLabel("Keywords").inputValue(), "budget");
    // Newest first across both sources.
    assert.deepEqual(await page.locator(".article-grid h3").allTextContents(), ["Budget night explained", "Budget story 0", "Budget story 1"]);
    assert.equal(await page.locator(".article-grid a").first().getAttribute("href"), "/guardian/business/budget");
  },

  async "filters combine, stay in the address and survive a reload (TC-09-02)"(browser) {
    const page = await open(browser, { at: "/search?q=budget" });
    await status(page, "3 stories");
    page.searches.length = 0;
    await searchForm(page).getByLabel("Category").selectOption("Business");
    await searchForm(page).getByLabel("Published").selectOption("Last 7 days");
    await searchForm(page).getByRole("button", { name: "Search" }).click();
    await page.waitForURL("**/search?q=budget&category=business&days=7");
    await status(page, "3 stories");
    assert.equal(page.searches.length, 2);
    for (const { searchParams } of page.searches) {
      assert.deepEqual([searchParams.get("q"), searchParams.get("category"), searchParams.get("days")], ["budget", "business", "7"]);
    }
    await page.reload();
    await status(page, "3 stories");
    assert.equal(await searchForm(page).getByLabel("Category").inputValue(), "business");
    assert.equal(await searchForm(page).getByLabel("Published").inputValue(), "7");
    await page.goBack();
    await page.waitForURL("**/search?q=budget");
    assert.equal(await searchForm(page).getByLabel("Category").inputValue(), "");
  },

  async "clear messages when there is nothing to show"(browser) {
    const page = await open(browser, { at: "/search" });
    await status(page, "Type a word to search the news");
    assert.equal(page.searches.length, 0);
    await searchForm(page).getByLabel("Keywords").fill("unicorn");
    await page.keyboard.press("Enter");
    await status(page, 'No stories found for "unicorn"');
    await searchForm(page).getByLabel("Keywords").fill("???");
    await page.keyboard.press("Enter");
    await status(page, "at least one letter or number");
  },

  async "a failed source is reported, never shown as no results"(browser) {
    const one = await open(browser, { at: "/search?q=unicorn", down: ["/api/external-news"] });
    await status(one, "Some stories could not be searched");
    const both = await open(browser, { at: "/search?q=budget", down: ["/api/external-news", "/api/articles"] });
    await both.getByRole("alert").filter({ hasText: "Search is not available right now" }).waitFor();
    assert.equal(await both.locator(".search-page [role=status]").textContent(), "");
  },

  async "a long list says that it was cut"(browser) {
    const page = await open(browser, { at: "/search?q=budget", stories: 50 });
    await status(page, 'Newest 50 stories for "budget"');
    assert.equal(await page.locator(".article-grid article").count(), 50);
  },

  async "layouts and axe"(browser) {
    for (const width of [320, 360, 768, 1280]) {
      const page = await open(browser, { width, at: "/search?q=budget" });
      await status(page, "3 stories");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 0, `${width} px: scrolls sideways by ${overflow} px`);
      const small = await page.locator('[role=search] :is(input, select, button)').evaluateAll((all) =>
        all.map((e) => [e.name || e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.width < 24 || r.height < 24).map(([name]) => name));
      assert.deepEqual(small, [], `${width} px: controls smaller than 24 px`);
      // Wide enough for "Search news" beside its button.
      const box = await siteSearch(page).boundingBox();
      assert.ok(box.width >= 160, `${width} px: the header search is ${box.width} px wide`);
      await page.evaluate(axeSource);
      const found = await page.evaluate(async () => (await window.axe.run(document)).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`));
      assert.deepEqual(found, [], `${width} px: axe`);
      if (process.env.SEARCH_SHOTS) await page.screenshot({ path: path.join(process.env.SEARCH_SHOTS, `search-${width}.png`) });
      await page.close();
    }
  },
};

(async () => {
  const browser = await chromium.launch({ headless: true });
  let failed = 0;
  // Each check opens its own pages, so they can run together.
  await Promise.all(Object.entries(checks).map(async ([name, check]) => {
    try {
      await check(browser);
      console.log(`pass  ${name}`);
    } catch (error) {
      failed += 1;
      console.log(`FAIL  ${name}\n${error.message}`);
    }
  }));
  await browser.close();
  process.exitCode = failed ? 1 : 0;
})();
