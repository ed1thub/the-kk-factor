// T2.06 music player, T2.07 player bar and T2.08 playlist checks in Chromium against a mocked API and mocked audio files.
// Run from client/: npm run build -w client, then npx vite preview --port 4173 --strictPort,
// then node e2e/music.cjs (Playwright and axe-core installed). MUSIC_SHOTS=<folder> also saves screenshots.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BASE = "http://localhost:4173";

// Silent 8 kHz mono WAV, so the <audio> element really plays and seeks.
function silentWav(seconds) {
  const data = Buffer.alloc(8000 * seconds, 128);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVE", 8);
  head.write("fmt ", 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24); head.writeUInt32LE(8000, 28); head.writeUInt16LE(1, 32); head.writeUInt16LE(8, 34);
  head.write("data", 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

const seconds = { 1: 60, 2: 90, 3: 2 };
const files = Object.fromEntries(Object.entries(seconds).map(([n, length]) => [n, silentWav(length)]));
const names = { 1: "First Song", 2: "Second Song", 3: "Short Song" };
const id = (n) => String(n).padStart(24, "0");

// Like the real API, every answer signs new URLs. state.oldest is the oldest signature that still works.
const tracks = (state) => state.list.map((n) => ({
  id: id(n), title: names[n], artist: "Test Artist", durationSeconds: seconds[n], audio: id(n),
  licence: { name: "CC BY 4.0", sourceUrl: "https://licence.test/song", attribution: `${names[n]} by Test Artist.` },
  audioUrl: state.noUrl ? null : `https://audio.test/${n}?sig=${state.asked}`,
}));
const newState = () => ({ list: [1, 2, 3], asked: 0, oldest: 0, noUrl: false, down: false, hold: null, role: null, playlists: [], refuse: 0 });

// The playlist API as server/docs/openapi.yaml describes it: Readers only, no other fields, known tracks.
function playlistApi(state, request, listId) {
  const answer = (status, json) => (json ? { status, json } : { status });
  if (!state.role) return answer(401, { error: "x" });
  if (state.role !== "reader") return answer(403, { error: "x" });
  if (state.refuse) return answer(state.refuse, { error: "x" });
  const method = request.method();
  if (method === "GET") return answer(200, state.playlists);
  const at = state.playlists.findIndex((list) => list.id === listId);
  if (listId && at < 0) return answer(404, { error: "x" });
  if (method === "DELETE") { state.playlists.splice(at, 1); return answer(204); }
  const body = request.postDataJSON();
  assert.ok(Object.keys(body).every((key) => ["name", "tracks"].includes(key)), "only fields in the contract");
  if ("name" in body) assert.ok(body.name.trim() && body.name.length <= 100);
  if ("tracks" in body) assert.ok(body.tracks.every((track) => state.list.map(id).includes(track)));
  if (method === "PATCH") { state.playlists[at] = { ...state.playlists[at], ...body }; return answer(200, state.playlists[at]); }
  state.made = (state.made ?? 100) + 1;
  state.playlists.push({ id: id(state.made), tracks: [], ...body });
  return answer(201, state.playlists.at(-1));
}

async function open(browser, state, { width = 1280, route = "/music", ...options } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, ...options });
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  await page.route("https://audio.test/**", (request) => {
    const url = new URL(request.request().url());
    if (Number(url.searchParams.get("sig")) < state.oldest) return request.fulfill({ status: 403 });
    const file = files[url.pathname.slice(1)];
    const from = Number(/bytes=(\d+)/.exec(request.request().headers().range ?? "")?.[1] ?? 0);
    return request.fulfill({
      status: 206, body: file.subarray(from),
      headers: { "Content-Type": "audio/wav", "Accept-Ranges": "bytes", "Content-Range": `bytes ${from}-${file.length - 1}/${file.length}` },
    });
  });
  await page.route("https://www.tradingview-widget.com/**", (request) => request.fulfill({ contentType: "text/html", body: "" }));
  await page.route("https://stream.test/**", (request) => request.fulfill({ contentType: "audio/wav", body: files[2] }));
  await page.route("**/api/**", async (request) => {
    const { pathname } = new URL(request.request().url());
    if (pathname === "/api/tracks") {
      if (state.down) return request.fulfill({ status: 503, json: { error: "x" } });
      state.asked += 1;
      await state.hold;
      return request.fulfill({ json: tracks(state) });
    }
    if (pathname === "/api/articles") return request.fulfill({ json: { articles: [] } });
    if (pathname === "/api/external-news") {
      return request.fulfill({ json: { items: [{ id: "g1", title: "Test headline", category: "world", publishedAt: "2026-12-18T00:00:00Z", imageUrl: null }] } });
    }
    if (pathname === "/api/radio/stations/featured") {
      return request.fulfill({ json: { items: [{ id: "00000000-0000-4000-8000-000000000001", name: "Test FM", streamUrl: "https://stream.test/1", proxyStreamUrl: null, homepage: null, favicon: null, countryCode: "AU", tags: ["jazz"], hls: false }] } });
    }
    if (pathname === "/api/auth/me" && state.role) {
      return request.fulfill({ json: { user: { id: id(9), name: "Test Reader", email: "reader@example.com", role: state.role } } });
    }
    if (pathname.startsWith("/api/playlists")) return request.fulfill(playlistApi(state, request.request(), pathname.split("/")[3]));
    if (pathname === "/api/weather") return request.fulfill({ status: 503, json: { error: "x" } });
    return request.fulfill({ status: pathname.includes("/auth/") ? 401 : 200, json: [] });
  });
  await page.goto(BASE + route);
  return page;
}

const axeSource = fs.readFileSync(require.resolve("axe-core"), "utf8");
async function scan(page, label) {
  // Half-faded text has too little contrast for axe, so every fade ends first. The turning record never ends.
  await page.evaluate(() => Promise.allSettled(document.getAnimations()
    .filter((a) => a.playState === "running" && a.effect.getTiming().iterations !== Infinity).map((a) => a.finished)));
  await page.evaluate(axeSource);
  const found = await page.evaluate(async () => (await window.axe.run(document, {
    runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
  })).violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(", ")}`));
  assert.deepEqual(found, [], label);
}

// Short names for the parts of the player.
function parts(page) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  return {
    button,
    seek: page.getByRole("slider", { name: "Seek" }),
    volume: page.getByRole("slider", { name: "Volume" }),
    says: (text) => page.locator(".music-status").filter({ hasText: text }).waitFor(),
    title: (n) => page.locator(".music-player h2").filter({ hasText: names[n] }).waitFor(),
    pick: (n) => page.locator(".music-pick").filter({ hasText: names[n] }),
    queue: () => page.locator(".music-pick strong").allTextContents(),
    audio: (read) => page.evaluate(`(() => { const a = document.querySelector("audio"); return ${read}; })()`),
    until: (test) => page.waitForFunction(`(() => { const a = document.querySelector("audio"); return ${test}; })()`),
  };
}

// Short names for the parts of the playlist panel.
function playlists(page) {
  const panel = page.getByRole("region", { name: "Playlists" });
  const button = (name) => panel.getByRole("button", { name, exact: true });
  return {
    panel,
    button,
    field: (name) => panel.getByLabel(name, { exact: true }),
    says: (text) => panel.getByRole("status").filter({ hasText: text }).waitFor(),
    names: () => panel.locator("h3").allTextContents(),
    tracks: () => panel.locator("details[open] .playlist-tracks .music-pick-text").allTextContents(),
    show: (name) => panel.locator("summary", { hasText: name }).click(),
    async save(track, target, name) {
      await panel.getByLabel("Track", { exact: true }).selectOption(track);
      await panel.getByLabel("Playlist", { exact: true }).selectOption(target);
      if (name) await panel.getByLabel("Playlist name", { exact: true }).fill(name);
      await button("Save to playlist").click();
    },
  };
}
const focused = (page) => page.evaluate(() => document.activeElement.getAttribute("aria-label") ?? document.activeElement.textContent);

const bar = (page) => page.getByRole("region", { name: "Now playing" });
const toMusic = async (page) => {
  await page.getByRole("button", { name: "Open navigation menu" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Music", exact: true }).click();
};
const toHome = (page) => page.getByRole("link", { name: "THE KK FACTOR", exact: true }).click();
// The host of every audio element that is making sound.
const playing = (page) => page.evaluate(() => [...document.querySelectorAll("audio")].filter((a) => !a.paused).map((a) => new URL(a.src).host));

const checks = {
  async "mouse controls"(browser) {
    const state = newState();
    const page = await open(browser, state);
    const p = parts(page);
    await p.says("Ready to play");
    assert.deepEqual(await page.locator(".music-times span").allTextContents(), ["0:00", "1:00"]);
    assert.ok(await p.seek.isDisabled(), "nothing to seek before the first play");
    const credit = page.locator(".site-credits span", { hasText: "Music by Kevin MacLeod" });
    assert.deepEqual(await credit.getByRole("link").evaluateAll((links) => links.map((link) => link.href)), ["https://incompetech.com/", "https://creativecommons.org/licenses/by/4.0/"]);

    await p.button("Play").click();
    await p.says("Playing");
    await p.seek.fill("42");
    await p.until("a.currentTime >= 42");
    assert.match(await p.seek.getAttribute("aria-valuetext"), /^0:4\d of 1:00$/);
    await p.button("Pause").click();
    await p.says("Paused");
    assert.ok(await p.audio("a.paused"));

    // Previous after 3 s starts the same track again; within 3 s it goes back, wrapping to the last one.
    await p.button("Previous track").click();
    await p.until("a.currentTime === 0");
    await p.title(1);
    await p.button("Next track").click();
    await p.title(2);
    await p.says("Playing");
    assert.equal(await p.pick(2).getAttribute("aria-current"), "true");
    assert.equal(await page.locator(".music-pick[aria-current]").count(), 1);
    await p.button("Previous track").click();
    await p.title(1);
    await p.button("Previous track").click();
    await p.title(3);

    await p.pick(1).click();
    await p.says("Playing");
    await p.volume.fill("30");
    assert.equal(await p.audio("a.volume"), 0.3);
    await p.button("Mute").click();
    assert.ok(await p.audio("a.muted"));
    assert.equal(await p.button("Mute").getAttribute("aria-pressed"), "true");
    assert.equal(await p.volume.inputValue(), "0");
    await p.button("Mute").click();
    assert.equal(await p.audio("a.muted"), false);
    assert.equal(await p.volume.inputValue(), "30", "unmute brings the old volume back");
    await p.volume.fill("0");
    await p.button("Mute").click();
    assert.equal(await p.volume.inputValue(), "70", "unmute from volume 0 is heard");

    // Shuffle puts the current track first and keeps the rest; off restores the order.
    await p.button("Shuffle").click();
    assert.equal(await p.button("Shuffle").getAttribute("aria-pressed"), "true");
    assert.equal((await p.queue())[0], names[1]);
    assert.deepEqual((await p.queue()).sort(), Object.values(names).sort());
    await p.button("Shuffle").click();
    assert.deepEqual(await p.queue(), Object.values(names));
    assert.deepEqual(page.errors, []);
    await page.close();
  },

  async "picking the playing track starts it again and can still seek"(browser) {
    const page = await open(browser, newState());
    const p = parts(page);
    await p.button("Play").click();
    await p.says("Playing");
    await p.seek.fill("30");
    await p.until("a.currentTime >= 30");
    await p.pick(1).click();
    await p.until("a.currentTime < 5 && a.readyState > 0 && !a.paused");
    await p.says("Playing");
    await p.seek.fill("20");
    await p.until("a.currentTime >= 20");
    await page.close();
  },

  async "fast track changes show no error"(browser) {
    const page = await open(browser, newState());
    const p = parts(page);
    await p.button("Play").click();
    await page.evaluate(() => {
      const picks = document.querySelectorAll(".music-pick");
      for (const n of [0, 1, 0, 2, 1]) picks[n].click();
    });
    await p.title(2);
    await p.says("Playing");
    assert.equal(await page.getByText("cannot be played").count(), 0);
    assert.deepEqual(page.errors, []);
    await page.close();
  },

  async "end of the queue and repeat"(browser) {
    const state = newState();
    const page = await open(browser, state);
    const p = parts(page);
    // Off: the last track ends and the player stops. Play starts that track again.
    await p.pick(3).click();
    await p.until("a.ended");
    await p.says("Paused");
    await p.button("Play").click();
    await p.says("Playing");
    // All: on to the first track.
    await p.button("Repeat: off").click();
    await p.button("Repeat: all").waitFor();
    await p.title(1);
    await p.says("Playing");
    // One: the same track again, without loading it again.
    await p.button("Repeat: all").click();
    await p.button("Repeat: one").waitFor();
    await p.pick(3).click();
    await p.says("Playing");
    await p.until("a.currentTime > 1.5");
    await p.until("a.currentTime < 1 && !a.paused");
    await p.title(3);
    await p.button("Repeat: one").click();
    await p.button("Repeat: off").waitFor();
    // Off again, in the middle of the queue: on to the next track.
    await p.pick(2).click();
    await p.says("Playing");
    await p.seek.fill("89");
    await p.title(3);
    await page.close();
  },

  async "remove from the queue"(browser) {
    const page = await open(browser, newState());
    const p = parts(page);
    await p.button("Play").click();
    await p.says("Playing");
    await p.button("Remove Second Song from queue").click();
    await p.title(1);
    assert.deepEqual(await p.queue(), [names[1], names[3]]);
    assert.equal(await page.evaluate(() => document.activeElement.querySelector("strong")?.textContent), names[3], "focus moves to the next track");
    // The current one: the next track plays.
    await p.button("Remove First Song from queue").click();
    await p.title(3);
    assert.ok(await p.button("Remove Short Song from queue").isDisabled(), "the last track stays");
    await page.close();
  },

  async "expired audio link"(browser) {
    const state = newState();
    const page = await open(browser, state);
    const p = parts(page);
    // Expired before the first play: one new list, then it plays.
    await p.button("Play").waitFor();
    const before = state.asked;
    state.oldest = state.asked + 1;
    await p.button("Play").click();
    await p.says("Playing");
    assert.equal(state.asked, before + 1);
    // Expired in the middle: carries on from the same second.
    await p.seek.fill("40");
    await p.until("a.currentTime >= 40");
    state.oldest = state.asked + 1;
    await p.audio("a.src = a.src, a.play().catch(() => {}), 0");
    await p.until(`a.src.endsWith("sig=${before + 2}") && a.currentTime >= 40 && !a.paused`);
    await p.says("Playing");
    // Links that never work: one more try, then a clear message, and Play tries again.
    state.oldest = Infinity;
    const asked = state.asked;
    await p.pick(2).click();
    await p.says("This track cannot be played right now.");
    assert.equal(state.asked, asked + 1, "asks for fresh links once, not for ever");
    state.oldest = 0;
    await p.button("Play").click();
    await p.says("Playing");
    await p.title(2);
    await page.close();
  },

  async "radio started while new links are on their way"(browser) {
    const state = newState();
    const page = await open(browser, state);
    const p = parts(page);
    await p.button("Play").waitFor();
    let answer;
    state.hold = new Promise((resolve) => { answer = resolve; });
    state.oldest = state.asked + 1;
    const asked = page.waitForRequest("**/api/tracks");
    await p.button("Play").click();
    await asked;
    await page.locator(".site-header").getByRole("link", { name: "Live radio" }).click();
    await page.locator(".radio-hero").click();
    await bar(page).getByRole("button", { name: "Pause Test FM" }).waitFor();
    const answered = page.waitForResponse("**/api/tracks");
    answer();
    await (await answered).finished();
    await page.waitForTimeout(300);
    assert.deepEqual(await playing(page), ["stream.test"], "the late answer does not start the music again");
    assert.deepEqual(page.errors, []);
    await page.close();
  },

  async "no music"(browser) {
    const down = newState();
    down.down = true;
    const page = await open(browser, down);
    await page.getByRole("alert").filter({ hasText: "Music is not available right now." }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Play" }).count(), 0);
    await scan(page, "API down");
    await page.close();

    const empty = newState();
    empty.list = [];
    const none = await open(browser, empty);
    await none.getByText("There is no music to play yet.").waitFor();
    await none.close();

    // Storage off: the API lists the tracks with audioUrl null.
    const noUrl = newState();
    noUrl.noUrl = true;
    const silent = await open(browser, noUrl);
    await parts(silent).button("Play").click();
    await parts(silent).says("This track cannot be played right now.");
    await silent.close();
  },

  async "keyboard only"(browser) {
    const page = await open(browser, newState());
    // Chromium keeps the list either way; the explicit role is what VoiceOver in Safari needs.
    await page.locator(".music-queue ol[role=list]").waitFor();
    const p = parts(page);
    await p.button("Play").waitFor();
    // Tab reaches a control by its name; fails if it cannot be reached.
    const tabTo = async (target) => {
      for (let i = 0; i < 60; i += 1) {
        if (await target.evaluate((el) => el === document.activeElement)) return;
        await page.keyboard.press("Tab");
      }
      assert.fail(`not reached with Tab: ${target}`);
    };
    await tabTo(p.button("Play"));
    await page.keyboard.press("Space");
    await p.says("Playing");
    assert.notEqual(await p.button("Pause").evaluate((el) => getComputedStyle(el).outlineStyle), "none", "visible focus");
    await tabTo(p.button("Next track"));
    await page.keyboard.press("Enter");
    await p.title(2);
    await p.says("Playing");
    await tabTo(p.button("Shuffle"));
    await page.keyboard.press("Space");
    assert.equal(await p.button("Shuffle").getAttribute("aria-pressed"), "true");
    await page.keyboard.press("Space");
    await tabTo(p.button("Repeat: off"));
    await page.keyboard.press("Space");
    await p.button("Repeat: all").waitFor();
    await tabTo(p.button("Mute"));
    await page.keyboard.press("Space");
    assert.ok(await p.audio("a.muted"));
    await page.keyboard.press("Space");
    await tabTo(p.volume);
    await page.keyboard.press("Home");
    assert.equal(await p.audio("a.volume"), 0);
    await page.keyboard.press("ArrowRight");
    assert.equal(await p.audio("a.volume"), 0.01);
    await tabTo(p.pick(3));
    await page.keyboard.press("Enter");
    await p.title(3);
    await tabTo(p.button("Remove Short Song from queue"));
    await page.keyboard.press("Enter");
    assert.equal((await p.queue()).length, 2);
    await p.title(1); // the removed track was playing, so the next one in the queue starts
    await p.says("Playing");
    for (let i = 0; i < 40 && !(await p.seek.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("End");
    await p.until("a.currentTime >= 59 || a.ended || a.src.includes('/2')");
    await page.close();
  },

  async "music plays on across pages"(browser) {
    const state = newState();
    const page = await open(browser, state, { route: "/" });
    await page.getByRole("heading", { name: "Markets" }).waitFor();
    assert.equal(state.asked, 0, "the tracks are not asked for until the music page opens");
    await toMusic(page);
    const p = parts(page);
    await p.button("Next track").click();
    await p.says("Playing");
    await p.seek.fill("30");
    await p.until("a.currentTime >= 30");
    assert.equal(await bar(page).count(), 0, "no bar beside the full player");
    await page.evaluate(() => { window.pauses = 0; document.querySelector("audio").addEventListener("pause", () => { window.pauses += 1; }); });

    await toHome(page);
    await bar(page).getByText("Second Song", { exact: true }).waitFor();
    await bar(page).getByText("Music · Test Artist").waitFor();
    // Not the link in the menu drawer, which is still sliding out.
    await page.locator(".category-nav").getByRole("link", { name: "Business", exact: true }).click();
    await page.waitForURL("**/category/business");
    const at = await p.audio("a.currentTime");
    await page.waitForFunction((from) => document.querySelector("audio").currentTime > from, at);
    assert.equal(await page.evaluate(() => window.pauses), 0, "no gap in the sound");

    await bar(page).getByRole("link", { name: "Open player" }).click();
    await p.title(2);
    await p.says("Playing");
    assert.ok(await p.audio("a.currentTime >= 30"));
    assert.equal(state.asked, 1, "the tracks are not asked for again");
    await page.close();
  },

  async "the next track starts on another page"(browser) {
    const page = await open(browser, { ...newState(), list: [3, 1] });
    await parts(page).button("Play").click();
    await toHome(page);
    await bar(page).getByText("First Song", { exact: true }).waitFor();
    await bar(page).getByRole("button", { name: "Pause First Song" }).waitFor();
    await page.close();
  },

  async "bar by keyboard, and closing it"(browser) {
    const page = await open(browser, newState());
    const p = parts(page);
    await p.button("Play").click();
    await p.says("Playing");
    await p.seek.fill("20");
    await toHome(page);
    await bar(page).getByRole("button", { name: "Pause First Song" }).focus();
    await page.keyboard.press("Space");
    await bar(page).getByText("Paused").waitFor();
    assert.deepEqual(await playing(page), []);
    await page.keyboard.press("Enter");
    await bar(page).getByText("Playing").waitFor();
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "", "an icon button");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Close player");
    await page.keyboard.press("Enter");
    await bar(page).waitFor({ state: "hidden" });
    assert.deepEqual(await playing(page), []);
    assert.equal(await page.evaluate(() => document.activeElement.id), "main-content", "focus is not lost");
    await toMusic(page);
    await p.says("Paused");
    assert.ok(Number(await p.seek.inputValue()) >= 20, "the place is kept");
    await page.close();
  },

  async "radio and music never play together"(browser) {
    const page = await open(browser, newState(), { route: "/" });
    await page.locator(".radio-panel").getByRole("button", { name: "Play Test FM" }).click();
    await bar(page).getByRole("button", { name: "Pause Test FM" }).waitFor();
    await toMusic(page);
    await bar(page).getByRole("button", { name: "Pause Test FM" }).waitFor();
    assert.deepEqual(await playing(page), ["stream.test"], "the radio plays on across pages");
    const p = parts(page);
    await p.button("Play").click();
    await p.says("Playing");
    assert.deepEqual(await playing(page), ["audio.test"], "music pauses the radio");
    await bar(page).waitFor({ state: "hidden" });
    await page.locator(".site-header").getByRole("link", { name: "Live radio" }).click();
    await bar(page).getByText("First Song", { exact: true }).waitFor();
    await page.locator(".radio-hero").click();
    await bar(page).getByRole("button", { name: "Pause Test FM" }).waitFor();
    assert.deepEqual(await playing(page), ["stream.test"], "the radio pauses the music");
    await toMusic(page);
    await p.says("Paused");
    await page.close();
  },

  async "music started while the radio reconnects"(browser) {
    const page = await open(browser, newState(), { route: "/" });
    await page.unroute("https://stream.test/**");
    await page.route("https://stream.test/**", (request) => request.fulfill({ status: 503 }));
    await page.locator(".radio-panel").getByRole("button", { name: "Play Test FM" }).click();
    await bar(page).getByText("Connection lost. Reconnecting, attempt 1 of 3...").waitFor();
    await toMusic(page);
    const p = parts(page);
    await p.button("Play").click();
    await p.says("Playing");
    let again = 0;
    page.on("request", (request) => { if (request.url().startsWith("https://stream.test/")) again += 1; });
    await page.waitForTimeout(2500);
    assert.equal(again, 0, "the radio gave up its turn");
    assert.deepEqual(await playing(page), ["audio.test"]);
    await page.close();
  },

  async "the CMS has no player"(browser) {
    const page = await open(browser, newState());
    await parts(page).button("Play").click();
    await toHome(page);
    await bar(page).getByRole("button", { name: "Pause First Song" }).waitFor();
    await page.evaluate(() => { history.pushState({}, "", "/admin"); dispatchEvent(new PopStateEvent("popstate")); });
    await page.getByRole("heading", { name: "Login required" }).waitFor();
    await bar(page).waitFor({ state: "hidden" });
    assert.deepEqual(await playing(page), []);
    await page.close();
  },

  async "the music page asks again after a failure"(browser) {
    const state = { ...newState(), down: true };
    const page = await open(browser, state);
    await page.getByText("Music is not available right now.").waitFor();
    state.down = false;
    await toHome(page);
    await toMusic(page);
    await parts(page).button("Play").waitFor();
    await page.close();
  },

  async "bar layouts and axe"(browser) {
    for (const width of [360, 768, 1280]) {
      for (const source of ["music", "radio"]) {
        const page = await open(browser, newState(), { width, route: source === "music" ? "/music" : "/", reducedMotion: "reduce" });
        if (source === "music") {
          await parts(page).button("Play").click();
          await toHome(page);
        } else await page.locator(".radio-panel").getByRole("button", { name: "Play Test FM" }).click();
        await bar(page).getByRole("button", { name: /^Pause / }).waitFor();
        await page.getByRole("heading", { name: "Markets" }).waitFor();
        const label = `${source} bar at ${width}`;
        await scan(page, label);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${label}: no sideways scroll`);
        if (process.env.MUSIC_SHOTS) await page.screenshot({ path: path.join(process.env.MUSIC_SHOTS, `t2.07-${source}-${width}.png`) });
        // Every control reached with Tab, down to the end of the page, stays clear of the bar.
        for (let i = 0; i < 80; i += 1) {
          await page.keyboard.press("Tab");
          const place = await page.evaluate(() => new Promise((resolve) => setTimeout(() => {
            const el = document.activeElement;
            const box = document.querySelector(".now-playing");
            resolve({ inBar: box.contains(el), frame: el.tagName === "IFRAME", text: el.textContent, bottom: el.getBoundingClientRect().bottom, top: box.getBoundingClientRect().top });
          }, 30)));
          if (place.inBar) break;
          // The markets frame is taller than any control in it; the browser scrolls to the control itself.
          assert.ok(place.frame || place.bottom <= place.top, `${label}: "${place.text}" is under the bar`);
          assert.ok(i < 79, "Tab reaches the bar");
        }
        await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
        assert.ok(await page.evaluate(() => document.querySelector("footer").getBoundingClientRect().bottom <= document.querySelector(".now-playing").getBoundingClientRect().top), `${label}: covers the footer`);
        await page.close();
      }
    }
  },

  async "a failed track's long message does not cover the footer"(browser) {
    const state = newState();
    const page = await open(browser, state, { width: 360, reducedMotion: "reduce" });
    const p = parts(page);
    await p.button("Play").waitFor();
    state.oldest = Infinity;
    await p.button("Play").click();
    await p.says("This track cannot be played right now.");
    await toHome(page);
    await bar(page).getByRole("button", { name: "Play First Song" }).waitFor();
    await page.getByRole("heading", { name: "Markets" }).waitFor();
    await scan(page, "failed track at 360");
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    assert.ok(await page.evaluate(() => document.querySelector("footer").getBoundingClientRect().bottom <= document.querySelector(".now-playing").getBoundingClientRect().top));
    await page.close();
  },

  async "a browser that ignores volume"(browser) {
    const context = await browser.newContext();
    // iPhone behaviour: the new volume can be read back at first and is undone a moment later.
    await context.addInitScript(() => {
      const real = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "volume");
      Object.defineProperty(HTMLMediaElement.prototype, "volume", {
        get() { return real.get.call(this); },
        set(value) { real.set.call(this, value); setTimeout(() => real.set.call(this, 1)); },
      });
    });
    const phone = await open(context, newState(), { width: 360 });
    await phone.getByText("Use the buttons on your device to change the volume.").waitFor();
    assert.equal(await parts(phone).volume.count(), 0);
    await parts(phone).button("Mute").click();
    assert.ok(await parts(phone).audio("a.muted"));
    await context.close();
  },

  async "icon names pop up"(browser) {
    const page = await open(browser, newState());
    const p = parts(page);
    await p.button("Play").waitFor();
    const names = ["Shuffle", "Previous track", "Play", "Next track", "Repeat: off", "Mute"];
    const shown = (name) => page.waitForFunction((text) => [...document.querySelectorAll(".music-tip")]
      .filter((tip) => getComputedStyle(tip).opacity === "1").map((tip) => tip.textContent).join() === text, name);
    for (const name of names) {
      await p.button(name).hover();
      await shown(name);
    }
    await p.button("Remove First Song from queue").hover();
    await shown("Remove");
    await page.mouse.move(0, 0);
    await shown("");
    // Keyboard focus shows the name too.
    for (let i = 0; i < 60 && !(await p.button("Shuffle").evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
    await shown("Shuffle");
    await page.close();
  },

  // Transform and opacity run off the main thread, which is what keeps motion at the screen's full rate.
  async "only transform and opacity animate"(browser) {
    for (const reducedMotion of ["no-preference", "reduce"]) {
      const page = await open(browser, newState(), { reducedMotion });
      const p = parts(page);
      await p.button("Play").waitFor();
      await page.evaluate(() => {
        window.animated = new Set();
        window.endless = new Set();
        const look = () => {
          for (const a of document.getAnimations()) {
            if (!a.effect.target?.closest(".music-room")) continue;
            for (const frame of a.effect.getKeyframes()) {
              for (const key of Object.keys(frame)) if (!["offset", "computedOffset", "easing", "composite"].includes(key)) window.animated.add(key);
            }
            if (a.playState === "running" && a.effect.getTiming().iterations === Infinity) window.endless.add(a.animationName);
          }
          requestAnimationFrame(look);
        };
        look();
      });
      await p.button("Play").click();
      await p.says("Playing");
      for (const name of ["Next track", "Shuffle", "Previous track", "Repeat: off", "Mute", "Remove Short Song from queue", "Pause"]) await p.button(name).click();
      await p.says("Paused");
      const seen = await page.evaluate(() => ({ animated: [...window.animated].sort(), endless: [...window.endless] }));
      if (reducedMotion === "reduce") {
        assert.deepEqual(seen, { animated: ["opacity"], endless: [] }, "reduced motion: nothing moves");
      } else {
        assert.deepEqual(seen.animated, ["opacity", "transform"]);
        assert.ok(seen.endless.includes("music-turn"), "the record turns while music plays");
      }
      await page.close();
    }
  },

  async "playlists: create, add, reorder, remove, rename, delete"(browser) {
    const state = { ...newState(), role: "reader" };
    const page = await open(browser, state);
    const l = playlists(page);
    await l.save(names[1], "New playlist", "  Morning  ");
    await l.says('"First Song" saved to "Morning".');
    assert.equal(await focused(page), "Save to playlist", "focus is not lost with the name field");
    await l.save(names[2], "Morning");
    await l.says('"Second Song" saved to "Morning".');
    await l.save(names[3], "Morning");
    await l.says('"Short Song" saved to "Morning".');
    await l.save(names[3], "Morning");
    await l.says('"Short Song" is already in "Morning".');
    assert.deepEqual(state.playlists, [{ id: id(101), name: "Morning", tracks: [id(1), id(2), id(3)] }]);

    // Reorder by keyboard: the focus stays on the pressed button, also at the end of the list.
    await l.show("Morning");
    await l.button("Move First Song down").focus();
    await page.keyboard.press("Enter");
    await l.says('"First Song" is now 2 of 3.');
    await page.keyboard.press("Enter");
    await l.says('"First Song" is now 3 of 3.');
    assert.equal(await focused(page), "Move First Song down");
    await page.keyboard.press("Enter");
    assert.deepEqual(await l.tracks(), [names[2], names[3], names[1]]);
    await l.button("Move Short Song up").click();
    await l.says('"Short Song" is now 1 of 3.');
    assert.deepEqual(state.playlists[0].tracks, [id(3), id(2), id(1)]);

    // TC-06-02: a new visit shows the same list in the same order.
    await page.reload();
    await l.show("Morning");
    assert.deepEqual(await l.tracks(), [names[3], names[2], names[1]]);

    await l.button("Remove Second Song from Morning").click();
    await l.says('"Second Song" removed from "Morning".');
    assert.equal(await focused(page), "Remove First Song from Morning");
    assert.deepEqual(await l.tracks(), [names[3], names[1]]);

    await l.button("Rename Morning").click();
    await l.field("New name").fill("   ");
    await page.keyboard.press("Enter");
    await l.says("Give the playlist a name.");
    await l.field("New name").fill("Evening");
    await page.keyboard.press("Enter");
    await l.says('Renamed to "Evening".');
    assert.deepEqual(await l.names(), ["Evening"]);
    assert.equal(await focused(page), "Rename Evening");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    assert.equal(await l.field("New name").count(), 0, "Escape cancels");

    await l.button("Delete Evening").click();
    assert.equal(await focused(page), "Cancel", "Enter twice deletes nothing");
    await page.keyboard.press("Enter");
    assert.equal(state.playlists.length, 1);
    await l.button("Delete Evening").click();
    await l.button("Delete playlist").click();
    await l.says('"Evening" deleted.');
    assert.deepEqual([await l.names(), state.playlists], [[], []]);
    await l.field("Playlist name").waitFor();
    assert.deepEqual(page.errors, []);
    await page.close();
  },

  async "playlists: play one, then all music again"(browser) {
    const state = { ...newState(), role: "reader", playlists: [{ id: id(50), name: "Two", tracks: [id(3), id(2), id(3)] }, { id: id(51), name: "Empty", tracks: [] }] };
    const page = await open(browser, state);
    const p = parts(page);
    const l = playlists(page);
    await l.show("Two");
    await l.button("Play Two").click();
    await p.title(3);
    await p.says("Playing");
    assert.deepEqual(await p.queue(), [names[3], names[2]], "a track that is twice in the list is queued once");
    await p.title(2); // the short song ends and the next one starts
    await p.button("Shuffle").click();
    await p.button("Shuffle").click();
    assert.deepEqual(await p.queue(), [names[3], names[2]], "shuffle off brings the playlist order back");
    await p.button("Show all music").click();
    assert.deepEqual(await p.queue(), Object.values(names));
    assert.ok(await page.evaluate(() => document.activeElement.matches(".music-queue .music-pick")), "focus is not lost");
    await p.title(2);
    await p.says("Playing");
    assert.equal(await p.button("Show all music").count(), 0);
    await l.show("Empty");
    await l.panel.getByText("No tracks in this playlist yet.").waitFor();
    assert.equal(await l.button("Play Empty").count(), 0);
    assert.deepEqual(page.errors, []);
    await page.close();
  },

  async "playlists: who sees what, and failures"(browser) {
    const visitor = await open(browser, newState());
    await playlists(visitor).panel.getByRole("link", { name: "Log in" }).click();
    await visitor.waitForURL("**/login");
    await visitor.close();

    const editor = await open(browser, { ...newState(), role: "editor" });
    await playlists(editor).panel.getByText("Playlists are for Reader accounts.").waitFor();
    assert.equal(await playlists(editor).panel.getByRole("button").count(), 0);
    await editor.close();

    const state = { ...newState(), role: "reader", refuse: 500, playlists: [{ id: id(50), name: "Two", tracks: [id(1), id(2)] }] };
    const page = await open(browser, state);
    const l = playlists(page);
    await l.panel.getByRole("alert").filter({ hasText: "Your playlists could not be loaded." }).waitFor();
    state.refuse = 0;
    await l.button("Try again").click();
    await l.show("Two");
    state.refuse = 401;
    await l.button("Move First Song down").click();
    await l.says("Your session has ended.");
    assert.deepEqual(await l.tracks(), [names[1], names[2]], "a refused change is not shown as done");
    state.refuse = 0;
    await l.button("Move First Song down").click();
    await l.says('"First Song" is now 2 of 2.');
    await page.close();
  },

  async "playlists: layouts and axe"(browser) {
    for (const width of [360, 768, 1280]) {
      const state = { ...newState(), role: "reader", playlists: [{ id: id(50), name: "Morning", tracks: [id(1), id(2), id(3)] }, { id: id(51), name: "W".repeat(100), tracks: [] }] };
      const page = await open(browser, state, { width, reducedMotion: "reduce" });
      const l = playlists(page);
      await l.show("Morning");
      await l.button("Rename Morning").click();
      await l.show("WWW");
      await l.button(`Delete ${"W".repeat(100)}`).click();
      await page.mouse.move(0, 0);
      // From the top, so the sticky category bar does not lie over the buttons being measured.
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await scan(page, `playlists at ${width}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `playlists: no sideways scroll at ${width}`);
      if (process.env.MUSIC_SHOTS) await page.screenshot({ path: path.join(process.env.MUSIC_SHOTS, `t2.08-playlists-${width}.png`), fullPage: true });
      await page.close();
    }
  },

  async "layouts and axe"(browser) {
    for (const width of [360, 768, 1280]) {
      const page = await open(browser, newState(), { width, reducedMotion: "reduce" });
      const p = parts(page);
      await p.button("Play").waitFor();
      await scan(page, `/music before playing at ${width}`);
      await p.button("Play").click();
      await p.says("Playing");
      await p.button("Shuffle").click();
      await p.button("Repeat: off").click();
      await p.button("Mute").click();
      await page.mouse.move(0, 0);
      await scan(page, `/music playing at ${width}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no sideways scroll at ${width}`);
      if (process.env.MUSIC_SHOTS) await page.screenshot({ path: path.join(process.env.MUSIC_SHOTS, `t2.06-music-${width}.png`), fullPage: true });
      await page.close();

      const home = await open(browser, newState(), { width, route: "/", reducedMotion: "reduce" });
      await home.getByRole("heading", { name: "Markets" }).waitFor();
      await home.waitForFunction(() => getComputedStyle(document.querySelector(".home-grid")).opacity === "1");
      await scan(home, `home at ${width}`);
      assert.ok(await home.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `home: no sideways scroll at ${width}`);
      if (process.env.MUSIC_SHOTS) await home.locator(".home-panels").screenshot({ path: path.join(process.env.MUSIC_SHOTS, `t2.06-home-${width}.png`) });
      await home.close();
    }
  },
};

(async () => {
  const browser = await chromium.launch();
  try {
    for (const [name, check] of Object.entries(checks)) {
      await check(browser);
      console.log(`ok: ${name}`);
    }
    console.log("Music browser checks passed");
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
