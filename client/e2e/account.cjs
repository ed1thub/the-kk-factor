// T2.02 header checks: the "Live radio" link and the avatar account menu, in Chromium against a mocked API.
// Run from client/: npm run build -w client, then npx vite preview --port 4173 --strictPort,
// then node e2e/account.cjs (Playwright installed). ACCOUNT_SHOTS=<folder> also saves header screenshots.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");

const BASE = "http://localhost:4173";
const SHOTS = process.env.ACCOUNT_SHOTS;

async function open(browser, { width = 1280, role = null, name = "KK Staging Admin", holdSession = false } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  await page.clock.setFixedTime(new Date("2026-09-30T12:00:00")); // the longest date
  const calls = { logout: 0 };
  let signedIn = Boolean(role);
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    // Nothing leaves the machine: only the preview server and the mocked API answer.
    if (url.host !== "localhost:4173") return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (url.pathname === "/api/auth/me" && holdSession) return undefined; // never answers: stays "Checking session..."
    if (url.pathname === "/api/auth/me" && signedIn) {
      return route.fulfill({ json: { user: { id: "u1", name, email: `${role}@example.com`, role } } });
    }
    if (url.pathname === "/api/auth/logout" && route.request().method() === "POST") {
      calls.logout += 1;
      signedIn = false;
      return route.fulfill({ json: { message: "Logged out" } });
    }
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: { error: "Unauthorized" } });
    if (url.pathname === "/api/weather") {
      return route.fulfill({ json: { temperatureC: 22, weatherCode: 0, isDay: true, source: "Open-Meteo" } });
    }
    if (url.pathname === "/api/admin/summary") return route.fulfill({ status: 503, json: { error: "x" } }); // The CMS menu then shows no numbers (T3.29).
    // The radio page reads { items }; nothing here plays.
    if (url.pathname.startsWith("/api/radio/")) return route.fulfill({ json: { items: [] } });
    return route.fulfill({ json: [] });
  });
  await page.goto(`${BASE}/category/sports`);
  return { page, calls };
}

const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    // Admin at 1280: avatar, panel contents, Escape, outside click, route change.
    {
      const { page, calls } = await open(browser, { role: "admin" });
      const button = page.getByRole("button", { name: "KS, account menu for KK Staging Admin", exact: true });
      await button.waitFor();
      assert.equal(await button.innerText(), "KS");
      assert.equal(await page.getByText("Welcome,").count(), 0);
      assert.equal(await button.getAttribute("aria-expanded"), "false");
      assert.equal(await page.locator(".category-nav").getByRole("link", { name: "Radio" }).count(), 0);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "t2.02-header-admin-1280.png") });

      await button.click();
      assert.equal(await button.getAttribute("aria-expanded"), "true");
      let panel = page.locator(`#${await button.getAttribute("aria-controls")}`);
      await panel.getByText("KK Staging Admin", { exact: true }).waitFor();
      await panel.getByText("admin@example.com · Admin", { exact: true }).waitFor();
      const cms = panel.getByRole("link", { name: /^Content manager/ });
      assert.equal(await cms.getAttribute("href"), "/admin");
      await panel.getByRole("button", { name: "Log out" }).waitFor();
      await page.waitForTimeout(300); // let the open motion finish before the screenshot
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "t2.02-menu-admin-1280.png") });

      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "hidden" });
      assert.equal(await button.getAttribute("aria-expanded"), "false");
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "KS, account menu for KK Staging Admin");

      await button.click();
      await panel.waitFor();
      await page.mouse.click(20, 500);
      await panel.waitFor({ state: "hidden" });

      // Content manager opens the CMS (its own shell, so the header is gone there); then come back.
      await button.click();
      await cms.click();
      await page.waitForURL(`${BASE}/admin`);
      await page.getByRole("heading", { name: /^Good (morning|afternoon|evening), KK$/ }).waitFor();
      await page.goBack();
      await button.waitFor();
      panel = page.locator(`#${await button.getAttribute("aria-controls")}`); // remounted, so a new id

      // Log out calls the API and the avatar goes away.
      await button.click();
      await panel.getByRole("button", { name: "Log out" }).click();
      await page.getByRole("link", { name: "Log in" }).waitFor();
      assert.equal(calls.logout, 1);
      assert.equal(await button.count(), 0);
      await page.close();
    }

    // Reader: no Content manager link.
    {
      const { page } = await open(browser, { role: "reader", name: "Test Reader" });
      const button = page.getByRole("button", { name: "TR, account menu for Test Reader" });
      await button.click();
      await page.getByText("reader@example.com · Reader", { exact: true }).waitFor();
      assert.equal(await page.getByRole("link", { name: /Content manager/ }).count(), 0);
      await page.close();
    }

    // Logged out: Log in, no avatar; Live radio goes to /radio and is current there.
    for (const width of [1280, 360]) {
      const { page } = await open(browser, { width });
      await page.getByRole("link", { name: "Log in" }).waitFor();
      assert.equal(await page.getByRole("button", { name: /account menu/i }).count(), 0);
      const listen = page.locator(".site-header").getByRole("link", { name: "Live radio", exact: true });
      assert.equal(await listen.getAttribute("href"), "/radio");
      assert.equal(await listen.innerText(), width === 360 ? "Radio" : "Live radio");
      assert.ok(await noOverflow(page), `no horizontal overflow at ${width}`);
      await page.getByText("Melbourne").waitFor();
      const gap = await page.evaluate(() => document.querySelector(".listen-live").getBoundingClientRect().left - document.querySelector(".today").getBoundingClientRect().right);
      assert.ok(gap >= 4, `room between the date and the radio link at ${width} (${gap})`);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `t2.02-header-loggedout-${width}.png`) });
      await listen.click();
      await page.waitForURL(`${BASE}/radio`);
      await page.locator('.site-header a.listen-live[href="/radio"][aria-current="page"]').waitFor();
      await page.close();
    }

    // While the session is checked, the status is still announced and nothing overflows at 360 px.
    {
      const { page } = await open(browser, { width: 360, holdSession: true });
      await page.getByRole("status").filter({ hasText: "Checking session..." }).waitFor({ state: "attached" });
      assert.ok(await noOverflow(page), "no horizontal overflow while checking the session");
      const right = await page.evaluate(() => {
        const date = document.querySelector(".today").getBoundingClientRect();
        const live = document.querySelector(".listen-live").getBoundingClientRect();
        return { dateEnd: date.right, liveStart: live.left };
      });
      assert.ok(right.dateEnd <= right.liveStart, `date and Radio do not overlap (${right.dateEnd}, ${right.liveStart})`);
      await page.close();
    }

    // 360 px with a 60-character name: everything fits.
    {
      const long = "Maximiliana Alexandrina Featherstonehaugh-Worthington Smythe";
      assert.equal(long.length, 60);
      const { page } = await open(browser, { width: 360, role: "admin", name: long });
      const button = page.getByRole("button", { name: `MA, account menu for ${long}` });
      await button.waitFor();
      assert.equal(await button.innerText(), "MA");
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "t2.02-header-admin-360.png") });
      await button.click();
      const panel = page.locator(`#${await button.getAttribute("aria-controls")}`);
      await panel.getByRole("button", { name: "Log out" }).waitFor();
      await page.waitForTimeout(300);
      const box = await panel.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 360, `panel inside 360 px (${box.x}, ${box.width})`);
      assert.ok(await noOverflow(page), "no horizontal overflow with the menu open");
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "t2.02-menu-admin-360.png") });

      // Keyboard route change: Shift+Tab to Live radio and Enter, with no pointer event.
      await page.keyboard.press("Escape");
      await button.click();
      await button.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Enter");
      await page.waitForURL(`${BASE}/radio`);
      await panel.waitFor({ state: "hidden" });
      await page.close();
    }

    console.log("Account menu checks passed: avatar, panel, Escape, outside click, route change, reader, logged out, Live radio, checking session at 360 px, 360 px long name, log out");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
