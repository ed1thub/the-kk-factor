// T2.23 top stories: swipe with a finger or a mouse, dots and links, in Chromium against a mocked API.
// Run from client/: npm run build -w client, then npx vite preview --port 4173 --strictPort,
// then node e2e/home.cjs (Playwright installed).
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const BASE = "http://localhost:4173";
const FEEDS = ["health", "technology", "world"]; // one top story each

async function open(browser, options) {
  const page = await browser.newPage({ reducedMotion: "reduce", ...options });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.host !== "localhost:4173") return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: { error: "Unauthorized" } });
    if (url.pathname === "/api/articles") return route.fulfill({ json: { articles: [] } });
    if (url.pathname.startsWith("/api/radio/")) return route.fulfill({ json: { items: [] } });
    if (url.pathname === "/api/external-news") {
      const category = url.searchParams.get("category");
      const at = FEEDS.indexOf(category);
      const items = at < 0 ? [] : [{
        id: `${category}/story`, title: `Top ${at + 1}`, summary: "Summary text", byline: "Reporter",
        imageUrl: null, category, publishedAt: `2026-12-22T0${9 - at}:00:00Z`,
      }];
      return route.fulfill({ json: { source: "The Guardian", items, updatedAt: null } });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto(BASE);
  const box = page.locator(".top-stories");
  await box.waitFor();
  return {
    page,
    shows: (n) => box.locator(`.top-stories-dot:nth-child(${n})[aria-current="true"]`).waitFor({ timeout: 2000 }),
    dot: (n) => box.getByRole("button", { name: `Show story ${n}` }).click(),
    // Middle of the picture, on screen.
    middle: async () => {
      await box.locator(".image-frame").scrollIntoViewIfNeeded();
      const r = await box.locator(".image-frame").boundingBox();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    },
  };
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    // Finger, through the browser's own touch input, so touch-action and page scrolling are real.
    {
      const { page, shows, dot, middle } = await open(browser, { viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
      const cdp = await page.context().newCDPSession(page);
      const swipe = async (dx, dy) => {
        const { x, y } = await middle();
        const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
        await touch("touchStart", [{ x, y }]);
        for (let i = 1; i <= 6; i += 1) await touch("touchMove", [{ x: x + (dx * i) / 6, y: y + (dy * i) / 6 }]);
        await touch("touchEnd", []);
      };
      await shows(1);
      await swipe(-120, 10);
      await shows(2); // one swipe, one story
      await swipe(120, 10);
      await shows(1);
      await swipe(120, 0);
      await shows(3); // wraps round
      const before = await page.evaluate(() => scrollY);
      await swipe(15, -120);
      await page.waitForFunction((y) => scrollY > y, before); // up and down still scrolls the page
      await shows(3);
      await dot(2);
      await shows(2);
      assert.equal(page.url(), `${BASE}/`, "a swipe never opens the story");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll");
      const { x, y } = await middle();
      await page.touchscreen.tap(x, y);
      await page.waitForURL("**/guardian/technology/story"); // a tap still does
      await page.close();
    }

    // Mouse: drag left and right; a drag never opens the story, a click does.
    {
      const { page, shows, middle } = await open(browser, { viewport: { width: 1280, height: 800 } });
      const drag = async (dx, steps) => {
        const { x, y } = await middle();
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y, { steps });
        await page.mouse.up();
      };
      await shows(1);
      await drag(-120, 6);
      await shows(2);
      await drag(120, 1); // a flick: one single move
      await shows(1);
      await page.waitForTimeout(200);
      assert.equal(page.url(), `${BASE}/`, "a drag never opens the story");
      const { x, y } = await middle();
      await page.mouse.click(x, y);
      await page.waitForURL("**/guardian/health/story");
      await page.close();
    }
    console.log("Home checks passed: finger swipe both ways, wrap, page scroll, dots, tap; mouse drag, flick, click");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
