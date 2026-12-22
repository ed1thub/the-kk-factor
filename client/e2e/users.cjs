// T2.28 user and role management checks in Chromium against a mocked API.
// Run from client/: npm run build -w client, then npx vite preview --port 4173 --strictPort,
// then node e2e/users.cjs (Playwright and axe-core installed). USERS_SHOTS=<folder> also saves screenshots.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BASE = "http://localhost:4173";
const axeSource = fs.readFileSync(require.resolve("axe-core"), "utf8");
const people = () => [
  { id: "u1", name: "Ada Admin", email: "ada@example.com", role: "admin" },
  { id: "u2", name: "Ben Reader", email: "a.very.long.address.for.ben.reader@mail.example.com", role: "reader" },
];

// `patch` answers a role change; by default it works.
async function open(browser, { width = 1280, role = "admin", patch, listStatus = 200, pages = 1 } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  const users = people();
  page.changes = [];
  page.lists = [];
  let me = { ...users[0], role };
  await page.route((url) => url.origin !== BASE, (route) => route.abort());
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { user: me } });
    if (url.pathname === "/api/admin/users") {
      page.lists.push(url.searchParams);
      if (listStatus !== 200) return route.fulfill({ status: listStatus, json: { error: "x" } });
      const search = url.searchParams.get("search");
      const found = users.filter((user) => !search || user.name.toLowerCase().includes(search.toLowerCase()));
      return route.fulfill({ json: { users: found, pagination: { page: Number(url.searchParams.get("page")), limit: 20, total: found.length, totalPages: pages } } });
    }
    if (request.method() === "PATCH") {
      const user = users.find(({ id }) => url.pathname.endsWith(`/${id}`));
      page.changes.push([user.id, request.postDataJSON()]);
      if (patch) return route.fulfill(patch);
      user.role = request.postDataJSON().role;
      if (user.id === me.id) me = { ...me, role: user.role };
      return route.fulfill({ json: user });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto(`${BASE}/admin/users`);
  return page;
}

const row = (page, name) => page.getByRole("listitem").filter({ hasText: name });
const status = (page, text) => page.locator("main [role=status]").filter({ hasText: text }).waitFor({ timeout: 5000 });

const checks = {
  async "an Admin finds a user and changes the role"(browser) {
    const page = await open(browser);
    await page.getByRole("navigation", { name: "CMS" }).getByRole("link", { name: "Users" }).waitFor();
    await status(page, "2 users");
    await page.getByLabel("Search by name or email").fill("ben");
    await page.keyboard.press("Enter");
    await status(page, '1 user matching "ben"');
    await row(page, "Ben Reader").getByLabel("Role").selectOption("Editor");
    assert.equal(page.changes.length, 0, "nothing is saved before the confirmation");
    const confirm = page.getByRole("group", { name: "Change Ben Reader from Reader to Editor?" });
    await confirm.getByRole("button", { name: "Change role" }).click();
    await status(page, "Ben Reader is now an Editor");
    assert.deepEqual(page.changes, [["u2", { role: "editor" }]]);
    assert.equal(await confirm.count(), 0);
    assert.equal(await row(page, "Ben Reader").getByLabel("Role").inputValue(), "editor");
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("role")), "status");
  },

  async "Escape or Cancel leaves the role as it was"(browser) {
    const page = await open(browser);
    const select = row(page, "Ben Reader").getByLabel("Role");
    await select.selectOption("Admin");
    await page.getByText("Admins can change every account").waitFor();
    await page.getByRole("button", { name: "Cancel" }).click();
    assert.equal(await select.inputValue(), "reader");
    assert.ok(await select.evaluate((element) => element === document.activeElement));
    await select.selectOption("Admin");
    await page.getByRole("button", { name: "Change role" }).focus();
    await page.keyboard.press("Escape");
    assert.equal(await select.inputValue(), "reader");
    assert.equal(page.changes.length, 0);
  },

  async "the last Admin is told why nothing changed"(browser) {
    const page = await open(browser, { patch: { status: 409, json: { error: "x" } } });
    await row(page, "Ada Admin").getByLabel("Role").selectOption("Reader");
    await page.getByText("This is your own account").waitFor();
    await page.getByRole("button", { name: "Change role" }).click();
    await page.getByRole("alert").filter({ hasText: "There must be at least one Admin" }).waitFor();
  },

  async "an Admin who gives up the role leaves the page at once"(browser) {
    const page = await open(browser);
    await row(page, "Ada Admin").getByLabel("Role").selectOption("Editor");
    await page.getByRole("button", { name: "Change role" }).click();
    await page.getByText("Only Admins can manage users").waitFor();
  },

  async "an Editor sees no Users link and no accounts"(browser) {
    const page = await open(browser, { role: "editor" });
    await page.getByText("Only Admins can manage users").waitFor();
    assert.equal(await page.getByRole("link", { name: "Users" }).count(), 0);
    assert.equal(page.lists.length, 0);
  },

  async "a failed list can be tried again, and pages work"(browser) {
    const failed = await open(browser, { listStatus: 500 });
    await failed.getByRole("alert").filter({ hasText: "The users could not be loaded" }).waitFor();
    await failed.getByRole("button", { name: "Try again" }).click();
    await failed.getByRole("alert").waitFor();
    assert.equal(failed.lists.length, 2);
    const paged = await open(browser, { pages: 2 });
    await paged.getByRole("button", { name: "Next" }).click();
    await status(paged, "page 2 of 2");
    assert.equal(paged.lists.at(-1).get("page"), "2");
  },

  async "layouts and axe"(browser) {
    for (const width of [320, 360, 768, 1280]) {
      const page = await open(browser, { width });
      await row(page, "Ben Reader").getByLabel("Role").selectOption("Admin");
      await page.getByRole("button", { name: "Change role" }).waitFor();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 0, `${width} px: scrolls sideways by ${overflow} px`);
      await page.evaluate(axeSource);
      const found = await page.evaluate(async () => (await window.axe.run(document)).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`));
      assert.deepEqual(found, [], `${width} px: axe`);
      if (process.env.USERS_SHOTS) await page.screenshot({ path: path.join(process.env.USERS_SHOTS, `users-${width}.png`) });
      await page.close();
    }
  },
};

(async () => {
  const browser = await chromium.launch({ headless: true });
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
