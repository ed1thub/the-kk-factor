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
  { id: "u1", name: "Ada Admin", email: "ada@example.com", role: "admin", suspended: false, suspendedUntil: null },
  { id: "u2", name: "Ben Reader", email: "a.very.long.address.for.ben.reader@mail.example.com", role: "reader", suspended: false, suspendedUntil: null },
  { id: "u3", name: "Cat Reader", email: "cat@example.com", role: "reader", suspended: false, suspendedUntil: null },
];

// `patch` answers a role change; by default it works.
async function open(browser, { width = 1280, role: signedIn = "admin", patch, listStatus = 200, pages = 1, tab: start } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  const users = people();
  page.changes = [];
  page.lists = [];
  let me = { ...users[0], role: signedIn };
  await page.route((url) => url.origin !== BASE, (route) => route.abort());
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { user: me } });
    if (url.pathname === "/api/admin/summary") return route.fulfill({ status: 503, json: { error: "x" } }); // The CMS menu then shows no numbers (T3.29).
    if (url.pathname === "/api/admin/users") {
      page.lists.push(url.searchParams);
      if (listStatus !== 200) return route.fulfill({ status: listStatus, json: { error: "x" } });
      const search = url.searchParams.get("search");
      const found = users.filter((user) => user.role === url.searchParams.get("role") && (!search || user.name.toLowerCase().includes(search.toLowerCase())));
      const counts = Object.fromEntries(["admin", "editor", "reader"].map((name) => [name, users.filter(({ role: is }) => is === name).length]));
      return route.fulfill({ json: { users: found, counts, pagination: { page: Number(url.searchParams.get("page")), limit: 20, total: found.length, totalPages: pages } } });
    }
    if (request.method() === "PATCH") {
      const user = users.find(({ id }) => url.pathname.endsWith(`/${id}`));
      page.changes.push([user.id, request.postDataJSON()]);
      if (patch) return route.fulfill(patch);
      user.role = request.postDataJSON().role;
      if (user.id === me.id) me = { ...me, role: user.role };
      return route.fulfill({ json: user });
    }
    if (request.method() === "PUT" || request.method() === "DELETE") {
      const user = users.find(({ id }) => url.pathname.includes(`/${id}`));
      page.changes.push([request.method(), url.pathname.replace("/api/admin/users/", ""), request.postDataJSON()]);
      if (patch) return route.fulfill(patch);
      if (!url.pathname.endsWith("/suspension")) {
        users.splice(users.indexOf(user), 1);
        return route.fulfill({ status: 204 });
      }
      const days = request.postDataJSON()?.days;
      user.suspended = request.method() === "PUT";
      user.suspendedUntil = days ? new Date(Date.now() + days * 86400000).toISOString() : null;
      return route.fulfill({ json: user });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto(`${BASE}/admin/users`);
  if (start) await tab(page, start).click();
  return page;
}

const tab = (page, name) => page.getByRole("tab", { name: `${name}s` });
const row = (page, name) => page.getByRole("row").filter({ hasText: name });
const role = (page, name) => page.getByLabel(`Role of ${name}`);
const dialog = (page, name) => page.getByRole("alertdialog", { name });
async function choose(page, name, action) {
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}
const hasFocus = (locator) => locator.evaluate((element) => element === document.activeElement);
const status = (page, text) => page.locator("main [role=status]").filter({ hasText: text }).waitFor({ timeout: 5000 });

const checks = {
  async "an Admin finds a user and changes the role"(browser) {
    const page = await open(browser);
    await page.getByRole("navigation", { name: "CMS" }).getByRole("link", { name: "Users" }).waitFor();
    await status(page, "1 admin");
    await tab(page, "Reader").click();
    await status(page, "2 readers");
    await page.getByLabel("Search by name or email").fill("ben");
    await page.keyboard.press("Enter");
    await status(page, '1 reader matching "ben"');
    await role(page, "Ben Reader").selectOption("Editor");
    assert.equal(page.changes.length, 0, "nothing is saved before the confirmation");
    const confirm = dialog(page, "Change Ben Reader from Reader to Editor?");
    await confirm.getByRole("button", { name: "Change role" }).click();
    await status(page, "Ben Reader is now an Editor");
    assert.deepEqual(page.changes, [["u2", { role: "editor" }]]);
    await row(page, "Ben Reader").waitFor({ state: "detached" });
    await tab(page, "Editor").click();
    assert.equal(await role(page, "Ben Reader").inputValue(), "editor");
    await tab(page, "Reader").click();
    await status(page, '0 readers matching "ben"');
  },

  async "tabs show one role each and work with the arrow keys"(browser) {
    const page = await open(browser);
    await row(page, "Ada Admin").waitFor();
    assert.deepEqual(await page.getByRole("tab").allTextContents(), ["Admins1", "Editors0", "Readers2"]);
    assert.equal(await row(page, "Ben Reader").count(), 0);
    await tab(page, "Admin").focus();
    await page.keyboard.press("ArrowLeft");
    await row(page, "Ben Reader").waitFor();
    assert.equal(await tab(page, "Reader").getAttribute("aria-selected"), "true");
    assert.equal(await row(page, "Ada Admin").count(), 0);
    assert.deepEqual(page.lists.map((query) => query.get("role")), ["admin", "reader"]);
  },

  async "an Admin suspends for some days, changes the days, and lifts it"(browser) {
    const page = await open(browser, { tab: "Reader" });
    const ben = row(page, "Ben Reader");
    await choose(page, "Ben Reader", "Suspend");
    const panel = dialog(page, "Suspend Ben Reader");
    await panel.getByText("will be logged out at once").waitFor();
    await panel.getByLabel("For a number of days").check();
    const days = panel.getByLabel("Days", { exact: true });
    assert.equal(await days.inputValue(), "7");
    await panel.getByRole("button", { name: "Add a day" }).click();
    await panel.getByRole("button", { name: "Add a day" }).click();
    await panel.getByRole("button", { name: "Remove a day" }).click();
    assert.equal(await days.inputValue(), "8");
    await days.fill("");
    await panel.getByRole("button", { name: "Suspend", exact: true }).click();
    await panel.getByRole("alert").filter({ hasText: "1 to 3650" }).waitFor();
    assert.equal(page.changes.length, 0);
    await days.fill("8");
    await panel.getByRole("button", { name: "Suspend", exact: true }).click();
    await status(page, "Ben Reader is suspended");
    await ben.getByText(/^Suspended until \d/).filter({ visible: true }).waitFor();

    await choose(page, "Ben Reader", "Change suspension");
    assert.equal(await days.inputValue(), "8", "the days that are left can be added to or taken from");
    await panel.getByLabel("Indefinitely").check();
    await panel.getByRole("button", { name: "Save", exact: true }).click();
    await ben.getByText("Suspended indefinitely").filter({ visible: true }).waitFor();

    await choose(page, "Ben Reader", "Change suspension");
    await panel.getByRole("button", { name: "Lift suspension" }).click();
    await status(page, "Ben Reader is no longer suspended");
    assert.deepEqual(page.changes, [
      ["PUT", "u2/suspension", { days: 8 }], ["PUT", "u2/suspension", { days: null }], ["DELETE", "u2/suspension", null],
    ]);
  },

  async "an Admin deletes an account only after confirming"(browser) {
    const page = await open(browser, { tab: "Reader" });
    await choose(page, "Ben Reader", "Delete");
    await page.getByText("This cannot be undone").waitFor();
    assert.ok(await hasFocus(page.getByRole("button", { name: "Cancel" })), "Enter twice must not delete");
    await page.keyboard.press("Escape");
    await page.getByText("This cannot be undone").waitFor({ state: "detached", timeout: 3000 });
    assert.ok(await hasFocus(page.getByRole("button", { name: "Actions for Ben Reader" })));
    assert.equal(page.changes.length, 0);
    await choose(page, "Ben Reader", "Delete");
    await page.getByRole("button", { name: "Delete permanently" }).click();
    await status(page, "Ben Reader was deleted");
    await row(page, "Ben Reader").waitFor({ state: "detached" });
    await row(page, "Cat Reader").waitFor(); // the list loads again after a deletion
    assert.deepEqual(page.changes, [["DELETE", "u2", null]]);
  },

  async "your own account has no Suspend or Delete"(browser) {
    const page = await open(browser);
    await row(page, "Ada Admin").waitFor();
    assert.equal(await row(page, "Ada Admin").getByRole("button").count(), 0);
  },

  async "a suspended person is told at login"(browser) {
    for (const [until, text] of [["2027-01-05T09:00:00.000Z", "suspended until 5 Jan 2027"], [null, "This account is suspended. Contact"]]) {
      const page = await browser.newPage();
      await page.route((url) => url.origin !== BASE, (route) => route.abort());
      await page.route("**/api/**", (route) => (route.request().url().endsWith("/login")
        ? route.fulfill({ status: 403, json: { error: "This account is suspended", suspendedUntil: until } })
        : route.fulfill({ status: 401, json: {} })));
      await page.goto(`${BASE}/login`);
      await page.getByLabel("Email address").fill("ben@example.com");
      await page.getByLabel("Password", { exact: true }).fill("not-a-real-one-1");
      await page.keyboard.press("Enter");
      await page.getByRole("alert").filter({ hasText: text }).waitFor();
      await page.close();
    }
  },

  async "Escape or Cancel leaves the role as it was"(browser) {
    const page = await open(browser, { tab: "Reader" });
    const select = role(page, "Ben Reader");
    await select.selectOption("Admin");
    await page.getByText("Admins can change every account").waitFor();
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("alertdialog").waitFor({ state: "detached" });
    assert.equal(await select.inputValue(), "reader");
    assert.ok(await hasFocus(select));
    await select.selectOption("Admin");
    await page.getByRole("button", { name: "Change role" }).focus();
    await page.keyboard.press("Escape");
    await page.getByRole("alertdialog").waitFor({ state: "detached" });
    assert.equal(await select.inputValue(), "reader");
    assert.equal(page.changes.length, 0);
  },

  async "the last Admin is told why nothing changed"(browser) {
    const page = await open(browser, { patch: { status: 409, json: { error: "x" } } });
    await role(page, "Ada Admin").selectOption("Reader");
    await page.getByText("This is your own account").waitFor();
    await page.getByRole("button", { name: "Change role" }).click();
    await page.getByRole("alert").filter({ hasText: "There must be at least one Admin" }).waitFor();
  },

  async "an Admin who gives up the role leaves the page at once"(browser) {
    const page = await open(browser);
    await role(page, "Ada Admin").selectOption("Editor");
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

  async "a tab chosen right after typing stays"(browser) {
    const page = await open(browser);
    await row(page, "Ada Admin").waitFor();
    await page.getByRole("searchbox").fill("ben");
    await tab(page, "Reader").click();
    await page.waitForTimeout(600); // the delayed search must not bring the old tab back
    assert.equal(await tab(page, "Reader").getAttribute("aria-selected"), "true");
    assert.equal(page.lists.at(-1).get("role"), "reader");
    assert.equal(page.lists.at(-1).get("search"), "ben");
  },

  async "layouts and axe"(browser) {
    for (const width of [320, 360, 768, 1280]) {
      const page = await open(browser, { width, tab: "Reader" });
      const check = async (name) => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 0, `${name} ${width} px: scrolls sideways by ${overflow} px`);
        await page.evaluate(axeSource);
        // An open menu lies outside the page regions on purpose; it holds the focus until it closes.
        const found = await page.evaluate(async (menu) => (await window.axe.run(document, { rules: { region: { enabled: !menu } } })).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`), name === "menu");
        assert.deepEqual(found, [], `${name} ${width} px: axe`);
        if (process.env.USERS_SHOTS) await page.screenshot({ path: path.join(process.env.USERS_SHOTS, `users-${name}-${width}.png`) });
      };
      await row(page, "Ben Reader").waitFor();
      await check("list");
      await page.getByRole("button", { name: "Actions for Ben Reader" }).click();
      await page.getByRole("menu").waitFor();
      await page.waitForTimeout(250); // the menu has faded in, so its contrast can be measured
      await check("menu");
      await page.getByRole("menuitem", { name: "Suspend" }).click();
      await page.getByLabel("For a number of days").check();
      await page.waitForTimeout(250);
      await check("suspend");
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
