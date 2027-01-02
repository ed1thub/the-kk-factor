const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const axe = require("node:fs").readFileSync(require.resolve("axe-core/axe.min.js"),"utf8");

// Local time is fixed at 09:00 on 28/12/2026.
const ago = minutes => new Date(new Date("2026-12-28T09:00:00") - minutes*60000).toISOString();
const DAYS = Array.from({length:30},(_,i)=>({date:new Date(Date.UTC(2026,10,29+i)).toISOString().slice(0,10),count:i===29?3:1}));
const SUMMARY = {
  articles:{total:148,draft:9,scheduled:0,published:124,unpublished:15,oldDrafts:3},
  publishedPerDay:DAYS,
  publishedByCategory:[{id:"c1",name:"Sports",count:31},{id:"c2",name:"World",count:0}],
  media:{image:71,audio:15},
  liveStories:{active:2,lastUpdateAt:ago(14),quiet:[{id:"s1",title:"Election count",since:ago(300)}]},
  recentDrafts:[{id:"d1",title:"New clinic opens in the western suburbs after a long wait",category:"Health",imageUrl:null,updatedAt:ago(180)}],
  activity:[
    {at:ago(12),by:"Ada",action:"article-published",target:{id:"a1",name:"Harbour stadium sells out"}},
    {at:ago(70),by:null,action:"article-edited",target:{id:"a2",name:"Rates hold steady"}},
    {at:ago(90),by:"Ada",action:"user-delete",target:null},
  ],
  users:31,
};
const EMPTY = {
  articles:{total:0,draft:0,scheduled:0,published:0,unpublished:0,oldDrafts:0},
  publishedPerDay:DAYS.map(day=>({...day,count:0})),
  publishedByCategory:[{id:"c1",name:"Sports",count:0}],
  media:{image:0,audio:0}, liveStories:{active:0,lastUpdateAt:null,quiet:[]}, recentDrafts:[], activity:[], users:1,
};

(async () => {
  const browser = await chromium.launch({headless:true});
  try {
    for (const role of ["admin","editor","reader",null]) {
      const page = await browser.newPage({viewport:{width:360,height:800}});
      await page.route("**/api/**", async route => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith("/auth/me") && role) return route.fulfill({json:{user:{name:"Test user",role}}});
        if (path.includes("/auth/")) return route.fulfill({status:401,json:{message:"Unauthorized"}});
        if (path === "/api/admin/summary") return route.fulfill({json:SUMMARY});
        return route.fulfill({json:[]});
      });
      for (const path of ["/admin","/admin/articles","/admin/edit","/admin/media","/ADMIN/articles"]) {
        await page.goto("http://localhost:4173"+path);
        if (role === "admin" || role === "editor") {
          if (path === "/admin" && role === "admin") {
            // The skip link is first in the keyboard order and moves focus to the main landmark.
            await page.evaluate(() => document.activeElement?.blur());
            await page.keyboard.press("Tab");
            assert.equal(await page.locator(":focus").getAttribute("class"), "cms-skip");
            assert.equal(await page.locator(":focus").innerText(), "Skip to content");
            assert.equal(await page.locator(":focus").evaluate(el => getComputedStyle(el).top), "12px");
            await page.keyboard.press("Enter");
            await page.waitForFunction(() => document.activeElement.id === "main-content");
          }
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
    // Dashboard (T3.29): figures, chart, lists, menu numbers, an empty CMS and a failed load.
    for (const width of [360,768,1280]) {
      const page = await browser.newPage({viewport:{width,height:900}});
      let answer = {status:500,json:{error:"Error"}};
      let query;
      await page.clock.setFixedTime(new Date("2026-12-28T09:00:00"));
      await page.route("**/api/**", route => {
        const url = new URL(route.request().url());
        if (url.pathname.endsWith("/auth/me")) return route.fulfill({json:{user:{name:"Nur Hasan",role:"admin"}}});
        if (url.pathname === "/api/admin/summary") { query = url.searchParams; return route.fulfill(answer); }
        if (url.pathname === "/api/admin/articles") return route.fulfill({json:{articles:[],pagination:{page:1,limit:10,total:0,totalPages:0},asked:url.search}});
        if (url.pathname === "/api/media") return route.fulfill({json:{media:[],counts:{image:0,audio:0},pagination:{page:1,limit:12,total:0,totalPages:0}}});
        return route.fulfill({json:[]});
      });
      const scan = async label => {
        await page.evaluate(axe);
        const found = await page.evaluate(async () => (await axe.run()).violations.map(({id,nodes})=>id+" "+nodes[0].target));
        assert.deepEqual(found,[],label);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label);
      };
      await page.goto("http://localhost:4173/admin");
      await page.getByRole("heading",{name:"Good morning, Nur",exact:true}).waitFor();
      await page.getByRole("alert").filter({hasText:"The figures could not be loaded."}).waitFor();
      assert.ok(query.get("timeZone"));
      await scan(`failed load ${width}`);

      answer = {json:SUMMARY};
      await page.getByRole("button",{name:"Try again"}).click();
      await page.getByRole("link",{name:/^Published in 7 days 9 2 more than/}).waitFor();
      assert.equal(await page.getByRole("alert").count(),0);
      assert.equal(await page.getByRole("link",{name:/^Drafts 9 3 not changed/}).getAttribute("href"),"/admin/articles?status=draft");
      await page.getByRole("link",{name:/^Live stories 2 Last update 14 min ago/}).waitFor();
      await page.getByRole("link",{name:/^Media files 86 71 pictures, 15 audio/}).waitFor();
      // The chart is given as a table to screen readers.
      const days = page.getByRole("table",{name:"Articles published per day, last 30 days"}).getByRole("row");
      assert.equal(await days.count(),31);
      await page.getByRole("tab",{name:"7 days"}).click();
      assert.equal(await page.getByRole("table",{name:"Articles published per day, last 7 days"}).getByRole("row").count(),8);
      await page.locator(".cms-chart > div").last().hover();
      await page.getByText("3 published").waitFor();
      // A tap has no hover, and its number stays after the finger leaves.
      await page.locator(".cms-chart > div").first().dispatchEvent("pointerover",{pointerType:"touch"});
      await page.locator(".cms-chart").dispatchEvent("pointerout",{pointerType:"touch"});
      await page.getByText("1 published").waitFor();
      assert.equal(await page.getByRole("link",{name:/Election count/}).getAttribute("href"),"/admin/live/s1");
      assert.equal(await page.getByRole("link",{name:/New clinic opens/}).getAttribute("href"),"/admin/edit/d1");
      await page.getByText("Ada published an article").waitFor();
      await page.getByText("Deleted account edited an article").waitFor();
      await scan(`dashboard ${width}`);
      if (width >= 768) assert.match(await page.getByRole("navigation",{name:"CMS"}).textContent(),/Articles148.*Media library86.*Live updates2.*Users31/);
      if (process.env.ADMIN_SHOTS) await page.screenshot({path:`${process.env.ADMIN_SHOTS}/dashboard-${width}.png`,fullPage:true});

      // Upload media opens the upload window, and a reload does not open it again.
      await page.getByRole("link",{name:"Upload media"}).click();
      await page.getByRole("dialog",{name:"Upload a file"}).waitFor();
      await page.waitForFunction(()=>document.activeElement.closest("[role=dialog]"));
      await page.reload();
      await page.getByRole("heading",{name:"Media library",exact:true}).waitFor();
      await page.waitForTimeout(300);
      assert.equal(await page.getByRole("dialog").count(),0);

      // An empty CMS shows zeros and the way to the first article.
      answer = {json:EMPTY};
      await page.goto("http://localhost:4173/admin");
      assert.equal(await page.getByRole("link",{name:"Write the first article"}).getAttribute("href"),"/admin/edit");
      await page.getByText("Nothing is waiting.").waitFor();
      await scan(`empty ${width}`);

      // The list opened from Drafts has only drafts, until all are asked for.
      const asked = page.waitForRequest(request=>request.url().includes("/api/admin/articles?"));
      await page.getByRole("link",{name:/^Drafts 0/}).click();
      assert.match((await asked).url(),/status=draft/);
      await page.getByText("0 drafts",{exact:true}).waitFor();
      const all = page.waitForRequest(request=>request.url().includes("/api/admin/articles?") && !request.url().includes("status="));
      await page.getByRole("button",{name:"Show all articles"}).click();
      await all;
      await page.getByText("0 articles",{exact:true}).waitFor();
      assert.equal(new URL(page.url()).search,"");
      await page.close();
      console.log("CMS browser checks passed: dashboard at",width);
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
