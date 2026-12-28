// T2.13 media library checks in Chromium against a mocked API.
// Run from client/: npm run build -w client, then npx vite preview --port 4173 --strictPort,
// then node e2e/media.cjs (Playwright and axe-core installed). MEDIA_SHOTS=<folder> also saves screenshots.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BASE = "http://localhost:4173";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const LIMIT = 12;

const makeFiles = () => Array.from({ length: 13 }, (_, i) => ({
  id: String(i + 1).padStart(24, "0"),
  originalName: i === 1 ? "interview.mp3" : `photo-${i + 1}${i === 2 ? "-with-a-very-long-unbroken-file-name".repeat(4) : ""}.png`,
  kind: i === 1 ? "audio" : "image",
  contentType: i === 1 ? "audio/mpeg" : "image/png",
  sizeBytes: 102400,
  altText: i ? "" : "First photo",
  uploadedBy: "507f1f77bcf86cd799439011",
  createdAt: "2026-12-19T00:00:00.000Z",
  updatedAt: "2026-12-19T00:00:00.000Z",
  url: i === 3 ? "data:image/png;base64,broken" : PNG,
}));

async function open(browser, width, api) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.setDefaultTimeout(10000);
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/auth/me")) return route.fulfill({ json: { user: { name: "Test user", role: "editor" } } });
    if (url.pathname === "/api/admin/summary") api.summaries += 1;
    if (url.pathname === "/api/admin/summary") return route.fulfill({ status: 503, json: { error: "x" } }); // The CMS menu then shows no numbers (T3.29).
    if (!url.pathname.startsWith("/api/media")) return route.fulfill({ json: [] });
    if (api.down) return route.fulfill({ status: 503, json: { error: "Media storage is unavailable" } });
    if (route.request().method() === "DELETE") {
      const id = url.pathname.split("/").pop();
      api.deletes.push(id);
      if (api.deleteStatus === 503) api.files.find((file) => file.id === id).deleting = true;
      if (api.deleteStatus) return route.fulfill({ status: api.deleteStatus, json: { error: "Refused" } });
      api.files = api.files.filter((file) => file.id !== id);
      return route.fulfill({ status: 204 });
    }
    if (route.request().method() === "POST") {
      const sent = route.request().postDataBuffer().toString("latin1");
      api.uploads.push(sent);
      await api.hold;
      if (api.uploadStatus) return route.fulfill({ status: api.uploadStatus, json: { error: "Refused" } });
      const item = { ...makeFiles()[0], id: "f".repeat(24), originalName: /filename="([^"]+)"/.exec(sent)[1] };
      api.files = [item, ...api.files];
      return route.fulfill({ status: 201, json: item });
    }
    const search = url.searchParams.get("search").toLowerCase();
    const number = Number(url.searchParams.get("page"));
    const limit = Number(url.searchParams.get("limit"));
    const kind = url.searchParams.get("kind");
    const named = api.files.filter((file) => file.originalName.toLowerCase().includes(search));
    const count = (name) => named.filter((file) => file.kind === name).length;
    const found = named.filter((file) => !kind || file.kind === kind);
    return route.fulfill({ json: {
      media: found.slice((number - 1) * limit, number * limit),
      counts: { image: count("image"), audio: count("audio") },
      pagination: { page: number, limit, total: found.length, totalPages: Math.ceil(found.length / limit) },
    } });
  });
  await page.goto(`${BASE}/admin/media`);
  return page;
}

const axeSource = fs.readFileSync(require.resolve("axe-core"), "utf8");
async function scan(page, label) {
  // A screen that is still fading in has too little contrast, so wait for the short animations.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect.getComputedTiming().endTime < 1000).map((a) => a.finished)));
  await page.evaluate(axeSource);
  const found = await page.evaluate(async () => (await window.axe.run(document, {
    runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
  })).violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(", ")}`));
  assert.deepEqual(found, [], label);
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [360, 768, 1280]) {
      const api = { files: makeFiles(), deletes: [], uploads: [], summaries: 0 };
      const page = await open(browser, width, api);
      const status = page.locator(".cms-media [role=status]").first();
      const says = (text) => status.filter({ hasText: text }).waitFor();
      const card = (name) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
      // The dialog moves focus just after it opens or closes.
      const focused = (text) => page.waitForFunction((expected) => document.activeElement.textContent === expected, text, { timeout: 5000 });
      const dialog = page.getByRole("alertdialog", { name: "Delete this file?" });
      const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll at ${width}`);

      // List, pages, broken preview and layout.
      await says("13 files, page 1 of 2");
      assert.equal(await page.locator(".cms-media-item").count(), LIMIT);
      await page.locator(".cms-media-item").nth(3).scrollIntoViewIfNeeded();
      await page.getByText("Preview unavailable").waitFor();
      await fits();
      await scan(page, `list at ${width}`);
      if (process.env.MEDIA_SHOTS) await page.screenshot({ path: path.join(process.env.MEDIA_SHOTS, `media-${width}.png`), fullPage: true });

      // Keyboard only: Enter twice cancels, Escape cancels, focus returns to Delete each time.
      const remove = page.getByRole("button", { name: "Delete photo-1.png", exact: true });
      await remove.focus();
      await page.keyboard.press("Enter");
      await focused("Cancel");
      await scan(page, `confirmation at ${width}`);
      if (process.env.MEDIA_SHOTS) await page.screenshot({ path: path.join(process.env.MEDIA_SHOTS, `media-confirm-${width}.png`) });
      await page.keyboard.press("Enter");
      await focused("Delete photo-1.png");
      await page.keyboard.press("Enter");
      await focused("Cancel");
      await page.keyboard.press("Escape");
      await focused("Delete photo-1.png");
      assert.equal(api.deletes.length, 0);

      // A file in use stays, with the reason; the same card can then be retried.
      api.deleteStatus = 409;
      await page.keyboard.press("Enter");
      await focused("Cancel");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await page.getByRole("alert").filter({ hasText: "used by an article or a music track" }).waitFor();
      await scan(page, `refused deletion at ${width}`);
      api.deleteStatus = 0;
      const { summaries } = api;
      await page.keyboard.press("Enter");
      await says("photo-1.png deleted. 12 files");
      assert.equal(api.summaries, summaries + 1); // the numbers in the menu are read again
      assert.equal(await card("photo-1.png").count(), 0);
      await page.locator(".cms-toast").filter({ hasText: "photo-1.png deleted." }).waitFor();
      await page.waitForFunction(() => getComputedStyle(document.querySelector(".cms-toast")).opacity === "1"); // faded in
      await scan(page, `pop-up at ${width}`);
      if (process.env.MEDIA_SHOTS) await page.screenshot({ path: path.join(process.env.MEDIA_SHOTS, `media-toast-${width}.png`) });
      assert.ok(await status.evaluate((el) => el === document.activeElement), "focus moves to the status line");

      // Tabs by kind (T3.29): each shows its number, the arrow keys move between them, and the search stays.
      const tab = (name) => page.getByRole("tab", { name });
      const chosen = (name) => page.waitForFunction((text) => document.querySelector('[role="tab"][aria-selected="true"]').textContent.startsWith(text), name);
      await tab("Pictures 11").waitFor();
      await tab("Audio 1").click();
      await says("1 audio file");
      assert.equal(await page.locator(".cms-media-item").count(), 1);
      await scan(page, `audio tab at ${width}`);
      await page.keyboard.press("ArrowLeft");
      await chosen("Pictures");
      await says("11 pictures");
      await page.getByRole("searchbox").fill("photo-1");
      await tab("All").click(); // before the search has started
      await page.waitForTimeout(400); // the delayed search must not bring the old tab back
      await says('4 files matching "photo-1"');
      await page.getByRole("searchbox").fill("");
      await says("12 files");

      // Preview: a click on the card opens it, the arrows and buttons move, and Escape gives the focus back.
      const viewer = (name) => page.getByRole("dialog", { name });
      await page.getByRole("button", { name: "photo-5.png", exact: true }).focus();
      await page.keyboard.press("Enter");
      await viewer("photo-5.png").getByText("1 x 1 px").waitFor();
      await scan(page, `preview at ${width}`);
      await fits();
      if (process.env.MEDIA_SHOTS) await page.screenshot({ path: path.join(process.env.MEDIA_SHOTS, `media-preview-${width}.png`) });
      await page.keyboard.press("ArrowRight");
      await viewer("photo-6.png").waitFor();
      await page.getByRole("button", { name: "Previous file" }).click();
      await viewer("photo-5.png").waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      await focused("photo-5.png");
      // At the first file Previous is off but keeps the focus. Audio has a player, a broken picture says so.
      await page.getByRole("button", { name: "interview.mp3", exact: true }).click();
      await viewer("interview.mp3").locator("audio[controls]").waitFor();
      await scan(page, `audio preview at ${width}`);
      await page.getByRole("button", { name: "Previous file" }).focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => document.activeElement.getAttribute("aria-label") === "Previous file" && document.activeElement.getAttribute("aria-disabled") === "true");
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      await page.getByRole("button", { name: "photo-4.png", exact: true }).click();
      await viewer("photo-4.png").getByText("could not be shown").waitFor();
      // Delete inside the preview closes both windows and moves the focus to the status line.
      await viewer("photo-4.png").getByRole("button", { name: "Delete" }).click();
      await page.getByRole("button", { name: "Delete permanently" }).click();
      await says("photo-4.png deleted. 11 files");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      await page.waitForFunction(() => document.activeElement.getAttribute("role") === "status");
      api.files = makeFiles().slice(1); // photo-4 is back
      await page.reload();
      await says("12 files");

      // Search, no match, clear.
      await page.getByRole("searchbox").fill("interview");
      await page.keyboard.press("Enter");
      await says('1 file matching "interview"');
      await page.getByRole("searchbox").fill("nothing-like-this"); // starts without Enter
      await says('0 files matching "nothing-like-this"');
      await scan(page, `no match at ${width}`);
      await page.getByRole("button", { name: "Show all files" }).click();
      await says("12 files");

      // Upload (T2.26): nothing chosen, wrong type, refused by the API, then a retry with the same file.
      const uploadWindow = page.getByRole("button", { name: "Upload", exact: true });
      await uploadWindow.click();
      const form = page.getByRole("group", { name: "Upload a file" });
      const picker = form.getByLabel("File", { exact: true });
      const uploadButton = form.getByRole("button", { name: "Upload" });
      const formSays = (text) => form.getByText(text).waitFor();
      const image = { name: "new-photo.png", mimeType: "image/png", buffer: Buffer.from(PNG.split(",")[1], "base64") };
      await uploadButton.click();
      await formSays("Choose a file first.");
      await picker.setInputFiles({ ...image, name: "page.svg" });
      await uploadButton.click();
      await formSays("Choose a JPG, PNG or WebP image, or an MP3 file.");
      assert.equal(api.uploads.length, 0);
      await scan(page, `refused upload at ${width}`);
      await picker.setInputFiles(image);
      await form.getByLabel("Alt text").fill("A new photo");
      api.uploadStatus = 415;
      await uploadButton.click();
      await formSays("does not match its file type");
      api.uploadStatus = 0;
      // A search is open and the button is pressed twice: one upload, and the new file is shown.
      await page.keyboard.press("Escape");
      await form.waitFor({ state: "hidden" });
      await page.getByRole("searchbox").fill("interview");
      await page.getByRole("searchbox").press("Enter");
      await says('1 file matching "interview"');
      await uploadWindow.click();
      await picker.setInputFiles(image);
      await form.getByLabel("Alt text").fill("A new photo");
      let release;
      api.hold = new Promise((resolve) => { release = resolve; });
      await uploadButton.focus();
      await page.keyboard.press("Enter");
      await formSays("Uploading...");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Escape"); // the window stays while a file is on its way
      await formSays("Uploading...");
      release();
      await form.waitFor({ state: "hidden" });
      await page.locator(".cms-toast").filter({ hasText: "new-photo.png uploaded." }).waitFor();
      assert.equal(api.uploads.length, 2);
      assert.match(api.uploads[1], /name="altText"\r\n\r\nA new photo\r\n/);
      await says("new-photo.png uploaded. 13 files, page 1 of 2");
      await card("new-photo.png").waitFor();
      assert.equal(await page.getByRole("searchbox").inputValue(), "");
      await focused("Upload"); // focus is back on the button that opened the window
      await scan(page, `uploaded at ${width}`);
      await fits();
      if (process.env.MEDIA_SHOTS) await page.screenshot({ path: path.join(process.env.MEDIA_SHOTS, `media-upload-${width}.png`) });

      // Deleting the last file of the last page goes back one page.
      api.files = makeFiles();
      await page.reload();
      await page.getByRole("button", { name: "Next" }).click();
      await says("13 files, page 2 of 2");
      await page.getByRole("button", { name: "Delete photo-13.png" }).click();
      await page.getByRole("button", { name: "Delete permanently" }).click();
      await says("photo-13.png deleted. 12 files");
      assert.equal(await page.locator(".cms-media-item").count(), LIMIT);

      // Storage fails during a deletion (T1.20): the file stays listed, says so, and can be deleted again.
      api.deleteStatus = 503;
      await page.getByRole("button", { name: "Delete photo-1.png", exact: true }).click();
      await page.getByRole("button", { name: "Delete permanently" }).click();
      await dialog.getByRole("alert").waitFor();
      await page.reload();
      await card("photo-1.png").getByText("Deleting this file did not finish. Delete it again.").waitFor();
      await scan(page, `unfinished deletion at ${width}`);
      await fits();
      api.deleteStatus = 0;
      await page.getByRole("button", { name: "Delete photo-1.png", exact: true }).click();
      await page.getByRole("button", { name: "Delete permanently" }).click();
      await says("photo-1.png deleted.");

      // Empty library, then an API failure and recovery.
      api.files = [];
      await page.reload();
      await page.getByText("No media has been uploaded yet.").waitFor();
      await scan(page, `empty at ${width}`);
      api.down = true;
      await page.reload();
      await page.getByRole("alert").filter({ hasText: "could not be loaded" }).waitFor();
      await scan(page, `error at ${width}`);
      api.down = false;
      api.files = makeFiles();
      await page.getByRole("button", { name: "Try again" }).click();
      await says("13 files");
      await fits();
      await page.close();
      console.log("Media library checks passed at", width);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
