const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({headless:true});
  try {
    for (const role of ["admin","editor","reader",null]) {
      const page = await browser.newPage({viewport:{width:360,height:800}});
      await page.route("**/api/**", async route => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith("/auth/me") && role) return route.fulfill({json:{user:{name:"Test user",role}}});
        if (path.includes("/auth/")) return route.fulfill({status:401,json:{message:"Unauthorized"}});
        return route.fulfill({json:[]});
      });
      for (const path of ["/admin","/admin/articles","/admin/edit","/admin/media","/ADMIN/articles"]) {
        await page.goto("http://localhost:4173"+path);
        if (role === "admin" || role === "editor") {
          // On a phone the menu is behind a button (T3.29).
          await page.getByRole("button",{name:"Open the CMS menu"}).click();
          const menu = page.getByRole("navigation",{name:"CMS",exact:true});
          await menu.waitFor();
          assert.equal(await menu.getByRole("link",{name:"Users"}).count(),role==="admin"?1:0);
          await page.keyboard.press("Escape");
          await menu.waitFor({state:"hidden"});
          assert.equal(await page.locator("main").count(),1);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        } else {
          await page.getByRole("heading",{name:role?"403 - Access forbidden":"Login required",exact:true}).waitFor();
          assert.equal(await page.getByRole("navigation",{name:"CMS",exact:true}).count(),0);
        }
      }
      if (role === "admin" || role === "editor") {
        // A link in the phone menu closes it, and focus moves to the new screen.
        await page.getByRole("button",{name:"Open the CMS menu"}).click();
        await page.getByRole("link",{name:"New article",exact:true}).click();
        await page.getByRole("heading",{name:"New article",exact:true}).waitFor();
        await page.getByRole("dialog").waitFor({state:"hidden"});
        await page.waitForFunction(()=>document.activeElement.id==="main-content",null,{timeout:5000});
        await page.setViewportSize({width:1280,height:900});
        await page.getByRole("link",{name:"Media library",exact:true}).first().click();
        await page.getByRole("heading",{name:"Media library",exact:true}).waitFor();
        // Wait: in WebKit the focus arrives just after the heading.
        await page.waitForFunction(()=>document.activeElement.id==="main-content",null,{timeout:5000});
      }
      await page.close();
      console.log("CMS browser checks passed:",role || "anonymous");
    }
    // The dashboard lists real drafts (T3.24), says when there are none, and reports a failed load.
    const draft = {id:"a1",title:"Harbour draft",updatedAt:"2026-12-28T00:00:00.000Z"};
    for (const [answer,check] of [
      [{json:{articles:[draft]}},page=>page.getByRole("link",{name:"Harbour draft",exact:true}).getAttribute("href").then(href=>assert.equal(href,"/admin/edit/a1"))],
      [{json:{articles:[]}},page=>page.getByText("No drafts.",{exact:true}).waitFor()],
      [{status:500,json:{message:"Error"}},page=>page.getByRole("alert").filter({hasText:"The drafts could not be loaded."}).waitFor()],
    ]) {
      const page = await browser.newPage({viewport:{width:360,height:800}});
      let query;
      await page.route("**/api/**", route => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith("/auth/me")) return route.fulfill({json:{user:{name:"Test user",role:"editor"}}});
        if (url.pathname !== "/api/admin/articles") return route.fulfill({json:[]});
        query = url.search;
        return route.fulfill(answer);
      });
      await page.goto("http://localhost:4173/admin");
      await check(page);
      assert.equal(query,"?status=draft&page=1&limit=5");
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.close();
    }
    console.log("CMS browser checks passed: dashboard drafts");
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
