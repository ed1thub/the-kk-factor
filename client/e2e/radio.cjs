// T2.02 radio page checks in Chromium against a mocked API and mocked streams.
// Run: npm run build && npm run preview -- --port 4173, then node e2e/radio.cjs (Playwright installed).
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

// One second of silent 8 kHz mono WAV, so the <audio> element really plays.
function silentWav() {
  const data = Buffer.alloc(8000, 128);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVE", 8);
  head.write("fmt ", 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24); head.writeUInt32LE(8000, 28); head.writeUInt16LE(1, 32); head.writeUInt16LE(8, 34);
  head.write("data", 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

const station = (id, name, extra = {}) => ({
  id: `00000000-0000-4000-8000-00000000000${id}`, name,
  streamUrl: `https://stream.test/${id}`, streamUpgraded: false, proxyStreamUrl: null,
  homepage: "https://station.test", favicon: null, countryCode: "AU", tags: ["jazz"],
  codec: "MP3", bitrate: 128, hls: false, lastCheckOk: true, ...extra,
});
const featured = [{ ...station(1, "Featured Jazz"), featuredOrder: 1 }];
const popular = [
  station(2, "Popular News", { tags: ["news"] }),
  // Its upgraded https address fails, so the player must move on to the proxy.
  station(3, "Upgraded FM", { streamUpgraded: true, proxyStreamUrl: "/api/radio/stream/3" }),
  station(4, "Dead FM", { streamUrl: null, proxyStreamUrl: "/api/radio/stream/4" }),
  station(5, "HLS FM", { hls: true }),
];

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
    const searches = [], clicks = [];
    let directoryDown = false;
    const wav = { contentType: "audio/wav", body: silentWav() };

    await page.route("https://stream.test/**", route =>
      route.request().url().endsWith("/3") ? route.fulfill({ status: 404 }) : route.fulfill(wav));
    await page.route("**/api/**", route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.pathname === "/api/radio/stations/featured") return route.fulfill({ json: { items: featured } });
      if (url.pathname === "/api/radio/stations") {
        searches.push(url.search);
        if (directoryDown) return route.fulfill({ status: 503, json: { error: "The radio directory is not available right now" } });
        const items = url.searchParams.get("q") === "nothing" ? [] : popular;
        return route.fulfill({ json: { source: { name: "Radio Browser", url: "https://www.radio-browser.info" }, items } });
      }
      if (url.pathname.endsWith("/click")) { clicks.push(request.method() + " " + url.pathname); return route.fulfill({ status: 204 }); }
      if (url.pathname === "/api/radio/stream/3") return route.fulfill(wav);
      if (url.pathname === "/api/radio/stream/4") return route.fulfill({ status: 503, json: { error: "x" } });
      return route.fulfill(url.pathname.includes("/auth/") ? { status: 401, json: { error: "Unauthorized" } } : { json: [] });
    });

    // The nav link opens the page.
    await page.goto("http://localhost:4173");
    await page.getByRole("navigation", { name: "News categories" }).getByRole("link", { name: "Radio" }).click();
    await page.getByRole("heading", { name: "LIVE RADIO" }).waitFor();
    await page.getByRole("button", { name: /Featured Jazz/ }).waitFor();
    await page.getByRole("button", { name: /Popular News/ }).waitFor();
    assert.deepEqual(searches, [""]);

    // Station details, focus moves to them, then play from the https stream.
    await page.getByRole("button", { name: /Featured Jazz/ }).click();
    const details = page.getByRole("region", { name: "Featured Jazz" });
    await details.getByText("AU | jazz | MP3, 128 kbps").waitFor();
    await page.waitForFunction(() => document.activeElement.id === "station-name");
    await details.getByRole("button", { name: "Play" }).click();
    await details.getByText("Playing: Featured Jazz (live)").waitFor();
    assert.deepEqual(clicks, [`POST /api/radio/stations/${featured[0].id}/click`]);
    await details.getByRole("button", { name: "Stop" }).click();
    await details.getByText("Stopped.").waitFor();

    // Upgraded https address fails, the proxy plays.
    await page.getByRole("button", { name: /Upgraded FM/ }).click();
    await page.getByRole("region", { name: "Upgraded FM" }).getByRole("button", { name: "Play" }).click();
    await page.getByText("Playing: Upgraded FM (live)").waitFor();

    // Every address fails: a clear message and a way back to the search.
    await page.getByRole("button", { name: /Dead FM/ }).click();
    await page.getByRole("region", { name: "Dead FM" }).getByRole("button", { name: "Play" }).click();
    await page.getByText("This station is not available right now.").waitFor();
    await page.getByRole("button", { name: "Try another station" }).click();
    await page.waitForFunction(() => document.activeElement.getAttribute("aria-label") === "Search stations by name");

    // HLS: Safari plays it natively; a browser without HLS says so instead of failing silently.
    const nativeHls = await page.evaluate(() => document.createElement("audio").canPlayType("application/vnd.apple.mpegurl"));
    await page.getByRole("button", { name: /HLS FM/ }).click();
    await page.getByRole("region", { name: "HLS FM" }).getByRole("button", { name: "Play" }).click();
    await page.getByText(nativeHls ? "Playing: HLS FM (live)" : "This browser cannot play this station yet. Try another station.").waitFor();

    // Genre chip and name search send the filters.
    await page.getByRole("button", { name: "Jazz", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "Jazz", exact: true }).getAttribute("aria-pressed"), "true");
    await page.getByRole("heading", { name: "Search results" }).waitFor();
    await page.getByRole("searchbox", { name: "Search stations by name" }).fill("nothing");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByText("No stations found. Try another name or genre.").waitFor();
    assert.deepEqual(searches.slice(1), ["?tag=jazz", "?q=nothing&tag=jazz"]);

    // Directory down: a note, and the featured stations are still there.
    directoryDown = true;
    await page.getByRole("button", { name: "Jazz", exact: true }).click();
    await page.getByText("The radio directory is not available right now. The featured stations still play.").waitFor();
    await page.getByRole("button", { name: /Featured Jazz/ }).waitFor();

    // No sideways scrolling at 360 px.
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    console.log(`Radio browser checks passed (native HLS: ${nativeHls ? "yes" : "no"}): nav link, featured, details and focus, play, click count, stop, proxy fallback, failure, try another, genres, search, empty, directory down, 360 px`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
