// T2.11 article editor checks in Chromium against a mocked API, with the staging security headers.
// Run from client/: npm run build -w client, then npx vite preview --port 4173 --strictPort,
// then node e2e/editor.cjs (Playwright and axe-core installed). EDITOR_SHOTS=<folder> also saves screenshots.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BASE = "http://localhost:4173";
const ID = "507f1f77bcf86cd799439013";
const { "Content-Security-Policy": csp } = require("../public/staticwebapp.config.json").globalHeaders;
// The preview server has no HTTPS, so only the upgrade rule is left out.
const POLICY = csp.replace("; upgrade-insecure-requests", "");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const CATEGORY = { id: "507f1f77bcf86cd799439012", name: "Technology", slug: "technology" };

const stored = (fields) => ({
  id: ID, title: "", summary: "", content: "", image: null, category: CATEGORY, author: { id: ID, name: "Test user" },
  status: "draft", lastEditedBy: ID, editHistory: [], publishedAt: null, scheduledFor: null, isBreaking: false,
  createdAt: "2026-12-20T00:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z", ...fields,
});

async function open(browser, width, api, route) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.setDefaultTimeout(10000);
  api.writes = [];
  api.problems = [];
  page.on("console", (message) => { if (/Content Security Policy/i.test(message.text())) api.problems.push(message.text()); });
  page.on("pageerror", (error) => api.problems.push(String(error)));
  await page.route((url) => url.origin === BASE && !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/assets/"), async (handler) => {
    const response = await handler.fetch();
    await handler.fulfill({ response, headers: { ...response.headers(), "content-security-policy": POLICY } });
  });
  await page.route("**/api/**", async (handler) => {
    const request = handler.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    if (pathname.endsWith("/auth/me")) return handler.fulfill({ json: { user: { name: "Test user", role: api.role ?? "editor" } } });
    if (pathname.endsWith("/auth/refresh")) return handler.fulfill({ status: 401, json: { error: "Unauthorized" } });
    if (pathname === "/api/categories") return handler.fulfill({ json: [CATEGORY] });
    if (pathname === "/api/media" && method === "POST") {
      await api.hold;
      if (api.uploadStatus) return handler.fulfill({ status: api.uploadStatus, json: { error: "Refused" } });
      return handler.fulfill({ status: 201, json: { id: "c".repeat(24), originalName: "new-cover.png", url: PNG } });
    }
    if (pathname === "/api/media") {
      const search = new URL(request.url()).searchParams.get("search");
      const media = [["a", "city.png"], ["d", "beach.png"]].filter(([, name]) => name.includes(search)).map(([id, originalName]) => ({ id: id.repeat(24), originalName, url: PNG }));
      return handler.fulfill({ json: { media, counts: { image: media.length, audio: 0 }, pagination: { page: 1, limit: 12, total: media.length, totalPages: Math.min(media.length, 1) } } });
    }
    if (pathname === "/api/admin/summary") return handler.fulfill({ status: 503, json: { error: "x" } }); // The CMS menu then shows no numbers (T3.29).
    if (!pathname.startsWith("/api/admin/articles")) return handler.fulfill({ json: { articles: [], items: [] } });
    if (method === "GET") {
      if (api.down) return handler.fulfill({ status: 500, json: { error: "x" } });
      if (pathname === "/api/admin/articles") {
        const search = new URL(request.url()).searchParams.get("search") ?? "";
        const articles = api.article?.title.toLowerCase().includes(search.toLowerCase()) ? [api.article] : [];
        return handler.fulfill({ json: { articles, pagination: { page: 1, limit: 10, total: articles.length, totalPages: articles.length } } });
      }
      return api.article && pathname.endsWith(ID) ? handler.fulfill({ json: { ...api.article, imageUrl: api.article.image && PNG } }) : handler.fulfill({ status: 404, json: { error: "Not found" } });
    }
    const action = pathname.split("/").pop();
    api.writes.push({ method, action, body: request.postDataJSON() });
    const refused = api.refuse?.(method, action);
    if (refused) return handler.fulfill({ status: refused, json: { error: "Refused" } });
    if (method === "PATCH" || action === "publish" || action === "unpublish") assert.equal(request.postDataJSON().updatedAt, api.article.updatedAt, "the change names the copy it started from");
    if (action === "publish" || action === "unpublish") api.article = { ...api.article, status: `${action}ed` };
    else api.article = stored({ ...api.article, ...request.postDataJSON(), category: CATEGORY });
    return handler.fulfill({ status: method === "POST" && action === "articles" ? 201 : 200, json: api.article });
  });
  await page.goto(`${BASE}${route}`);
  return page;
}

const axeSource = fs.readFileSync(require.resolve("axe-core"), "utf8");
async function scan(page, label) {
  // A control half under the fixed phone header would count as too small.
  await page.evaluate(() => scrollTo(0, 0));
  // A menu that is still fading out has too little contrast, so wait for the short animations.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect.getComputedTiming().endTime < 1000).map((a) => a.finished)));
  // Through the debugger, because the page's own policy blocks injected scripts.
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
      const api = {};
      const page = await open(browser, width, api, "/admin/edit");
      const body = page.getByRole("textbox", { name: "Article content" });
      const button = (name) => page.getByRole("button", { name, exact: true });
      // On a phone the menu is behind a button (T3.29).
      const openMenu = async () => { if (width < 768) await page.getByRole("button", { name: "Open the CMS menu" }).click(); };
      const says = (text) => page.locator(".cms-feedback").filter({ hasText: text }).waitFor();
      const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll at ${width}`);
      const shot = (name) => process.env.EDITOR_SHOTS && page.screenshot({ path: path.join(process.env.EDITOR_SHOTS, `editor-${name}-${width}.png`), fullPage: true });

      const toast = page.locator(".cms-toast");
      const pops = async (text) => {
        await toast.filter({ hasText: text }).waitFor();
        assert.equal(await toast.count(), 1);
        const box = await toast.boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width, `pop-up fits at ${width}`);
      };

      // Write and format with the keyboard only.
      await page.getByLabel("Title").fill("First title");
      await page.getByLabel("Summary").fill("Short summary");
      await page.getByLabel("Category").selectOption(CATEGORY.id);

      // The cover is chosen from pictures (T3.29). A search in the window never saves the article.
      const covers = page.getByRole("dialog", { name: "Choose a cover picture" });
      await button("Choose picture").click();
      await covers.getByText("2 pictures").waitFor();
      await scan(page, `cover window at ${width}`);
      await covers.getByRole("searchbox").fill("city");
      await page.keyboard.press("Enter");
      await covers.getByText('1 picture matching "city"').waitFor();
      await shot("covers");
      await covers.getByRole("button", { name: "city.png" }).click();
      await covers.waitFor({ state: "hidden" });
      assert.equal(await page.evaluate(() => document.activeElement.textContent), "Change picture", "focus returns to the button");
      await button("Save draft").click();
      await says("Write the article body first.");
      assert.equal(api.writes.length, 0);
      await button("Bold").focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => document.activeElement.matches(".tiptap"));
      await page.keyboard.type("Bold text");
      assert.equal(await button("Bold").getAttribute("aria-pressed"), "true");
      await page.keyboard.press("Control+b");
      // Ctrl+B is only Bold: it must not open or close the CMS menu (T3.29).
      assert.equal(await page.getByRole("navigation", { name: "CMS" }).isVisible(), width >= 768);
      await page.keyboard.press("Enter");
      await page.keyboard.type("See Link me");

      // Links: needs a selection, https only, and Enter in the box never saves the article.
      const link = page.getByLabel("Link URL");
      await button("Link").click();
      await link.fill("https://example.com/story");
      await link.press("Enter");
      await page.getByText("Select the text to link first.").waitFor();
      await body.focus();
      while (await page.evaluate(() => getSelection().toString()) !== "Link me") await page.keyboard.press("Shift+ArrowLeft");
      // The editor reads the new selection just after the key press.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await link.fill("javascript:alert(1)");
      await link.press("Enter");
      await page.getByText("Enter a valid HTTPS URL.").waitFor();
      await link.fill("https://example.com/story");
      await link.press("Enter");
      assert.equal(api.writes.length, 0);
      await scan(page, `filled editor at ${width}`);
      await fits();

      // Publishing fails after the draft was created: the text stays and a retry makes no second article.
      api.refuse = (method, action) => action === "publish" && 500;
      await button("Publish now").click();
      await says("please try again");
      await page.waitForURL(`**/admin/edit/${ID}`);
      assert.match(await body.innerText(), /Link me/);
      assert.equal(await toast.count(), 0, "no confirmation after a failure");
      api.refuse = null;
      // The page scrolls to the message first; a click during that scroll can miss the button in WebKit.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await button("Publish now").click();
      await says("Published.");
      await pops("Published.");
      await page.waitForFunction(() => getComputedStyle(document.querySelector(".cms-toast")).opacity === "1"); // faded in
      await scan(page, `pop-up at ${width}`);
      await shot("toast");
      assert.deepEqual(api.writes.map(({ method, action }) => `${method} ${action}`), ["POST articles", "POST publish", "POST publish"]);
      assert.equal(api.writes[0].body.content, '<p><strong>Bold text</strong></p><p>See <a href="https://example.com/story">Link me</a></p>');
      assert.equal(api.writes[0].body.image, "a".repeat(24));
      assert.ok(await page.locator(".cms-feedback").evaluate((el) => el === document.activeElement), "focus moves to the result");
      assert.equal(await button("Unpublish").count(), 0, "an Editor cannot unpublish");

      // The session ends: the text stays. Only the changed field is sent.
      await page.getByLabel("Title").fill("Second title");
      await says("Unsaved changes");
      api.refuse = () => 401;
      await button("Save changes").click();
      await says("Log in again in another browser tab");
      assert.equal(await page.getByLabel("Title").inputValue(), "Second title");
      await scan(page, `failed save at ${width}`);
      api.refuse = null;
      await button("Save changes").click();
      await says("Changes saved.");
      assert.deepEqual(api.writes.at(-1).body, { title: "Second title", updatedAt: api.article.updatedAt });

      // Someone else saved the article meanwhile (T1.20): the save is refused and the text stays.
      api.refuse = () => 409;
      await page.getByLabel("Title").fill("Third title");
      await button("Save changes").click();
      await says("changed by someone else");
      assert.equal(await page.getByLabel("Title").inputValue(), "Third title");
      await page.getByLabel("Title").fill("Second title");
      api.refuse = null;

      // Preview shows what readers get.
      await button("Preview").click();
      const preview = page.getByRole("region", { name: "Preview" });
      assert.equal(await preview.locator(".article-body").innerHTML(), '<p><strong>Bold text</strong></p><p>See <a href="https://example.com/story">Link me</a></p>');
      await scan(page, `preview at ${width}`);
      await fits();
      await shot("preview");

      // Upload a cover without leaving the article (T2.26): a failure leaves the window open, Enter
      // uploads, and the window cannot be closed while the file is on its way.
      const picker = page.getByLabel("Image file");
      const file = (name) => ({ name, mimeType: "image/png", buffer: Buffer.from(PNG.split(",")[1], "base64") });
      const openUpload = async () => {
        await page.getByRole("button", { name: /^(Choose|Change) picture$/ }).click();
        await covers.getByRole("tab", { name: "Upload" }).click();
      };
      const writes = api.writes.length;
      await openUpload();
      await picker.setInputFiles(file("new-cover.png"));
      api.uploadStatus = 503;
      await button("Upload").click();
      await page.getByText("The file could not be uploaded.").waitFor();
      await scan(page, `failed upload at ${width}`);
      await shot("upload");
      api.uploadStatus = 0;
      let release;
      api.hold = new Promise((resolve) => { release = resolve; });
      await page.getByLabel("Alt text").fill("New cover");
      await page.keyboard.press("Enter");
      await page.getByText("Uploading...").waitFor();
      await page.keyboard.press("Escape");
      await button("Close").click();
      assert.ok(await covers.isVisible(), "the window waits for the upload");
      release();
      await covers.waitFor({ state: "hidden" });
      assert.equal(api.writes.length, writes);
      await says("Unsaved changes");
      await preview.locator("img").waitFor();
      await scan(page, `uploaded cover at ${width}`);
      await fits();
      await button("Save changes").click();
      await says("Changes saved.");
      assert.deepEqual(api.writes.at(-1).body, { image: "c".repeat(24), updatedAt: api.article.updatedAt });

      // Remove leaves the article without a cover.
      await button("Remove").click();
      await button("Choose picture").waitFor();
      assert.equal(await preview.locator("img").count(), 0);
      await button("Save changes").click();
      await says("Changes saved.");
      assert.deepEqual(api.writes.at(-1).body, { image: null, updatedAt: api.article.updatedAt });

      // An upload that finishes after moving to another article does not change that article.
      await openMenu();
      await page.getByRole("navigation", { name: "CMS" }).getByRole("link", { name: "New article" }).click();
      await page.getByRole("heading", { name: "New article" }).waitFor();
      await page.goBack();
      await page.getByRole("heading", { name: "Edit article" }).waitFor();
      api.hold = new Promise((resolve) => { release = resolve; });
      await openUpload();
      await picker.setInputFiles(file("late.png"));
      await button("Upload").click();
      await page.getByText("Uploading...").waitFor();
      await page.goForward();
      await page.getByRole("heading", { name: "New article" }).waitFor();
      await button("Choose picture").waitFor();
      const answered = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith("/api/media"));
      release();
      await answered;
      await page.evaluate(() => new Promise((done) => setTimeout(done, 100)));
      assert.equal(await button("Change picture").count(), 0);
      await page.goBack();
      await page.getByRole("heading", { name: "Edit article" }).waitFor();
      await page.getByLabel("Title").waitFor();

      // Leaving with unsaved text asks first: menu link, then Back.
      await page.getByLabel("Title").fill("Third title");
      const menu = page.getByRole("navigation", { name: "CMS" });
      await openMenu();
      await menu.getByRole("link", { name: "Articles" }).click();
      const dialog = page.getByRole("alertdialog", { name: "Leave without saving?" });
      await dialog.waitFor();
      await scan(page, `leave question at ${width}`);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await page.getByLabel("Title").inputValue(), "Third title");
      await openMenu();
      await menu.getByRole("link", { name: "Articles" }).click();
      await dialog.getByRole("button", { name: "Leave" }).click();
      await page.getByRole("heading", { name: "Articles", exact: true }).waitFor();

      // The list opens the saved article; "New article" from there is empty.
      await page.getByText("1 article", { exact: true }).waitFor();
      await scan(page, `list at ${width}`);
      await page.getByRole("searchbox").fill("nothing-like-this");
      await page.keyboard.press("Enter");
      await page.getByText('0 articles matching "nothing-like-this"').waitFor();
      await scan(page, `no match at ${width}`);
      await button("Show all articles").click();
      await page.getByText("1 article", { exact: true }).waitFor();
      await page.getByRole("searchbox").fill("SECOND");
      await page.keyboard.press("Enter");
      await page.getByText('1 article matching "SECOND"').waitFor();
      await shot("list");
      await fits();
      await page.getByRole("link", { name: "Second title", exact: true }).click();
      await page.getByRole("heading", { name: "Edit article" }).waitFor(); // the list has a search box labelled "title" too
      await page.getByLabel("Title").waitFor();
      assert.equal(await page.getByLabel("Title").inputValue(), "Second title");
      await page.getByLabel("Title").fill("Fourth title");
      await page.goBack();
      await dialog.waitFor();
      await dialog.getByRole("button", { name: "Keep editing" }).click();
      assert.equal(await page.getByLabel("Title").inputValue(), "Fourth title");
      await button("Save changes").click();
      await says("Changes saved.");
      await openMenu();
      await menu.getByRole("link", { name: "New article" }).click();
      await page.getByRole("heading", { name: "New article" }).waitFor();
      // For a moment the old article is still drawn, in WebKit long enough to be read.
      await page.waitForFunction(() => document.getElementById("article-title")?.value === "");
      await shot("new");

      // Older plain text keeps its paragraphs; stored attack HTML never runs; an Admin can unpublish.
      api.role = "admin";
      api.article = stored({ title: "Old", summary: "S", status: "published", content: "One\n\nTwo" });
      await page.goto(`${BASE}/admin/edit/${ID}`);
      await body.waitFor();
      assert.equal(await body.locator("p").count(), 2);
      await button("Unpublish").click();
      await says("Unpublished.");
      await pops("Unpublished.");
      await page.getByLabel("Title").fill("Older");
      await button("Save changes").click();
      await pops("Changes saved.");
      await button("Publish now").waitFor();
      api.article = stored({ title: "Bad", summary: "S", content: '<p><b>Safe</b></p><a>x</a><img src="x" onerror="window.hacked=1"><script>window.hacked=1</script>' });
      await page.reload();
      await body.waitFor();
      await button("Preview").click();
      await preview.waitFor();
      assert.equal(await page.getByText("Unsaved changes").count(), 0, "opening is not editing");
      assert.equal(await page.evaluate(() => window.hacked), undefined);
      await page.getByLabel("Title").fill("Better");
      await button("Save draft").click();
      await says("Saved as draft.");
      await pops("Saved as draft.");
      await toast.waitFor({ state: "detached" });
      await says("Saved as draft.");

      // Missing article, API failure and recovery.
      await page.goto(`${BASE}/admin/edit/${"b".repeat(24)}`);
      await page.getByText("This article does not exist.").waitFor();
      api.down = true;
      await page.goto(`${BASE}/admin/edit/${ID}`);
      await page.getByText("The editor could not be loaded.").waitFor();
      await scan(page, `error at ${width}`);
      api.down = false;
      await button("Try again").click();
      await body.waitFor();

      // Pasted text: only a full https address becomes a link, and a link that was copied stays one.
      await page.goto(`${BASE}/admin/edit`);
      await body.click();
      await body.evaluate((element) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData("text/html", '<p>Visit cyber.gov.au, http://example.org or me@example.com, then https://example.com/story and <a href="https://example.net/copied">copied</a>.</p>');
        element.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
      });
      await body.getByText("Visit cyber.gov.au").waitFor();
      assert.deepEqual(await body.locator("a").evaluateAll((links) => links.map((a) => a.getAttribute("href"))),
        ["https://example.com/story", "https://example.net/copied"], "pasted links");

      assert.deepEqual(api.problems, [], "no security policy or page errors");
      await page.close();
      console.log("Article editor checks passed at", width);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
