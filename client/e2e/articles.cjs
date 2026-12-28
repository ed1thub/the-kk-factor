// T3.29 checks of the article list in the CMS, in Chromium against a mocked API.
// Run from client/: npm run build -w client, then npx vite preview --port 4173 --strictPort,
// then node e2e/articles.cjs (Playwright and axe-core installed). ARTICLES_SHOTS=<folder> also saves screenshots.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BASE = "http://localhost:4173";
const axeSource = fs.readFileSync(require.resolve("axe-core"), "utf8");
const id = (number) => String(number).padStart(24, "0");
const CATEGORIES = [{ id: id(91), name: "Sports", slug: "sports" }, { id: id(92), name: "Health", slug: "health" }];
const STATUSES = ["draft", "scheduled", "published", "unpublished"];
const PICTURE = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='48' height='36'/>";
// 24 articles: 6 in each status, 12 in each category.
const ARTICLES = Array.from({ length: 24 }, (_, index) => ({
  id: id(index + 1), title: `${index === 4 ? "Harbour stadium sells out for the final after a very long night" : `Story ${index + 1}`}`, summary: "Summary",
  status: STATUSES[index % 4], category: CATEGORIES[index < 12 ? 0 : 1], author: { id: id(80), name: "Ada Admin" },
  updatedAt: new Date(Date.now() - (index + 1) * 3600000).toISOString(), imageUrl: index % 2 ? null : PICTURE,
}));

async function open(browser, { url = "/admin/articles", width = 1280, articles = ARTICLES, failing = false } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(10000);
  page.asked = [];
  page.articles = articles;
  page.failing = failing;
  await page.route((address) => address.origin !== BASE && address.protocol !== "data:", (route) => route.abort());
  await page.route("**/api/**", (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname === "/api/auth/me") return route.fulfill({ json: { user: { id: "me", name: "Test Editor", role: "editor" } } });
    if (pathname === "/api/categories") return route.fulfill({ json: CATEGORIES });
    if (pathname === "/api/admin/summary") return route.fulfill({ status: 503, json: { error: "x" } }); // The menu then shows no numbers.
    if (pathname !== "/api/admin/articles") return route.fulfill({ json: [] });
    const { page: number, limit, status, ...filters } = Object.fromEntries(searchParams);
    page.asked.push(Object.fromEntries(searchParams));
    if (page.failing) return route.fulfill({ status: 500, json: { error: "x" } });
    const found = page.articles.filter(({ title, category }) =>
      title.toLowerCase().includes((filters.search ?? "").toLowerCase()) && (!filters.category || category.id === filters.category));
    const shown = found.filter((article) => !status || article.status === status);
    return route.fulfill({ json: {
      articles: shown.slice((number - 1) * limit, number * limit),
      counts: Object.fromEntries(STATUSES.map((name) => [name, found.filter((article) => article.status === name).length])),
      pagination: { page: Number(number), limit: Number(limit), total: shown.length, totalPages: Math.ceil(shown.length / limit) },
    } });
  });
  await page.goto(BASE + url);
  return page;
}

const status = (page, text) => page.locator("main [role=status]").filter({ hasText: text }).waitFor();
const tab = (page, name) => page.getByRole("tab", { name: new RegExp(`^${name}`) });
const search = (page) => page.getByRole("searchbox", { name: "Search by title or summary" });
const query = (page) => new URL(page.url()).search;

const checks = {
  async "tabs, category and search work together and stand in the address"(browser) {
    const page = await open(browser);
    await status(page, /^24 articles, page 1 of 2$/);
    assert.deepEqual(await page.getByRole("tab").allTextContents(), ["All24", "Drafts6", "Scheduled6", "Published6", "Unpublished6"]);
    await tab(page, "Drafts").click();
    await status(page, /^6 drafts$/);
    await page.getByLabel("Category").selectOption("Sports");
    await status(page, /^3 drafts in Sports$/);
    await search(page).fill("harbour");
    await status(page, /^1 draft in Sports matching "harbour"$/);
    assert.equal(query(page), `?status=draft&category=${id(91)}&search=harbour`);
    assert.deepEqual(page.asked.at(-1), { status: "draft", category: id(91), search: "harbour", page: "1", limit: "20" });
    assert.equal(await tab(page, "All").textContent(), "All1");
  },

  async "a pasted link opens the same list, and Back undoes one step at a time"(browser) {
    const page = await open(browser, { url: `/admin/articles?status=draft&category=${id(91)}&search=story` });
    await status(page, /^2 drafts in Sports matching "story"$/);
    assert.equal(await search(page).inputValue(), "story");
    assert.equal(await page.getByLabel("Category").inputValue(), id(91));
    assert.equal(await tab(page, "Drafts").getAttribute("aria-selected"), "true");
    await tab(page, "Published").click();
    await status(page, /^3 published articles in Sports/);
    await page.goBack();
    await status(page, /^2 drafts in Sports/);
    assert.equal(page.asked.length, 3);
    // The menu link starts again without filters.
    await page.getByRole("navigation", { name: "CMS" }).getByRole("link", { name: "Articles", exact: true }).click();
    await status(page, /^24 articles/);
    assert.equal(await search(page).inputValue(), "");
  },

  async "typing keeps its spaces, and Back leaves the whole search at once"(browser) {
    const page = await open(browser);
    await status(page, /^24 articles/);
    await search(page).pressSequentially("story ", { delay: 305 }); // several searches, still one step back
    await status(page, /matching "story"/);
    assert.equal(await search(page).inputValue(), "story ");
    await search(page).pressSequentially("1");
    await status(page, /matching "story 1"/);
    await page.goBack();
    await status(page, /^24 articles/);
    assert.equal(await search(page).inputValue(), "");
  },

  async "slow typing keeps every letter, and a tab chosen at once stays"(browser) {
    const page = await open(browser);
    await status(page, /^24 articles/);
    // Pauses close to the 300 ms wait: the list changes while the next letter is typed.
    for (const delay of [290, 300, 310]) {
      await search(page).fill("");
      await status(page, /^24 articles/);
      await search(page).pressSequentially("story one ", { delay });
      await status(page, /matching "story one"$/);
      assert.equal(await search(page).inputValue(), "story one ", `${delay} ms`);
    }
    await search(page).fill("story");
    await tab(page, "Published").click();
    await page.waitForTimeout(600);
    await status(page, /^\d+ published articles matching "story"/);
    assert.equal(await tab(page, "Published").getAttribute("aria-selected"), "true");
  },

  async "an address with wrong filters shows every article"(browser) {
    const page = await open(browser, { url: "/admin/articles?status=constructor&category=sports&page=0" });
    await status(page, /^24 articles/);
    assert.deepEqual(page.asked, [{ page: "1", limit: "20" }]);
  },

  async "pages work, and a page that no longer exists shows the last one"(browser) {
    const page = await open(browser);
    await page.getByRole("button", { name: "Next" }).click();
    await status(page, /^24 articles, page 2 of 2$/);
    await page.getByText("21 to 24 of 24").waitFor();
    assert.ok(await page.evaluate(() => document.activeElement.getAttribute("role") === "status"));
    const late = await open(browser, { url: "/admin/articles?page=9" });
    await status(late, /page 2 of 2$/);
    assert.equal(query(late), "?page=2");
  },

  async "a row opens the editor, and only a published article has a link to the website"(browser) {
    const page = await open(browser);
    await page.getByRole("table", { name: "Articles" }).waitFor();
    const row = (title) => page.getByRole("row").filter({ has: page.getByRole("link", { name: title, exact: true }) });
    assert.equal(await page.getByRole("link", { name: "Story 1", exact: true }).getAttribute("href"), `/admin/edit/${id(1)}`);
    assert.equal(await row("Story 1").getByRole("link").count(), 1);
    assert.equal(await page.getByRole("link", { name: "View Story 3 on the website" }).getAttribute("href"), `/article/${id(3)}`);
    assert.equal(await row("Story 1").locator("img").count(), 1);
    assert.equal(await row("Story 2").locator("img").count(), 0);
  },

  async "a failed list can be tried again, and an empty CMS leads to the editor"(browser) {
    const page = await open(browser, { failing: true });
    await page.getByRole("alert").filter({ hasText: "The articles could not be loaded." }).waitFor();
    page.failing = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await status(page, /^24 articles/);
    assert.equal(await page.getByRole("alert").count(), 0);
    const empty = await open(browser, { articles: [] });
    assert.equal(await empty.getByRole("link", { name: "Write the first one" }).getAttribute("href"), "/admin/edit");
  },

  async "layouts and axe"(browser) {
    for (const width of [320, 360, 768, 1280]) {
      const page = await open(browser, { width });
      await status(page, /^24 articles/);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 0, `${width} px: scrolls sideways by ${overflow} px`);
      await page.evaluate(axeSource);
      const found = await page.evaluate(async () => (await window.axe.run(document)).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`));
      assert.deepEqual(found, [], `${width} px: axe`);
      // The last tab can be reached although the bar is wider than a phone.
      await tab(page, "Unpublished").click();
      await status(page, /^6 unpublished articles$/);
      if (process.env.ARTICLES_SHOTS) await page.screenshot({ path: path.join(process.env.ARTICLES_SHOTS, `articles-${width}.png`) });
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
