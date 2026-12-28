// Light and dark theme, header, category page and home loading checks in Chromium against a mocked API.
// Run from client/: npm run build -w client, then npx vite preview --port 4173 --strictPort,
// then node e2e/theme.cjs (Playwright and axe-core installed). THEME_SHOTS=<folder> also saves screenshots.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BASE = "http://localhost:4173";
const SHOTS = process.env.THEME_SHOTS;
const axeSource = fs.readFileSync(require.resolve("axe-core"), "utf8");
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#3b82f6"/></svg>';
const id = (n) => String(n).padStart(24, "0");
const stories = (category) => [1, 2, 3].map((n) => ({
  id: `${category}/story-${n}`, title: `${category} headline ${n}`, summary: `Summary ${n}`, byline: "Test Reporter",
  category, publishedAt: `2026-12-2${n}T00:00:00Z`, imageUrl: "https://img.test/a.svg",
}));
const track = {
  id: id(1), title: "First Song", artist: "Test Artist", durationSeconds: 60, audioUrl: "https://audio.test/1",
  licence: { name: "CC BY 4.0", sourceUrl: "https://licence.test/", attribution: "First Song by Test Artist." },
};
const station = {
  id: "00000000-0000-4000-8000-000000000001", name: "Test FM", streamUrl: "https://stream.test/1", proxyStreamUrl: null,
  homepage: null, favicon: null, countryCode: "AU", tags: ["jazz"], hls: false,
};
const file = {
  id: id(2), originalName: "photo.png", kind: "image", contentType: "image/png", sizeBytes: 1000, altText: "Photo",
  uploadedBy: id(9), createdAt: "2026-12-19T00:00:00Z", updatedAt: "2026-12-19T00:00:00Z", url: "data:image/png;base64,broken",
};
const pagination = { page: 1, limit: 20, total: 0, totalPages: 0 };

async function open(browser, route, { width = 1280, theme = null, role = null, hold = null } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.setDefaultTimeout(10000);
  page.logs = [];
  page.on("console", (message) => { if (message.type() === "log") page.logs.push(message.text()); });
  page.on("pageerror", (error) => page.logs.push(error.message));
  await page.clock.setFixedTime(new Date("2026-09-30T12:00:00")); // the longest date
  if (theme) await page.addInitScript((value) => { localStorage.setItem("kk-theme", value); }, theme);
  await page.route("**/*", async (request) => {
    const url = new URL(request.request().url());
    const { pathname } = url;
    const json = (body, status = 200) => request.fulfill({ status, json: body });
    if (url.host === "img.test") return request.fulfill({ contentType: "image/svg+xml", body: PICTURE });
    if (url.host === "www.tradingview-widget.com") {
      return request.fulfill({ contentType: "text/html", body: "<!doctype html><html lang='en'><title>Widget</title><main><h1>Widget</h1></main></html>" });
    }
    if (url.host !== "localhost:4173") return request.abort();
    if (!pathname.startsWith("/api/")) return request.continue();
    if (pathname === "/api/auth/me" && role) return json({ user: { id: id(9), name: "Test User", email: "test@example.com", role } });
    if (pathname.startsWith("/api/auth/")) return json({ error: "Unauthorized" }, 401);
    if (pathname === "/api/articles") return json({ articles: [], pagination });
    if (pathname === "/api/external-news") {
      await hold;
      const category = url.searchParams.get("category");
      return json({ source: "The Guardian", items: stories(category ?? "world"), updatedAt: null });
    }
    if (pathname === "/api/admin/summary") return json({ error: "x" }, 503); // The CMS menu then shows no numbers (T3.29).
    if (pathname === "/api/weather") return json({ temperatureC: 22, weatherCode: 0, isDay: true, source: "Open-Meteo" });
    if (pathname === "/api/tracks") return json([track]);
    if (pathname.startsWith("/api/radio/")) return json({ items: [station] });
    if (pathname === "/api/media") return json({ media: [file], counts: { image: 1, audio: 0 }, pagination: { ...pagination, total: 1, totalPages: 1 } });
    return json([]);
  });
  await page.goto(BASE + route);
  return page;
}

// Half-faded text has too little contrast for axe, so every fade ends first. Loading and turning shapes never end.
async function scan(page, label, part = null) {
  await page.evaluate(() => Promise.allSettled(document.getAnimations()
    .filter((a) => a.playState === "running" && a.effect.getTiming().iterations !== Infinity).map((a) => a.finished)));
  await page.evaluate(axeSource);
  const found = await page.evaluate(async (selector) => (await window.axe.run(selector ?? document, {
    runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
  })).violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(", ")}`), part);
  assert.deepEqual(found, [], label);
}

const theme = (page) => page.evaluate(() => document.documentElement.dataset.theme ?? null);
const paper = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const DARK = "rgb(25, 25, 25)";
const LIGHT = "rgb(250, 249, 246)";
const shot = (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `theme-${name}.png`) });

const checks = {
  async "the button switches, saves and reloads the theme, with no fade and no log lines"(browser) {
    const page = await open(browser, "/");
    const button = page.getByRole("button", { name: "Dark mode" });
    const frame = page.locator(".markets-widget").first();
    await frame.waitFor();
    assert.deepEqual([await theme(page), await paper(page), await button.getAttribute("aria-pressed")], ["light", LIGHT, "false"]);
    assert.ok(decodeURIComponent(await frame.getAttribute("src")).includes('"colorTheme":"light"'));
    await button.click();
    assert.deepEqual([await theme(page), await paper(page), await button.getAttribute("aria-pressed")], ["dark", DARK, "true"]);
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).animationName), "none");
    await page.waitForFunction(() => decodeURIComponent(document.querySelector(".markets-widget").src).includes('"colorTheme":"dark"'));
    await page.reload();
    await button.waitFor();
    assert.equal(await paper(page), DARK);
    assert.deepEqual(page.logs, []);
    await page.close();
  },

  async "signed in, Appearance in the account menu expands to the two themes"(browser) {
    for (const [role, width] of [["reader", 360], ["admin", 1280]]) {
      const page = await open(browser, "/", { role, width });
      const avatar = page.getByRole("button", { name: /account menu/ });
      const row = page.getByRole("button", { name: "Appearance" });
      const dark = page.getByRole("button", { name: "Dark", exact: true });
      const light = page.getByRole("button", { name: "Light", exact: true });
      await avatar.click();
      assert.equal(await page.locator(".theme-toggle").count(), 0, "no second button in the header");
      assert.deepEqual([await row.getAttribute("aria-expanded"), await dark.count()], ["false", 0]);
      if (role === "admin") {
        const cms = await page.getByRole("link", { name: /^Content manager/ }).boundingBox();
        assert.ok((await row.boundingBox()).y < cms.y, "above Content manager");
      }

      // Every frame of the opening counts: how many there were, and the longest one.
      const frames = await row.evaluate((node) => new Promise((resolve) => {
        const times = [];
        const tick = (now) => { times.push(now); if (now - times[0] < 260) requestAnimationFrame(tick); else resolve(times); };
        node.click();
        requestAnimationFrame(tick);
      }));
      const longest = Math.max(...frames.slice(1).map((time, n) => time - frames[n]));
      if (SHOTS) console.log(`      ${width}: ${frames.length - 1} frames in 260 ms, longest ${longest.toFixed(1)} ms`);

      const name = dark.locator(".appearance-name");
      const shown = () => name.evaluate(async (node) => {
        await Promise.allSettled(node.getAnimations().map((a) => a.finished));
        return getComputedStyle(node).opacity;
      });
      await page.mouse.move(5, 500);
      assert.equal(await shown(), "0");
      await dark.hover();
      assert.equal(await shown(), "1", "the name pops up on hover");
      const [text, label] = [await name.boundingBox(), await row.boundingBox()];
      assert.ok(text.y >= label.y + label.height, "the name does not cover the Appearance row");
      await shot(page, `appearance-light-${width}`);
      await scan(page, `Appearance light at ${width}`, ".account");

      await dark.click();
      assert.deepEqual([await theme(page), await dark.getAttribute("aria-pressed"), await light.getAttribute("aria-pressed")],
        ["dark", "true", "false"]);
      await light.hover();
      await scan(page, `Appearance dark at ${width}`, ".account");
      await shot(page, `appearance-dark-${width}`);
      await page.reload();
      await avatar.click();
      assert.deepEqual([await paper(page), await row.getAttribute("aria-expanded")], [DARK, "false"]);

      // Keyboard: closed options are skipped by Tab; open ones are reached and used.
      await row.focus();
      await page.keyboard.press("Tab");
      assert.notEqual(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Dark");
      await row.focus();
      await page.keyboard.press("Enter");
      await light.waitFor();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      assert.equal(await theme(page), "light");
      await page.close();
    }
  },

  async "the CMS stays light, also when it is opened from a dark page"(browser) {
    const page = await open(browser, "/", { theme: "dark", role: "admin" });
    await page.getByRole("button", { name: /account menu/ }).click();
    await page.getByRole("link", { name: /^Content manager/ }).click();
    await page.getByRole("heading", { name: /^Good (morning|afternoon|evening), Test$/ }).waitFor();
    assert.deepEqual([await theme(page), await paper(page)], [null, LIGHT]);
    for (const [name, heading] of [["Media library", "Media library"], ["Articles", "Articles"], ["New article", "New article"]]) {
      await page.getByRole("navigation", { name: "CMS" }).getByRole("link", { name, exact: true }).click();
      await page.getByRole("heading", { name: heading, level: 1 }).waitFor();
      await scan(page, `${name} from a dark page`);
    }
    await page.getByRole("link", { name: "Back to website" }).click();
    await page.getByRole("button", { name: /account menu/ }).waitFor();
    assert.equal(await paper(page), DARK);
    await page.close();
  },

  async "the header fits, and nothing scrolls sideways beside a visible scrollbar"(browser) {
    for (const width of [360, 651, 700, 768, 1280, 1600]) {
      const page = await open(browser, "/category/sports", { width });
      await page.getByText("Melbourne").waitFor();
      await page.getByRole("link", { name: "Log in" }).waitFor();
      const at = await page.evaluate(() => {
        const box = (selector) => document.querySelector(selector).getBoundingClientRect();
        return {
          gap: box(".listen-live").left - box(".today").right,
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          scrollbar: innerWidth - document.documentElement.clientWidth,
          fullWidth: box(".site-header").width === document.documentElement.clientWidth,
          clear: [".menu-trigger", ".header-search", ".brand-title"].every((selector) => {
            const a = box(selector); const b = box(".theme-toggle");
            return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
          }),
        };
      });
      assert.ok(at.scrollbar > 0, "the scrollbar takes space in this check");
      assert.ok(at.gap >= 4, `room between the date and Radio at ${width} (${at.gap})`);
      assert.equal(at.sideways, 0, `no sideways scroll at ${width}`);
      assert.ok(at.fullWidth, `header as wide as the page at ${width}`);
      assert.ok(at.clear, `the theme button covers nothing at ${width}`);
      await shot(page, `header-${width}`);
      await page.close();
    }
  },

  async "the category bar still sticks, and the paper texture is behind the content"(browser) {
    const page = await open(browser, "/category/sports", { width: 360 });
    await page.getByRole("heading", { name: "sports headline 2" }).waitFor();
    await page.evaluate(() => scrollTo({ top: 600, behavior: "instant" }));
    assert.equal(await page.evaluate(() => document.querySelector(".category-nav").getBoundingClientRect().top), 0);
    assert.equal(await page.evaluate(() => getComputedStyle(document.body, "::before").zIndex), "-1");
    await page.close();
  },

  async "the featured story keeps its summary and byline, and its picture opens it"(browser) {
    for (const width of [360, 800, 1280]) {
      const page = await open(browser, "/category/sports", { width });
      const hero = page.locator(".category-hero");
      await hero.getByText("Summary 3").waitFor();
      await hero.getByText("By Test Reporter").waitFor();
      // Long text makes the row taller than the picture; the picture must not grow past its column.
      await hero.locator(".story-summary").evaluate((node) => { node.textContent = "A long summary of the story. ".repeat(12); });
      const [column, picture] = [await hero.boundingBox(), await hero.locator(".category-hero-image").boundingBox()];
      assert.ok(picture.x + picture.width <= column.x + column.width + 1, `picture inside the page column at ${width}`);
      assert.equal(await hero.getByRole("link").count(), 1, "one link for keyboards and screen readers");
      assert.equal(await page.locator(".article-grid article").count(), 2, "the featured story is not repeated");
      await shot(page, `category-${width}`);
      await hero.locator("img").click();
      await page.waitForURL("**/guardian/sports/story-3");
      await page.close();
    }
  },

  async "home shows placeholders while it loads; category names are links and headings keep their order"(browser) {
    let release;
    const page = await open(browser, "/", { hold: new Promise((resolve) => { release = resolve; }) });
    await page.getByRole("status").filter({ hasText: "Loading news..." }).waitFor();
    assert.ok(await page.locator(".sk-block").count() > 10);
    await scan(page, "loading");
    await shot(page, "loading");
    release();
    const showcase = page.getByRole("region", { name: "Latest by category" });
    await showcase.getByRole("heading", { level: 3 }).first().waitFor();
    assert.equal(await page.locator(".sk-block").count(), 0);
    assert.equal(await showcase.locator("h4").count(), 0);
    await showcase.getByRole("heading", { name: "Sports" }).getByRole("link").click();
    await page.waitForURL("**/category/sports");
    await page.close();
  },

  async "no accessibility violations in either theme"(browser) {
    const routes = [["/", ".showcase-featured"], ["/category/sports", ".category-hero-image"], ["/music", ".music-pick"],
      ["/radio", ".station-tile, .radio-hero"], ["/login", ".auth-card"], ["/register", ".auth-card"]];
    for (const mode of ["light", "dark"]) {
      for (const width of [360, 1280]) {
        await Promise.all(routes.map(async ([route, ready]) => {
          const page = await open(browser, route, { width, theme: mode });
          await page.locator(ready).first().waitFor();
          await scan(page, `${route} ${mode} at ${width}`);
          await shot(page, `${route.replaceAll("/", "") || "home"}-${mode}-${width}`);
          await page.close();
        }));
      }
    }
  },
};

(async () => {
  // Playwright hides scrollbars by default; here they must take their real space.
  const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ["--hide-scrollbars"] });
  try {
    for (const [name, check] of Object.entries(checks)) {
      await check(browser);
      console.log("pass ", name);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
