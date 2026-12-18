const { chromium } = require("playwright");
const assert = require("node:assert/strict");

async function assertWeatherContrast(page, selector) {
  const contrast = await page.locator(selector).evaluate(element => {
    const rgb = value => value.match(/[\d.]+/g).slice(0, 3).map(Number);
    const luminance = values => values.map(channel => {
      const v = channel / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const foreground = luminance(rgb(getComputedStyle(element).color));
    const background = luminance(rgb(getComputedStyle(document.body).backgroundColor));
    let opacity = 1;
    for (let node = element; node; node = node.parentElement) {
      opacity *= Number(getComputedStyle(node).opacity);
    }
    return { opacity, ratio: (Math.max(foreground, background) + 0.05) /
      (Math.min(foreground, background) + 0.05) };
  });
  assert.equal(contrast.opacity, 1, "Weather text must remain opaque during loading/refresh");
  assert.ok(contrast.ratio >= 4.5, "Weather text must have at least 4.5:1 contrast");
}
(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({viewport:{width:360,height:800},geolocation:{latitude:-33.876,longitude:151.234}});
    const page = await context.newPage();
    const requests = [];
    let fail = false;
    let first = true;
    let releaseWeather;
    const firstWeather = new Promise(resolve => { releaseWeather = resolve; });
    await page.route("**/api/**", async route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/weather") {
        requests.push(url.search);
        if (first) { first = false; await firstWeather; }
        return route.fulfill(fail ? {status:503,json:{error:"Unavailable"}} : {json:{temperatureC:22,weatherCode:0,isDay:true,source:"Open-Meteo"}});
      }
      return route.fulfill(url.pathname.includes("/auth/") ? {status:401,json:{error:"Unauthorized"}} : {json:[]});
    });
    await page.goto("http://localhost:4173", { waitUntil: "domcontentloaded" });
    try {
      await page.locator(".weather[data-loading]").waitFor();
      await assertWeatherContrast(page, ".weather-degrees");
    } finally {
      releaseWeather();
    }
    const weather = text => page.locator(".weather",{hasText:new RegExp("^" + text + "$")}).waitFor();
    await weather("Sunny22°Melbourne");
    await assertWeatherContrast(page, ".weather-degrees");
    await assertWeatherContrast(page, ".weather-place");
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
    await assertWeatherContrast(page, ".weather-degrees");
    await assertWeatherContrast(page, ".weather-place");
    assert.equal(requests.at(-1),"");
    console.log("Weather browser checks passed: no consent, consent, rounding, provider failure, footer credits, loading and loaded text contrast");
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
