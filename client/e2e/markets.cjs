// T2.24 markets panel checks in Chromium against a mocked API and a stand-in for the TradingView widget.
// Run from client/: npm run build -w client, then npx vite preview --port 4173 --strictPort,
// then node e2e/markets.cjs (Playwright and axe-core installed). MARKETS_SHOTS=<folder> also saves screenshots.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BASE = "http://localhost:4173";
const axeSource = fs.readFileSync(require.resolve("axe-core"), "utf8");
const source = { name: "Test Bank", url: "https://bank.test/" };
const row = (symbol, name, values) => {
  const points = values.map((value, index) => ({ date: `2026-12-${String(10 + index)}`, value }));
  const [before, value] = values.slice(-2);
  const common = { id: symbol, symbol, name, source, stale: false, points };
  if (!values.length) return { ...common, value: null, change: null, changePercent: null, asOf: null };
  return { ...common, value, change: value - before, changePercent: ((value - before) / before) * 100, asOf: points.at(-1).date };
};
const groups = {
  fx: [row("EURUSD", "EURO", [1.05, 1.06, 1.0707]), row("USDJPY", "YEN", [163, 162]), row("GBPUSD", "POUND", [1.2, 1.2]), row("USDCHF", "SWISS FRANC", []), row("USD", "BROAD $ INDEX", [125, 126])],
  rates: [row("US10Y", "U.S. 10 YR", [5, 5.02]), row("DE10Y", "GERMANY 10 YR", [3, 3.31]), row("GB10Y", "U.K. 10 YR", [5, 4.9]), row("AU10Y", "AUSTRALIA 10 YR", [4.6, 4.6]), row("JP10Y", "JAPAN 10 YR", [2.7, 2.744])],
};

async function open(browser, { width = 1280, down = false } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  page.widgets = [];
  await page.route((url) => url.origin !== BASE, (request) => {
    const url = new URL(request.request().url());
    if (url.host !== "www.tradingview-widget.com") return request.abort();
    page.widgets.push(url);
    return request.fulfill({ contentType: "text/html", body: "<!doctype html><html lang='en'><title>Widget</title><main><h1>Widget</h1></main></html>" });
  });
  await page.route("**/api/**", (request) => {
    const url = new URL(request.request().url());
    if (url.pathname === "/api/markets") {
      if (down) return request.fulfill({ status: 503, json: { error: "x" } });
      const group = url.searchParams.get("group");
      return request.fulfill({ json: { group, rows: groups[group] } });
    }
    if (url.pathname === "/api/articles") return request.fulfill({ json: { articles: [] } });
    if (url.pathname === "/api/weather") return request.fulfill({ status: 503, json: { error: "x" } });
    if (url.pathname === "/api/external-news") return request.fulfill({ json: { items: [{ id: "g1", title: "Test headline", category: "world", publishedAt: "2026-12-18T00:00:00Z", imageUrl: null }] } });
    if (url.pathname.includes("/stations")) return request.fulfill({ json: { items: [] } });
    return request.fulfill({ status: url.pathname.includes("/auth/") ? 401 : 200, json: [] });
  });
  await page.goto(BASE);
  const panel = page.getByRole("region", { name: "Today’s Markets" });
  await panel.scrollIntoViewIfNeeded();
  return { page, panel, tab: (name) => panel.getByRole("tab", { name, exact: true }) };
}

const checks = {
  async "index tabs show their own symbols"(browser) {
    const { page, panel, tab } = await open(browser);
    for (const [name, symbol] of [["US", "FOREXCOM:DJI"], ["EUROPE", "XETR:DAX"], ["ASIA", "INDEX:NKY"]]) {
      await tab(name).click();
      const frame = panel.locator("iframe:visible");
      assert.equal(await frame.getAttribute("title"), `${name} market indexes from TradingView`);
      assert.ok(decodeURIComponent(await frame.getAttribute("src")).includes(symbol));
      await frame.contentFrame().getByRole("heading", { name: "Widget" }).waitFor();
    }
    await tab("FX").click();
    assert.equal(await panel.locator("iframe:visible").count(), 0);
    await page.close();
  },
  async "all three index tabs load ahead and only once"(browser) {
    const { page, panel, tab } = await open(browser);
    await page.waitForFunction(() => document.querySelectorAll("#markets iframe").length === 3);
    for (let wait = 0; wait < 40 && page.widgets.length < 3; wait += 1) await page.waitForTimeout(50);
    assert.equal(page.widgets.length, 3, "all three loaded without a click");
    assert.equal(await panel.locator("iframe:visible").count(), 1, "only the open tab shows");
    for (const name of ["ASIA", "FX", "EUROPE", "US"]) await tab(name).click();
    await page.waitForTimeout(300);
    assert.equal(page.widgets.length, 3, "switching tabs loads nothing again");
    await page.close();
  },
  async "the TradingView logo keeps its link, but the mouse does not reach it, so its label never slides out"(browser) {
    const { page, panel } = await open(browser);
    const box = await panel.locator("iframe:visible").boundingBox();
    const href = await page.evaluate(([x, y]) => document.elementFromPoint(x, y).href, [box.x + box.width - 18, box.y + box.height - 18]);
    assert.equal(href, "https://www.tradingview.com/");
    await page.close();
  },
  async "rows, chart and ranges"(browser) {
    const { page, panel, tab } = await open(browser);
    await tab("FX").click();
    const rows = panel.locator(".markets-row");
    await rows.first().waitFor();
    assert.deepEqual(await rows.evaluateAll((nodes) => nodes.map((node) => node.innerText.split(/\s+/).join(" "))), [
      "EURUSDE End of day, figure from 12 Dec 2026 1.0707 EURO +0.0107 +1.01%",
      "USDJPYE End of day, figure from 11 Dec 2026 162.00 YEN \u22121.00 \u22120.61%",
      "GBPUSDE End of day, figure from 11 Dec 2026 1.2000 POUND 0.0000 0.00%",
      "USDCHF -- SWISS FRANC Not available",
      "USDE End of day, figure from 11 Dec 2026 126.00 BROAD $ INDEX +1.00 +0.80%",
    ]);
    assert.equal(await rows.first().getAttribute("aria-pressed"), "true");
    const chart = () => panel.getByRole("img").getAttribute("aria-label");
    assert.equal(await chart(), "EURO, 3M: 1.0500 on 10 Dec 2026, 1.0707 on 12 Dec 2026");
    assert.deepEqual(await panel.getByRole("group", { name: "Chart range" }).getByRole("button").allTextContents(), ["1M", "3M", "1Y", "5Y", "All"]);
    await panel.getByRole("button", { name: "1Y", exact: true }).click();
    await rows.nth(1).click();
    assert.match(await chart(), /^YEN, 1Y/);
    await rows.nth(3).click();
    await panel.getByText("SWISS FRANC is not available.").waitFor();
    await page.close();
  },
  async "the E and the dot explain themselves in a pop-up, by mouse and by keyboard"(browser) {
    await Promise.all([360, 1009, 1280].map(async (width) => {
      const { page, panel, tab } = await open(browser, { width });
      await tab("FX").click();
      const row = panel.locator(".markets-row").first();
      await row.waitFor();
      const shown = () => panel.locator(".markets-tip:visible").allTextContents();
      assert.deepEqual(await shown(), []);
      const marks = row.locator(".markets-mark");
      for (const [index, text] of [[0, "End of Day"], [1, "Figure from 12 Dec 2026"]]) {
        await marks.nth(index).hover();
        assert.deepEqual(await shown(), [text]);
        const box = await panel.locator(".markets-tip:visible").boundingBox();
        const mark = await marks.nth(index).boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width, `pop-up on screen at ${width}`);
        assert.ok(box.y + box.height <= mark.y + 8, "pop-up above its mark");
      }
      await page.keyboard.press("Escape");
      assert.deepEqual(await shown(), [], "Escape closes it");
      await marks.nth(0).hover();
      assert.deepEqual(await shown(), ["End of Day"], "it opens again");
      await page.mouse.move(1, 1);
      await panel.getByRole("button", { name: "All", exact: true }).focus();
      await page.keyboard.press("Tab");
      assert.deepEqual(await shown(), ["End of Day", "Figure from 12 Dec 2026"], "both show for the row in keyboard focus");
      assert.equal(await panel.locator(".markets-row").nth(3).locator(".markets-mark").count(), 0, "none without a figure");
      await page.close();
    }));
  },
  async "FX and RATES have the measurements of the TradingView tabs"(browser) {
    // Measured in the ASIA widget at 1280 px on 22/12/2026, from the top left corner of its frame.
    const { page, panel, tab } = await open(browser);
    const frame = await panel.locator("iframe:visible").boundingBox();
    for (const name of ["FX", "RATES"]) {
      await tab(name).click();
      await panel.locator(".markets-row").first().waitFor();
      const at = await panel.evaluate((node, origin) => {
        const box = (selector) => { const b = node.querySelector(selector).getBoundingClientRect(); return { left: b.left - origin.x, right: origin.width - (b.right - origin.x), top: b.top - origin.y, height: b.height }; };
        const size = (selector) => getComputedStyle(node.querySelector(selector)).fontSize;
        const rows = [...node.querySelectorAll(".markets-row")].map((r) => r.getBoundingClientRect().top - origin.y);
        return { body: node.querySelector("[role=tabpanel]").getBoundingClientRect().height, symbol: box(".markets-symbol"), value: box(".markets-value"), name: box(".markets-name"), change: box(".markets-change"), ranges: box(".markets-ranges button"), rows, sizes: [".markets-symbol", ".markets-value", ".markets-name", ".markets-change", ".markets-ranges button"].map(size) };
      }, frame);
      const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) <= 2, `${name} ${label}: ${actual}, TradingView ${expected}`);
      assert.deepEqual(at.sizes, ["16px", "16px", "13px", "13px", "14px"]);
      near(at.body, 480, "height");
      near(at.symbol.left, 24, "symbol left"); near(at.symbol.top, 187, "symbol top");
      near(at.name.left, 24, "name left"); near(at.name.top, 211, "name top");
      near(at.value.right, 17, "value right"); near(at.change.right, 17, "change right");
      near(at.ranges.top, 139, "range buttons top");
      at.rows.slice(1).forEach((top, index) => near(top - at.rows[index], 60, "row height"));
    }
    await page.close();
  },
  async "keyboard only"(browser) {
    const { page, panel, tab } = await open(browser);
    const focused = (name) => tab(name).evaluate((node) => node === document.activeElement && node.getAttribute("aria-selected") === "true");
    await tab("US").focus();
    await page.keyboard.press("ArrowLeft");
    assert.ok(await focused("RATES"), "left from the first tab goes to the last");
    await page.keyboard.press("ArrowRight");
    assert.ok(await focused("US"));
    await page.keyboard.press("End");
    assert.ok(await focused("RATES"));
    await panel.locator(".markets-row").first().waitFor();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    assert.equal(await panel.getByRole("button", { name: "1M", exact: true }).getAttribute("aria-pressed"), "true");
    for (let step = 0; step < 6; step += 1) await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    assert.equal(await panel.locator(".markets-row").nth(1).getAttribute("aria-pressed"), "true");
    assert.notEqual(await panel.locator(".markets-row").nth(1).evaluate((node) => getComputedStyle(node).outlineStyle), "none");
    await page.close();
  },
  async "provider down"(browser) {
    const { page, panel, tab } = await open(browser, { down: true });
    await tab("RATES").click();
    await panel.getByText("Market data is unavailable right now.").waitFor();
    await tab("US").click();
    await panel.locator("iframe:visible").waitFor();
    await page.close();
  },
  async "the credits are centred on the page, line by line"(browser) {
    await Promise.all([360, 768, 920, 1009, 1280].map(async (width) => {
      const { page } = await open(browser, { width });
      const off = await page.evaluate(() => {
        const texts = document.createTreeWalker(document.querySelector(".site-credits"), NodeFilter.SHOW_TEXT);
        const rects = [];
        while (texts.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(texts.currentNode);
          rects.push(...range.getClientRects());
        }
        const lines = new Map(); // text boxes of one line share a rounded middle
        for (const rect of rects) {
          if (!rect.width) continue;
          const middle = (rect.top + rect.bottom) / 2;
          const key = [...lines.keys()].find((known) => Math.abs(known - middle) < 6) ?? middle;
          const line = lines.get(key) ?? { left: Infinity, right: 0 };
          lines.set(key, { left: Math.min(line.left, rect.left), right: Math.max(line.right, rect.right) });
        }
        return [...lines.values()].map(({ left, right }) => Math.round((left + right) / 2 - document.documentElement.clientWidth / 2));
      });
      assert.ok(off.length >= 2 && off.every((distance) => Math.abs(distance) <= 2), `at ${width}: ${off}`);
      await page.close();
    }));
    const { page } = await open(browser);
    assert.match(await page.locator(".market-credits").textContent(), /^Markets by TradingView, ECB, Deutsche Bundesbank, /);
    await page.close();
  },
  async "the footer keeps its name and tagline in place, with the credits between them"(browser) {
    // Positions measured on main before the market credits were added: [width, left, right, top].
    for (const [width, left, right, top] of [[1009, 50, 959, 28], [1280, 64, 1216, 28]]) {
      const { page } = await open(browser, { width });
      const place = await page.evaluate(() => {
        const box = (selector) => document.querySelector(`.site-footer ${selector}`).getBoundingClientRect();
        const start = document.querySelector(".site-footer").getBoundingClientRect().top;
        const [name, line, credits] = [box("> strong"), box("> span"), box(".site-credits")];
        return { left: name.left, right: line.right, nameTop: name.top - start, lineTop: line.top - start, between: credits.left > name.right && credits.right < line.left, creditsHeight: credits.height };
      });
      assert.deepEqual([place.left, place.right, place.nameTop, place.lineTop].map(Math.round), [left, right, top, top], `footer at ${width}`);
      assert.ok(place.between, `credits between them at ${width}`);
      assert.ok(place.creditsHeight <= 56, `credits in two lines at ${width}: ${place.creditsHeight} px`);
      await page.close();
    }
  },
  async "on a phone the market credits wrap between names, in even lines"(browser) {
    await Promise.all([320, 360, 390].map(async (width) => {
      const { page } = await open(browser, { width });
      const { split, tops, widths } = await page.evaluate(() => {
        const credits = document.querySelector(".market-credits");
        const texts = document.createTreeWalker(credits, NodeFilter.SHOW_TEXT);
        const letters = [];
        while (texts.nextNode()) {
          for (let at = 0; at < texts.currentNode.length; at += 1) {
            const range = document.createRange();
            range.setStart(texts.currentNode, at);
            range.setEnd(texts.currentNode, at + 1);
            const box = range.getBoundingClientRect();
            letters.push({ text: range.toString().replace(/\s/, " "), top: Math.round(box.top), left: box.left, right: box.right });
          }
        }
        const all = letters.map((letter) => letter.text).join("");
        const names = ["Deutsche Bundesbank", "US Fed", "US Treasury", "Bank of England (OGL v3.0)", "RBA (CC BY 4.0)", "Japan MOF"];
        const lineOf = (from, length) => new Set(letters.slice(from, from + length).filter((l) => l.text !== " ").map((l) => l.top));
        const lines = [...Map.groupBy(letters.filter((l) => l.text !== " "), (l) => l.top)];
        return {
          split: names.filter((name) => all.indexOf(name) < 0 || lineOf(all.indexOf(name), name.length).size > 1),
          tops: lines.map(([top]) => top),
          widths: lines.map(([, line]) => Math.max(...line.map((l) => l.right)) - Math.min(...line.map((l) => l.left))),
        };
      });
      assert.deepEqual(split, [], `names split over two lines at ${width}`);
      const steps = tops.slice(1).map((top, index) => top - tops[index]);
      assert.ok(steps.every((step) => Math.abs(step - 24) <= 1), `line spacing at ${width}: ${steps}`);
      assert.ok(Math.min(...widths) >= Math.max(...widths) / 2, `no short last line at ${width}: ${widths.map(Math.round)}`);
      await page.close();
    }));
  },
  async "layouts and axe"(browser) {
    await Promise.all([360, 768, 1009, 1280].map(async (width) => {
      const { page, panel, tab } = await open(browser, { width });
      for (const name of ["US", "FX", "RATES"]) {
        await tab(name).click();
        await panel.locator(name === "US" ? "iframe:visible" : ".markets-row").first().waitFor();
        await page.evaluate(axeSource);
        const found = await page.evaluate(async () => (await window.axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
        })).violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(", ")}`));
        assert.deepEqual(found, [], `${name} at ${width}`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no sideways scroll at ${width}`);
        const cut = await panel.locator(".markets-row, .markets-row > :not(.visually-hidden), .markets-tabs").evaluateAll((nodes) => nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent));
        assert.deepEqual(cut, [], `nothing cut off, ${name} at ${width}`);
        const overlap = await panel.locator(".markets-row").evaluateAll((rows) => rows.filter((row) => {
          const box = (selector) => row.querySelector(selector)?.getBoundingClientRect();
          return box(".markets-symbol").right > box(".markets-value").left || box(".markets-name").right > (box(".markets-change")?.left ?? Infinity);
        }).map((row) => row.textContent));
        assert.deepEqual(overlap, [], `names clear of the figures, ${name} at ${width}`);
        if (process.env.MARKETS_SHOTS) await panel.screenshot({ path: path.join(process.env.MARKETS_SHOTS, `t2.24-${name.toLowerCase()}-${width}.png`) });
      }
      await page.close();
    }));
  },
};

(async () => {
  const browser = await chromium.launch();
  try {
    for (const [name, check] of Object.entries(checks)) {
      await check(browser);
      console.log(`ok: ${name}`);
    }
    console.log("Markets browser checks passed");
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
