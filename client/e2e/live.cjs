// T3.28 live updates checks in Chromium against a mocked API.
// Run from client/: npm run build -w client, then npx vite preview --port 4173 --strictPort,
// then node e2e/live.cjs (Playwright and axe-core installed). LIVE_SHOTS=<folder> also saves screenshots,
// and LIVE_BROWSER=firefox or webkit uses another browser.
const playwright = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BASE = "http://localhost:4173";
const axeSource = fs.readFileSync(require.resolve("axe-core"), "utf8");
const at = (minute) => new Date(Date.UTC(2026, 11, 27, 10, minute)).toISOString();
const ARTICLES = [{ id: "a1", title: "Storm warning issued" }, { id: "a2", title: "Trains stop" }];

const makeStory = (fields) => ({
  id: "s1", title: "Storm crosses the coast", status: "active", article: null,
  createdAt: at(0), updatedAt: at(0), closedAt: null, lastUpdateAt: null, ...fields,
});

// answer(request) may return a Playwright fulfil object, or "abort", to replace the normal answer.
async function open(browser, { width = 1280, role = "editor", url = "/admin/live/s1", updates = 1, pages = 1, answer } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(10000);
  const stories = [makeStory(), makeStory({ id: "s2", title: "Election night", status: "closed", closedAt: at(5) })];
  const feed = Array.from({ length: updates }, (_, index) => ({
    id: `u${String(index).padStart(3, "0")}`, storyId: "s1", body: `<p>Update number ${index}</p>`, author: "Ada Admin", createdAt: at(index % 60),
  }));
  page.stories = stories;
  page.feed = feed;
  page.sent = [];
  page.lists = [];
  page.addUpdate = (body) => feed.push({ id: `u${String(feed.length).padStart(3, "0")}`, storyId: "s1", body, author: "Test Editor", createdAt: at(30) });
  await page.route((address) => address.origin !== BASE, (route) => route.abort());
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    const method = request.method();
    if (pathname === "/api/auth/me") return route.fulfill({ json: { user: { id: "me", name: "Test Editor", role } } });
    if (pathname.includes("live-stories") && method !== "GET") page.sent.push([method, pathname, request.postDataJSON()]);
    const special = answer?.({ method, pathname, searchParams, page });
    if (special === "abort") return route.abort();
    if (special) return route.fulfill(special);
    if (pathname === "/api/admin/summary") return route.fulfill({ status: 503, json: { error: "x" } }); // The CMS menu then shows no numbers (T3.29).
    if (pathname === "/api/admin/articles") {
      assert.equal(searchParams.get("status"), "published");
      return route.fulfill({ json: { articles: ARTICLES } });
    }
    if (pathname === "/api/live-stories") {
      page.lists.push(Object.fromEntries(searchParams));
      const status = searchParams.get("status");
      const found = stories.filter((story) => !status || story.status === status);
      return route.fulfill({ json: { stories: found, pagination: { page: Number(searchParams.get("page")), limit: 20, total: found.length, totalPages: pages } } });
    }
    if (pathname === "/api/admin/live-stories" && method === "POST") {
      const { title, article } = request.postDataJSON();
      const story = makeStory({ id: "s3", title, article: ARTICLES.find(({ id }) => id === article) ?? null });
      stories.unshift(story);
      return route.fulfill({ status: 201, json: story });
    }
    const [, id, tail] = pathname.match(/live-stories\/([^/]+)(\/updates)?$/) ?? [];
    const story = stories.find((item) => item.id === id);
    if (id && !story) return route.fulfill({ status: 404, json: { error: "Not found" } });
    if (tail && method === "GET") {
      const before = searchParams.get("before");
      const found = id === "s1" ? feed.filter((update) => !before || update.id < before).toReversed() : [];
      return route.fulfill({ json: { updates: found.slice(0, 20), hasMore: found.length > 20 } });
    }
    if (tail) {
      page.addUpdate(request.postDataJSON().body);
      return route.fulfill({ status: 201, json: feed.at(-1) });
    }
    if (method === "PATCH") {
      const { updatedAt, article, ...fields } = request.postDataJSON();
      if (updatedAt !== story.updatedAt) return route.fulfill({ status: 409, json: { error: "x" } });
      Object.assign(story, fields, { updatedAt: new Date(Date.parse(story.updatedAt) + 1000).toISOString() });
      if (article !== undefined) story.article = ARTICLES.find((item) => item.id === article) ?? null;
      story.closedAt = story.status === "closed" ? at(40) : null;
      return route.fulfill({ json: story });
    }
    if (id) return route.fulfill({ json: story });
    return route.fulfill({ json: [] });
  });
  await page.goto(BASE + url);
  return page;
}

const status = (page, text) => page.locator("main [role=status]").filter({ hasText: text }).waitFor({ timeout: 5000 });
const alert = (page, text) => page.getByRole("alert").filter({ hasText: text }).waitFor({ timeout: 5000 });
const button = (page, name) => page.getByRole("button", { name, exact: true });
const box = (page) => page.getByLabel("Update", { exact: true });
const feedItems = (page) => page.locator(".cms-update");

const checks = {
  async "an Editor opens a story from the menu and posts the first update"(browser) {
    const page = await open(browser, { url: "/admin" });
    await page.getByRole("navigation", { name: "CMS" }).getByRole("link", { name: "Live updates" }).click();
    await status(page, "1 active story");
    await button(page, "New live story").click();
    await page.getByLabel("Title").fill("Fire near the harbour");
    await page.getByLabel(/Linked article/).selectOption("Storm warning issued");
    await button(page, "Open story").click();
    await page.getByRole("heading", { level: 1, name: "Fire near the harbour" }).waitFor();
    assert.equal(new URL(page.url()).pathname, "/admin/live/s3");
    await page.getByRole("link", { name: "Storm warning issued" }).waitFor();
    await page.getByText("No updates yet.").waitFor();
    assert.deepEqual(page.sent, [["POST", "/api/admin/live-stories", { title: "Fire near the harbour", article: "a1" }]]);
  },

  async "an update is posted as typed and the box is emptied"(browser) {
    const page = await open(browser);
    await page.getByText("cannot be changed or deleted").waitFor();
    await box(page).fill("Wind < 60 & falling\nRoads open\n\nMore soon <img src=x onerror=alert(1)>");
    page.addUpdate("<p>From a colleague</p>");
    await button(page, "Post update").click();
    await status(page, "Update posted.");
    assert.equal(await box(page).inputValue(), "");
    assert.deepEqual(page.sent, [["POST", "/api/admin/live-stories/s1/updates",
      { body: "<p>Wind &lt; 60 &amp; falling<br>Roads open</p><p>More soon &lt;img src=x onerror=alert(1)&gt;</p>" }]]);
    await feedItems(page).filter({ hasText: "From a colleague" }).waitFor();
    assert.match(await feedItems(page).first().innerText(), /^Wind < 60 & falling\nRoads open\s+More soon <img src=x onerror=alert\(1\)>$/);
  },

  async "a harmful update from the API is cleaned before display"(browser) {
    const page = await open(browser, { updates: 0, answer: ({ method, pathname }) => method === "GET" && pathname.endsWith("/updates") && {
      json: { updates: [{ id: "u1", storyId: "s1", body: "<p>Safe<img src=x onerror=\"window.hit=1\"></p><script>window.hit=1</script>", author: "A", createdAt: at(1) }], hasMore: false },
    } });
    await feedItems(page).filter({ hasText: "Safe" }).waitFor();
    assert.equal(await page.locator(".cms-update img, .cms-update script").count(), 0);
    assert.equal(await page.evaluate(() => window.hit), undefined);
  },

  async "empty and too long updates are not sent"(browser) {
    const page = await open(browser);
    await box(page).fill("  \n ");
    await button(page, "Post update").click();
    await alert(page, "Write the update first.");
    await box(page).fill("x".repeat(1994));
    await button(page, "Post update").click();
    await alert(page, "too long: 2001 of 2000");
    assert.equal(page.sent.length, 0);
    await box(page).fill("x".repeat(1993));
    await button(page, "Post update").click();
    await status(page, "Update posted.");
  },

  async "two quick clicks post one update"(browser) {
    const page = await open(browser);
    await box(page).fill("Once only");
    await button(page, "Post update").evaluate((element) => { element.click(); element.click(); });
    await status(page, "Update posted.");
    assert.equal(page.sent.length, 1);
  },

  async "a lost answer keeps the text and shows whether the update was saved"(browser) {
    const page = await open(browser, { answer: ({ method, page: current }) => {
      if (method !== "POST") return undefined;
      current.addUpdate("<p>Saved after all</p>");
      return "abort";
    } });
    await box(page).fill("Saved after all");
    await button(page, "Post update").click();
    await alert(page, "Check in the list below");
    await feedItems(page).filter({ hasText: "Saved after all" }).waitFor();
    assert.equal(await box(page).inputValue(), "Saved after all");
  },

  async "a story closed by a colleague takes no update, and the text is kept"(browser) {
    const page = await open(browser, { answer: ({ method, page: current }) => {
      if (method !== "POST") return undefined;
      Object.assign(current.stories[0], { status: "closed", closedAt: at(9), updatedAt: at(9) });
      return { status: 409, json: { error: "x" } };
    } });
    await box(page).fill("Too late");
    await button(page, "Post update").click();
    await alert(page, "This story was closed");
    await page.getByText("Closed", { exact: true }).waitFor();
    assert.equal(await box(page).inputValue(), "Too late");
    assert.equal(await button(page, "Post update").count(), 0);
    await button(page, "Reopen story").click();
    await status(page, "Story reopened.");
    assert.equal(await box(page).inputValue(), "Too late");
    await button(page, "Post update").waitFor();
  },

  async "a story is closed and reopened"(browser) {
    const page = await open(browser);
    await button(page, "Close story").click();
    await status(page, "Story closed.");
    await page.getByText("Reopen it to post an update").waitFor();
    assert.equal(await box(page).count(), 0);
    await button(page, "Reopen story").click();
    await status(page, "Story reopened.");
    await box(page).waitFor();
    assert.deepEqual(page.sent.map(([, , body]) => body), [
      { status: "closed", updatedAt: at(0) }, { status: "active", updatedAt: "2026-12-27T10:00:01.000Z" },
    ]);
  },

  async "an edit that meets a colleague's change keeps both"(browser) {
    const page = await open(browser);
    await button(page, "Edit details").click();
    await button(page, "Save changes").click();
    await alert(page, "Nothing has changed.");
    await page.getByLabel(/Linked article/).selectOption("Trains stop");
    Object.assign(page.stories[0], { title: "Storm moves inland", updatedAt: at(8) });
    await button(page, "Save changes").click();
    await alert(page, "Someone else changed this story");
    assert.equal(await page.getByLabel("Title").inputValue(), "Storm moves inland");
    await button(page, "Save changes").click();
    await status(page, "Changes saved.");
    await page.getByRole("heading", { level: 1, name: "Storm moves inland" }).waitFor();
    assert.deepEqual(page.sent.at(-1)[2], { article: "a2", updatedAt: at(8) });
    assert.equal(page.stories[0].title, "Storm moves inland");
  },

  async "earlier updates are added below and get the focus"(browser) {
    const page = await open(browser, { updates: 25 });
    await feedItems(page).first().waitFor();
    assert.equal(await feedItems(page).count(), 20);
    await button(page, "Show earlier updates").click();
    await feedItems(page).filter({ hasText: /^Update number 0$/ }).waitFor();
    assert.equal(await feedItems(page).count(), 25);
    assert.match(await page.evaluate(() => document.activeElement.innerText), /Update number 4/);
    assert.equal(await button(page, "Show earlier updates").count(), 0);
  },

  async "leaving with unposted text asks first"(browser) {
    const page = await open(browser);
    await box(page).fill("Half a sentence");
    await page.getByRole("link", { name: "Back to live updates" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Leave without saving?" });
    await dialog.getByRole("button", { name: "Keep editing" }).click();
    assert.equal(await box(page).inputValue(), "Half a sentence");
    await page.getByRole("link", { name: "Back to live updates" }).click();
    await dialog.getByRole("button", { name: "Leave" }).click();
    await status(page, "1 active story");
  },

  async "the list filters, pages and can be tried again"(browser) {
    let broken = true;
    const page = await open(browser, { url: "/admin/live", pages: 2, answer: ({ pathname }) => broken && pathname === "/api/live-stories" && { status: 500, json: {} } });
    await alert(page, "could not be loaded");
    broken = false;
    await button(page, "Try again").click();
    await page.getByRole("link", { name: "Storm crosses the coast" }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Election night" }).count(), 0);
    await button(page, "Next").click();
    await status(page, "page 2 of 2");
    await page.getByRole("tab", { name: "Closed" }).click();
    await page.getByRole("link", { name: "Election night" }).waitFor();
    await page.getByRole("tab", { name: "All" }).click();
    await status(page, "2 stories");
    assert.deepEqual(page.lists, [
      { page: "1", limit: "20", status: "active" }, { page: "2", limit: "20", status: "active" },
      { page: "1", limit: "20", status: "closed" }, { page: "1", limit: "20" },
    ]);
  },

  async "a missing story and a failed load are told apart"(browser) {
    const missing = await open(browser, { url: "/admin/live/nope" });
    await alert(missing, "does not exist");
    let broken = true;
    const failed = await open(browser, { answer: ({ pathname }) => broken && pathname.endsWith("/updates") && { status: 500, json: {} } });
    await alert(failed, "could not be loaded");
    broken = false;
    await button(failed, "Try again").click();
    await feedItems(failed).first().waitFor();
  },

  async "a Reader sees neither page"(browser) {
    for (const url of ["/admin/live", "/admin/live/s1"]) {
      const page = await open(browser, { role: "reader", url });
      await page.getByRole("heading", { name: "403 - Access forbidden" }).waitFor();
      assert.equal(page.lists.length + page.sent.length, 0);
    }
  },

  async "layouts and axe"(browser) {
    for (const width of [320, 360, 768, 1280]) {
      for (const [name, url, opener] of [["list", "/admin/live", "New live story"], ["story", "/admin/live/s1", "Edit details"]]) {
        const page = await open(browser, { width, url, updates: 3 });
        const check = async (part) => {
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          assert.ok(overflow <= 0, `${part} ${width} px: scrolls sideways by ${overflow} px`);
          await page.evaluate(axeSource);
          const found = await page.evaluate(async () => (await window.axe.run(document)).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`));
          assert.deepEqual(found, [], `${part} ${width} px: axe`);
          if (process.env.LIVE_SHOTS) await page.screenshot({ path: path.join(process.env.LIVE_SHOTS, `live-${part}-${width}.png`), fullPage: true });
        };
        if (name === "story") {
          await button(page, "Post update").click();
          await alert(page, "Write the update first.");
        } else await page.getByRole("link", { name: "Storm crosses the coast" }).waitFor();
        await check(name);
        await button(page, opener).click();
        await page.getByLabel("Title").waitFor();
        await page.waitForTimeout(250); // the window has faded in, so its contrast can be measured
        await check(`${name}-window`);
        await page.close();
      }
    }
  },
};

(async () => {
  const browser = await playwright[process.env.LIVE_BROWSER || "chromium"].launch({ headless: true });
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
