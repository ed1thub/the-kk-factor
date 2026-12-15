const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({viewport:{width:360,height:800},geolocation:{latitude:-33.876,longitude:151.234}});
    const page = await context.newPage();
    const requests = [];
    let fail = false;
    await page.route("**/api/**", async route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/weather") {
        requests.push(url.search);
        return route.fulfill(fail ? {status:503,json:{error:"Unavailable"}} : {json:{temperatureC:22,weatherCode:0,isDay:true,source:"Open-Meteo"}});
      }
      return route.fulfill(url.pathname.includes("/auth/") ? {status:401,json:{error:"Unauthorized"}} : {json:[]});
    });
    await page.goto("http://localhost:4173");
    const weather = text => page.locator(".weather",{hasText:new RegExp("^" + text + "$")}).waitFor();
    await weather("Sunny22°Melbourne");
    assert.ok(requests.every(q => q === ""));
    const footer = page.getByRole("contentinfo");
    await footer.getByRole("link",{name:"Powered by The Guardian"}).waitFor();
    await footer.getByRole("link",{name:"Weather data by Open-Meteo"}).waitFor();
    await context.grantPermissions(["geolocation"]);
    requests.length = 0;
    await page.reload();
    await weather("Sunny22°");
    assert.ok(requests.length && requests.every(q => q === "?lat=-33.9&lon=151.2"));
    fail = true;
    await page.reload();
    await weather("Weather unavailable--°Melbourne");
    assert.equal(requests.at(-1),"");
    console.log("Weather browser checks passed: no consent, consent, rounding, provider failure, footer credits");
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
