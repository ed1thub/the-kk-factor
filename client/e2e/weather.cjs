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
    const trigger = text => page.getByRole("button",{name:text + ". Weather details",exact:true});
    await trigger("Melbourne 22°C Clear").click();
    assert.ok(requests.every(q => q === ""));
    await page.getByRole("link",{name:"Weather data: Open-Meteo"}).waitFor();
    await page.evaluate(() => {
      Object.defineProperty(navigator,"geolocation",{configurable:true,value:{getCurrentPosition:(_ok,deny)=>deny({code:1})}});
    });
    await page.getByRole("button",{name:"Use my location"}).click();
    await page.getByText("Location unavailable. Keeping current weather.").waitFor();
    assert.ok(requests.every(q => q === ""));
    await page.evaluate(() => { delete navigator.geolocation; });
    await context.grantPermissions(["geolocation"]);
    await page.getByRole("button",{name:"Use my location"}).click();
    await trigger("Your area 22°C Clear").waitFor();
    assert.ok(requests.includes("?lat=-33.9&lon=151.2"));
    fail = true;
    await page.getByRole("button",{name:"Use Melbourne"}).click();
    await trigger("Melbourne --° Weather unavailable").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog",{name:"Weather"}).waitFor({state:"hidden"});
    console.log("Weather browser checks passed: default, consent, denial, rounding, reset, provider failure, Escape");
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
