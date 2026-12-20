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
    if (!url.pathname.startsWith("/api/media")) return route.fulfill({ json: [] });
    if (api.down) return route.fulfill({ status: 503, json: { error: "Media storage is unavailable" } });
    if (route.request().method() === "DELETE") {
      const id = url.pathname.split("/").pop();
      api.deletes.push(id);
      if (api.deleteStatus) return route.fulfill({ status: api.deleteStatus, json: { error: "Refused" } });
      api.files = api.files.filter((file) => file.id !== id);
      return route.fulfill({ status: 204 });
    }
    const search = url.searchParams.get("search").toLowerCase();
    const number = Number(url.searchParams.get("page"));
    const found = api.files.filter((file) => file.originalName.toLowerCase().includes(search));
    return route.fulfill({ json: {
      media: found.slice((number - 1) * LIMIT, number * LIMIT),
      pagination: { page: number, limit: LIMIT, total: found.length, totalPages: Math.ceil(found.length / LIMIT) },
    } });
  });
  await page.goto(`${BASE}/admin/media`);
  return page;
}

const axeSource = fs.readFileSync(require.resolve("axe-core"), "utf8");
async function scan(page, label) {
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
      const api = { files: makeFiles(), deletes: [] };
      const page = await open(browser, width, api);
      const status = page.locator(".cms-media [role=status]");
      const says = (text) => status.filter({ hasText: text }).waitFor();
      const card = (name) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
      const focused = () => page.evaluate(() => document.activeElement.textContent);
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
      assert.equal(await focused(), "Cancel");
      await scan(page, `confirmation at ${width}`);
      if (process.env.MEDIA_SHOTS) await page.screenshot({ path: path.join(process.env.MEDIA_SHOTS, `media-confirm-${width}.png`) });
      await page.keyboard.press("Enter");
      assert.equal(await focused(), "Delete photo-1.png");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Escape");
      assert.equal(await focused(), "Delete photo-1.png");
      assert.equal(api.deletes.length, 0);

      // A file in use stays, with the reason; the same card can then be retried.
      api.deleteStatus = 409;
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await page.getByRole("alert").filter({ hasText: "used by an article or a music track" }).waitFor();
      await scan(page, `refused deletion at ${width}`);
      api.deleteStatus = 0;
      await page.keyboard.press("Enter");
      await says("photo-1.png deleted. 12 files");
      assert.equal(await card("photo-1.png").count(), 0);
      assert.ok(await status.evaluate((el) => el === document.activeElement), "focus moves to the status line");

      // Search, no match, clear.
      await page.getByRole("searchbox").fill("interview");
      await page.keyboard.press("Enter");
      await says('1 file matching "interview"');
      await page.getByRole("searchbox").fill("nothing-like-this");
      await page.keyboard.press("Enter");
      await says('0 files matching "nothing-like-this"');
      await scan(page, `no match at ${width}`);
      await page.getByRole("button", { name: "Show all files" }).click();
      await says("12 files");

      // Deleting the last file of the last page goes back one page.
      api.files = makeFiles();
      await page.reload();
      await page.getByRole("button", { name: "Next" }).click();
      await says("13 files, page 2 of 2");
      await page.getByRole("button", { name: "Delete photo-13.png" }).click();
      await page.getByRole("button", { name: "Delete permanently" }).click();
      await says("photo-13.png deleted. 12 files");
      assert.equal(await page.locator(".cms-media-item").count(), LIMIT);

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
