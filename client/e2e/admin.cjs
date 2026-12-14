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
          await page.getByRole("navigation",{name:"CMS",exact:true}).waitFor();
          assert.equal(await page.locator("main").count(),1);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        } else {
          await page.getByRole("heading",{name:role?"403 - Access forbidden":"Login required",exact:true}).waitFor();
          assert.equal(await page.getByRole("navigation",{name:"CMS",exact:true}).count(),0);
        }
      }
      if (role === "admin" || role === "editor") {
        await page.setViewportSize({width:1280,height:900});
        await page.getByRole("link",{name:"Media library",exact:true}).first().click();
        await page.getByRole("heading",{name:"Media library",exact:true}).waitFor();
        assert.equal(await page.evaluate(()=>document.activeElement.id),"main-content");
      }
      await page.close();
      console.log("CMS browser checks passed:",role || "anonymous");
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
