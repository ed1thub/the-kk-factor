// T2.02 radio page checks in Chromium against a mocked API and mocked streams.
// Run from client/: npm run build -w client, then npx vite preview --port 4173 --strictPort,
// then node e2e/radio.cjs (Playwright installed). RADIO_SHOTS=<folder> also saves screenshots at 360, 768 and 1280 px.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");

const BASE = "http://localhost:4173";

// Silent 8 kHz mono WAV, so the <audio> element really plays. A live stream never ends, so the normal
// one outlasts the checks; a one-second one stands for a stream that drops.
function silentWav(seconds = 120) {
  const data = Buffer.alloc(8000 * seconds, 128);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVE", 8);
  head.write("fmt ", 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24); head.writeUInt32LE(8000, 28); head.writeUInt16LE(1, 32); head.writeUInt16LE(8, 34);
  head.write("data", 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const station = (n, name, extra = {}) => ({
  id: id(n), name,
  streamUrl: `https://stream.test/${n}`, streamUpgraded: false, proxyStreamUrl: null,
  homepage: "https://station.test", favicon: null, countryCode: "AU", tags: ["jazz"],
  codec: "MP3", bitrate: 128, hls: false, lastCheckOk: true, ...extra,
});
// The first featured station is HLS, so the hero must be the second one.
const featured = [
  { ...station(10, "Featured HLS", { hls: true }), featuredOrder: 1 },
  { ...station(1, "Featured Jazz"), featuredOrder: 2 },
];
// Five featured: hero, two side cards and two more that open the grid.
const manyFeatured = [
  ...featured,
  { ...station(30, "Featured Three"), featuredOrder: 3 },
  { ...station(31, "Featured Four"), featuredOrder: 4 },
  { ...station(32, "Featured Five"), featuredOrder: 5 },
];
const popular = [
  // A homepage that is not http(s) must never become a link.
  station(2, "Popular News", { tags: ["news"], homepage: "javascript:alert(1)" }),
  // Its upgraded https address fails, so the player must move on to the proxy.
  station(3, "Upgraded FM", { streamUpgraded: true, proxyStreamUrl: "/api/radio/stream/3" }),
  station(4, "Dead FM", { streamUrl: null, proxyStreamUrl: "/api/radio/stream/4" }),
  station(5, "HLS FM", { hls: true }),
  station(6, "Slow A"),
  station(7, "Quick B"),
  station(8, "Flaky FM"), // every connection drops after a second
  station(9, "Drops Once"), // the first connection drops, the next one holds
  station(11, "Silent FM", { proxyStreamUrl: "/api/radio/stream/11" }), // accepts, then sends nothing
];
const world = [
  station(20, "Aussie World", { countryCode: "AU" }),
  station(21, "Yankee World", { countryCode: "US" }),
  station(22, "London World", { countryCode: "GB" }),
];

// Now-playing answers per station; Slow A answers late so a quick switch can be tested.
const titles = { 1: "Fleetwood Mac - Dreams", 2: null, 6: "Old Song A", 7: "New Song B" };

// A station button by its name. The button's accessible name is its visible text (name and tag line).
const stationButton = (page, name, scope = page) =>
  scope.getByRole("button").filter({ has: page.locator("strong").getByText(name, { exact: true }) });

function mockApi(page, state) {
  const wav = { contentType: "audio/wav", body: silentWav() };
  const dropped = { contentType: "audio/wav", body: silentWav(1) };
  return Promise.all([
    page.route("https://stream.test/**", route => {
      const n = Number(new URL(route.request().url()).pathname.slice(1));
      const first = !state.streams.includes(n);
      state.streams.push(n);
      if (n === 3) return route.fulfill({ status: 404 });
      if (n === 11) return undefined; // never answered
      return route.fulfill(n === 8 || (n === 9 && first) ? dropped : wav);
    }),
    page.route("**/api/**", async route => {
      const request = route.request();
      const url = new URL(request.url());
      const nowPlaying = url.pathname.match(/^\/api\/radio\/stations\/([^/]+)\/now-playing$/);
      if (nowPlaying) {
        const n = Number(nowPlaying[1].slice(-12));
        state.nowPlaying.push(n);
        if (!(n in titles)) return route.fulfill({ status: 404, json: { error: "Station not found" } });
        if (n === 6) { state.slowAsked = true; await new Promise(r => setTimeout(r, 500)); }
        return route.fulfill({ json: { title: titles[n] } });
      }
      if (url.pathname === "/api/radio/stations/featured") return route.fulfill({ json: { items: state.noFeatured ? [] : state.manyFeatured ? manyFeatured : featured } });
      // One story, so the home page renders its boxes (and the radio panel) at all.
      if (url.pathname === "/api/articles") return route.fulfill({ json: { articles: [] } });
      if (url.pathname === "/api/external-news") {
        return route.fulfill({ json: { items: [{ id: "g1", title: "Test headline", category: "world", publishedAt: "2026-12-18T00:00:00Z", imageUrl: null }] } });
      }
      if (url.pathname === "/api/radio/stations") {
        state.searches.push(url.search);
        if (state.directoryDown) return route.fulfill({ status: 503, json: { error: "The radio directory is not available right now" } });
        const q = url.searchParams.get("q");
        const items = q === "nothing" ? [] : q === "Featured Five" ? [manyFeatured[4]] : url.searchParams.get("country") ? popular : world;
        return route.fulfill({ json: { source: { name: "Radio Browser", url: "https://www.radio-browser.info" }, items } });
      }
      if (url.pathname.endsWith("/click")) { state.clicks.push(request.method() + " " + url.pathname); return route.fulfill({ status: 204 }); }
      if (["/api/radio/stream/3", "/api/radio/stream/11"].includes(url.pathname)) return route.fulfill(wav);
      if (url.pathname === "/api/radio/stream/4") return route.fulfill({ status: 503, json: { error: "x" } });
      return route.fulfill(url.pathname.includes("/auth/") ? { status: 401, json: { error: "Unauthorized" } } : { json: [] });
    }),
  ]);
}

const newState = () => ({ streams: [], searches: [], clicks: [], nowPlaying: [], directoryDown: false, slowAsked: false, noFeatured: false, manyFeatured: false });

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
    const state = newState();
    await mockApi(page, state);
    const tile = (name) => stationButton(page, name);
    const bar = page.locator(".now-playing");

    // The page is reachable at /radio, Australia first.
    await page.goto(`${BASE}/radio`);
    await page.getByRole("heading", { name: "Listen to the world." }).waitFor();
    await page.getByText("LIVE RADIO", { exact: true }).waitFor();
    await tile("Popular News").waitFor();
    const regions = page.getByRole("group", { name: "Region" });
    assert.equal(await regions.getByRole("button", { name: "Australia" }).getAttribute("aria-pressed"), "true");
    assert.deepEqual(state.searches, ["?country=AU&limit=30"]);

    // T2.21: transient opacity can make newly rendered station titles and metadata fail contrast.
    // Inspect active keyframes as well as current style so this does not depend on scan timing.
    const checkTileOpacity = async (target, reduced) => {
      const tiles = target.locator(".radio-grid li").filter({ has: target.locator(".station-tile") });
      await tiles.first().waitFor();
      const styles = await tiles.evaluateAll(elements => elements.map(el => ({
        opacity: getComputedStyle(el).opacity,
        animation: getComputedStyle(el).animationName,
        opacityFrames: el.getAnimations().flatMap(a =>
          a.effect.getKeyframes().filter(frame => "opacity" in frame).map(frame => Number(frame.opacity)),
        ),
      })));
      assert.ok(styles.length > 0);
      for (const style of styles) {
        assert.equal(style.opacity, "1", "station tile text must be fully opaque during entry");
        assert.ok(style.opacityFrames.every(value => value === 1), "entry keyframes must not dim text");
        if (reduced) assert.equal(style.animation, "none", "reduced motion must not animate station tiles");
      }
    };
    await checkTileOpacity(page, false);

    // Hero: the first featured station that is not HLS; the HLS one is still shown.
    assert.equal(await page.locator(".radio-hero strong").textContent(), "Featured Jazz");
    await tile("Featured HLS").waitFor();

    // Pressing the hero plays it straight away; the bar shows the title and the details line.
    await tile("Featured Jazz").click();
    await bar.getByText("Now playing: Fleetwood Mac - Dreams").waitFor();
    await bar.getByText("AU | jazz | MP3, 128 kbps").waitFor();
    assert.equal(await tile("Featured Jazz").getAttribute("aria-pressed"), "true");
    assert.deepEqual(state.clicks, [`POST /api/radio/stations/${id(1)}/click`]);
    await bar.getByRole("button", { name: "Pause Featured Jazz" }).click();
    assert.equal(await tile("Featured Jazz").getAttribute("aria-pressed"), "false");
    await bar.getByRole("button", { name: "Play Featured Jazz" }).click();
    await bar.getByRole("button", { name: "Pause Featured Jazz" }).waitFor();
    assert.equal(state.clicks.length, 1, "pause and resume do not count another click");
    assert.equal(await bar.getByRole("link", { name: /Station website/ }).getAttribute("href"), "https://station.test");

    // T2.07: the station plays on across pages, with the same click and title poll.
    const polls = state.nowPlaying.length;
    await page.getByRole("link", { name: "THE KK FACTOR", exact: true }).click();
    await page.locator(".radio-panel").getByRole("button", { name: "Pause Featured Jazz" }).waitFor();
    await bar.getByText("Now playing: Fleetwood Mac - Dreams").waitFor();
    assert.equal(await bar.getByRole("link", { name: /Station website/ }).count(), 0, "the way back to the player takes its place");
    await bar.getByRole("link", { name: "Open player" }).click();
    await tile("Popular News").waitFor();
    assert.equal(await tile("Featured Jazz").getAttribute("aria-pressed"), "true");
    assert.equal(state.clicks.length, 1);
    assert.equal(state.nowPlaying.length, polls);
    assert.equal(state.streams.length, 2, "one stream for the first play and one after the pause");

    // A station that sends no title shows "Live".
    await tile("Popular News").click();
    await bar.getByText("Live", { exact: true }).waitFor();
    assert.equal(await bar.getByRole("link", { name: /Station website/ }).count(), 0);
    assert.equal(await tile("Popular News").getAttribute("aria-pressed"), "true");
    assert.equal(await tile("Featured Jazz").getAttribute("aria-pressed"), "false");

    // Upgraded https address fails, the proxy plays; its now-playing answers 404, so "Live".
    await tile("Upgraded FM").click();
    await bar.getByRole("button", { name: "Pause Upgraded FM" }).waitFor();
    while (!state.nowPlaying.includes(3)) await page.waitForTimeout(20);
    await bar.getByText("Live", { exact: true }).waitFor();

    // Quick switch: Slow A's title arrives after Quick B is playing and must never show.
    await tile("Slow A").click();
    while (!state.slowAsked) await page.waitForTimeout(20);
    await tile("Quick B").click();
    await bar.getByText("Now playing: New Song B").waitFor();
    await page.waitForTimeout(800);
    assert.equal(await bar.getByText("Old Song A").count(), 0);
    await bar.getByText("Now playing: New Song B").waitFor();

    // Every address fails: a clear message, then "Try another station" moves focus to the first tile.
    await tile("Dead FM").click();
    for (const n of [1, 2, 3]) await bar.getByText(`Connection lost. Reconnecting, attempt ${n} of 3...`).waitFor();
    await bar.getByText("Station unavailable after 3 attempts.").waitFor();
    const another = bar.getByRole("button", { name: "Try another station" });
    assert.equal(await another.evaluate((el) => getComputedStyle(el).backgroundColor), "rgb(245, 245, 245)", "dark text needs its light button");
    await another.click();
    await page.waitForFunction(() => document.activeElement === document.querySelector(".station-tile"));
    assert.notEqual(await page.evaluate(() => document.activeElement.querySelector("strong")?.textContent), "Dead FM");

    // Reconnect (T2.04). A dropped stream comes back by itself, without another click or title poll.
    const count = (list, n) => list.filter((item) => item === n).length;
    const clicksBefore = state.clicks.length;
    await tile("Drops Once").click();
    await bar.getByText("Connection lost. Reconnecting, attempt 1 of 3...").waitFor();
    await bar.getByText("Live", { exact: true }).waitFor();
    assert.equal(count(state.streams, 9), 2);
    assert.equal(count(state.nowPlaying, 9), 1, "a reconnect does not restart the title poll");
    assert.equal(state.clicks.length, clicksBefore + 1, "a reconnect does not count another click");

    // After 30 s of steady play (clock moved on) a new drop gets three new attempts, so "1" again, not "2".
    await page.evaluate(() => {
      const now = Date.now;
      Date.now = () => now() + 30_000;
      document.querySelectorAll("audio")[1].dispatchEvent(new Event("ended")); // the first one is the music player's
    });
    await bar.getByText("Connection lost. Reconnecting, attempt 1 of 3...").waitFor();
    await bar.getByText("Live", { exact: true }).waitFor();

    // Pause during a reconnect cancels it.
    await tile("Flaky FM").click();
    await bar.getByText("Connection lost. Reconnecting, attempt 1 of 3...").waitFor();
    await bar.getByRole("button", { name: "Pause Flaky FM" }).click();
    const opened = count(state.streams, 8);
    await page.waitForTimeout(1500);
    await bar.getByText("Paused", { exact: true }).waitFor();
    assert.equal(count(state.streams, 8), opened, "a paused station does not reconnect");

    // The system stops the sound (headphones unplugged, a phone call): the bar says so, and one press plays again (T3.24).
    await tile("Slow A").click();
    await bar.getByRole("button", { name: "Pause Slow A" }).waitFor();
    await page.waitForFunction(() => { const audio = document.querySelectorAll("audio")[1]; return !audio.paused && audio.currentTime > 0; });
    await page.evaluate(() => document.querySelectorAll("audio")[1].pause());
    await bar.getByText("Paused", { exact: true }).waitFor();
    await bar.getByRole("button", { name: "Play Slow A" }).click();
    await bar.getByRole("button", { name: "Pause Slow A" }).waitFor();
    await page.waitForFunction(() => !document.querySelectorAll("audio")[1].paused);
    await tile("Flaky FM").click();
    await bar.getByText("Connection lost. Reconnecting, attempt 1 of 3...").waitFor();
    await bar.getByRole("button", { name: "Pause Flaky FM" }).click();

    // A stream that plays for a moment and drops every time stops after three attempts, not never.
    state.streams.length = 0;
    await bar.getByRole("button", { name: "Play Flaky FM" }).click();
    await bar.getByText("Station unavailable after 3 attempts.").waitFor();
    assert.equal(count(state.streams, 8), 4, "the first connection and three attempts");

    // A stream that opens and sends nothing is given up after 10 s; the proxy address plays.
    await tile("Silent FM").click();
    await bar.getByText("Live", { exact: true }).waitFor();

    // HLS: Safari plays it natively; a browser without HLS says so instead of failing silently.
    const nativeHls = await page.evaluate(() => document.createElement("audio").canPlayType("application/vnd.apple.mpegurl"));
    await tile("HLS FM").click();
    if (nativeHls) await bar.getByRole("button", { name: "Pause HLS FM" }).waitFor();
    else await bar.getByText("This browser cannot play this station yet.").waitFor();

    // Regions: US asks for US stations; World drops AU and US stations.
    await regions.getByRole("button", { name: "US", exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[aria-label="Region"] [aria-pressed="true"]')?.textContent === "US");
    await tile("Popular News").waitFor();
    await regions.getByRole("button", { name: "World" }).click();
    await tile("London World").waitFor();
    assert.equal(await tile("Aussie World").count(), 0);
    assert.equal(await tile("Yankee World").count(), 0);
    await tile("Featured Jazz").waitFor();

    // Genre narrows the current region; pressing it again clears it. Then a name search.
    await regions.getByRole("button", { name: "Australia" }).click();
    await tile("Popular News").waitFor();
    const jazz = page.getByRole("group", { name: "Genres" }).getByRole("button", { name: "Jazz" });
    await jazz.click();
    assert.equal(await jazz.getAttribute("aria-pressed"), "true");
    await tile("Popular News").waitFor();
    await page.getByRole("searchbox", { name: "Search stations by name" }).fill("nothing");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByText("No stations found. Try another name or genre.").waitFor();
    // The page was opened twice. One request per region visit: a region loaded on hover is not asked for again on click.
    // Compared without order: a region loads on pointerenter, so when Playwright scrolls the region row into view under
    // the pointer, World can be warmed before the pointer reaches US. The counts still catch a repeated request.
    assert.deepEqual([...state.searches].sort(), [
      "?country=AU&limit=30", "?country=AU&limit=30", "?country=US&limit=30", "?limit=50", "?country=AU&limit=30",
      "?tag=jazz&country=AU&limit=30", "?q=nothing&tag=jazz&country=AU&limit=30",
    ].sort());

    // Directory down: a note, and the featured stations are still there.
    state.directoryDown = true;
    await jazz.click();
    await page.getByText("The radio directory is not available right now. The featured stations still play.").waitFor();
    await tile("Featured Jazz").waitFor();

    // No sideways scrolling at 360 px, with the bar open.
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

    // Reduced motion: the bar still appears, with no movement.
    const calm = await browser.newPage({ viewport: { width: 360, height: 800 }, reducedMotion: "reduce" });
    await mockApi(calm, newState());
    // This page also stands in for a browser without native HLS, whatever this Chromium build supports.
    await calm.addInitScript(() => {
      const real = HTMLMediaElement.prototype.canPlayType;
      HTMLMediaElement.prototype.canPlayType = function (type) { return /mpegurl/i.test(type) ? "" : real.call(this, type); };
    });
    await calm.goto(`${BASE}/radio`);
    await checkTileOpacity(calm, true);
    await stationButton(calm, "Featured Jazz").click();
    const calmBar = calm.locator(".now-playing");
    await calmBar.getByText("Now playing: Fleetwood Mac - Dreams").waitFor();
    assert.ok(await calmBar.isVisible());
    const motion = await calmBar.evaluate(el => ({ property: getComputedStyle(el).transitionProperty, transform: getComputedStyle(el).transform }));
    assert.ok(!/transform|all/.test(motion.property), `bar transition: ${motion.property}`);
    assert.equal(motion.transform, "none");
    await stationButton(calm, "HLS FM").click();
    await calmBar.getByText("This browser cannot play this station yet.").waitFor();
    await calmBar.getByRole("button", { name: "Try another station" }).waitFor();
    // On another page the same words lead back to the radio page.
    await calm.getByRole("link", { name: "THE KK FACTOR", exact: true }).click();
    await calm.locator(".radio-panel").getByRole("button", { name: "Play Featured Jazz" }).waitFor();
    await calmBar.getByRole("link", { name: "Try another station" }).click();
    await calm.waitForURL(`${BASE}/radio`);

    // Home mini player: hero station, Play shows the title, "All stations" goes to /radio.
    const home = await browser.newPage({ viewport: { width: 360, height: 800 } });
    const homeState = newState();
    await mockApi(home, homeState);
    await home.goto(BASE);
    const panel = home.locator(".radio-panel");
    await panel.getByText("LIVE RADIO", { exact: true }).waitFor();
    await panel.getByText("Featured Jazz", { exact: true }).waitFor();
    assert.equal(await panel.getByText("Featured HLS").count(), 0, "the hero skips an HLS-only first pick");
    await panel.getByRole("button", { name: "Play Featured Jazz" }).click();
    await panel.getByText("Now playing: Fleetwood Mac - Dreams").waitFor();
    await panel.getByRole("button", { name: "Pause Featured Jazz" }).waitFor();
    await panel.getByRole("button", { name: "Pause Featured Jazz" }).click();
    await panel.getByRole("button", { name: "Play Featured Jazz" }).waitFor();
    assert.ok(await home.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "home has no sideways scroll at 360 px");
    await panel.getByRole("link", { name: "All stations" }).click();
    await home.waitForURL(`${BASE}/radio`);
    await home.close();

    // A featured station past the side cards still shows when a search finds it (it used to be hidden).
    const many = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const manyState = newState();
    manyState.manyFeatured = true;
    await mockApi(many, manyState);
    await many.goto(`${BASE}/radio`);
    await stationButton(many, "Featured Five", many.locator(".radio-grid")).waitFor();
    await checkTileOpacity(many, false);
    await many.getByRole("searchbox", { name: "Search stations by name" }).fill("Featured Five");
    await many.getByRole("button", { name: "Search", exact: true }).click();
    await many.getByRole("heading", { name: "Results in Australia" }).waitFor();
    await stationButton(many, "Featured Five", many.locator(".radio-grid")).waitFor();
    assert.equal(await stationButton(many, "Featured Four", many.locator(".radio-grid")).count(), 0);
    assert.equal(await many.getByText("No stations found. Try another name or genre.").count(), 0);
    await many.close();

    // At 1280 px a long title must not widen the home panel column (the grid used to grow with it).
    const wide = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await mockApi(wide, newState());
    const shortTitle = titles[1];
    titles[1] = "In Times Like These by Vaughn Monroe - Classic Vinyl on walmradio.com ".repeat(3);
    try {
      await wide.goto(BASE);
      const widePanel = wide.locator(".home-panels");
      await widePanel.getByRole("button", { name: /^Play / }).waitFor();
      const before = (await widePanel.boundingBox()).width;
      await widePanel.getByRole("button", { name: /^Play / }).click();
      await widePanel.getByText(/^Now playing: In Times Like These/).waitFor();
      assert.equal((await widePanel.boundingBox()).width, before, "home panel keeps its width while playing");
      assert.ok(await wide.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "home has no sideways scroll at 1280 px");
    } finally {
      titles[1] = shortTitle;
      await wide.close();
    }

    // No featured stations: the old text and a "Listen live" link to /radio.
    const bare = await browser.newPage({ viewport: { width: 360, height: 800 } });
    const bareState = newState();
    bareState.noFeatured = true;
    await mockApi(bare, bareState);
    await bare.goto(BASE);
    await bare.locator(".radio-panel").getByRole("heading", { name: "Listen to the world." }).waitFor();
    assert.equal(await bare.locator(".radio-panel").getByRole("link", { name: "Listen live" }).getAttribute("href"), "/radio");
    await bare.close();

    // Optional screenshots for the evidence (not part of the checks).
    if (process.env.RADIO_SHOTS) {
      for (const width of [360, 1280]) {
        const shot = await browser.newPage({ viewport: { width, height: 900 } });
        await mockApi(shot, newState());
        await shot.goto(BASE);
        await shot.locator(".radio-panel").getByRole("button", { name: "Play Featured Jazz" }).click();
        await shot.locator(".radio-panel").getByText("Now playing: Fleetwood Mac - Dreams").waitFor();
        await shot.locator(".radio-panel").screenshot({ path: path.join(process.env.RADIO_SHOTS, `t2.02-home-${width}.png`) });
        await shot.close();
      }
      for (const width of [360, 768, 1280]) {
        const shot = await browser.newPage({ viewport: { width, height: 900 } });
        await mockApi(shot, newState());
        await shot.goto(`${BASE}/radio`);
        await stationButton(shot, "Popular News").waitFor();
        await stationButton(shot, "Featured Jazz").click();
        await shot.locator(".now-playing").getByText("Now playing: Fleetwood Mac - Dreams").waitFor();
        await shot.waitForTimeout(700);
        await shot.screenshot({ path: path.join(process.env.RADIO_SHOTS, `t2.02-radio-${width}.png`), fullPage: true });
        await shot.close();
      }
    }

    console.log(`Radio browser checks passed (native HLS: ${nativeHls ? "yes" : "no"}): /radio, home mini player (hero, play, title, All stations, no featured, same width with a long title), regions, hero pick, featured station found by search, play, pause, title, Live (null and 404), quick switch, click count (once, also after pause and resume), website link only for http(s), proxy fallback, reconnect (drop, three attempts, pause, silent stream), failure, try another, HLS (native and missing), genres, search, empty, directory down, 360 px, reduced motion, T2.21 tile text opacity`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
