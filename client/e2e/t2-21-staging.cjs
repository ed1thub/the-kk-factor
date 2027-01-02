const { chromium } = require('playwright');
const axe = require('axe-core');
const assert = require('node:assert/strict');
const base = 'https://blue-plant-05f65f500.4.azurestaticapps.net';
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa', 'best-practice'];
const report = (record) => console.log('T2.21 ' + JSON.stringify(record));
const summarise = (results) => results.map(rule => ({
  id: rule.id, impact: rule.impact, nodes: rule.nodes.length
}));
async function run() {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [360, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      // No staged writes or login; suppress automatic mutation requests made by the public client.
      await context.route(base + '/api/**', route =>
        ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())
          ? route.continue()
          : route.fulfill({ status: 401, json: { error: 'Signed-out regression session' } }));
      const page = await context.newPage();
      if (width === 360) {
        const health = await context.request.get(base + '/api/health', { timeout: 20000 });
        assert.equal(health.status(), 200);
        const data = await health.json();
        assert.match(data.commit, /^[a-f0-9]{7,40}$/);
        assert.equal(data.database, 'connected');
        report({ kind: 'health', commit: data.commit, database: data.database });
      }
      for (const target of [
        { name: 'Home', path: '/', heading: 'LATEST NEWS' },
        { name: 'Business', path: '/category/business', heading: 'Business' },
        { name: 'CMS (signed out)', path: '/admin', heading: 'Login required' },
        { name: 'Radio', path: '/radio', heading: 'Listen to the world.' },
        { name: 'Music', path: '/music', heading: 'The listening room.' }
      ]) {
        const response = await page.goto(base + target.path, { waitUntil: 'domcontentloaded', timeout: 20000 });
        assert.equal(response.status(), 200);
        await page.getByRole('heading', { level: 1, name: target.heading, exact: true }).waitFor({ timeout: 25000 });
        if (target.path === '/radio') {
          await page.getByRole('searchbox', { name: 'Search stations by name' }).waitFor({ timeout: 10000 });
          await page.locator('.radio-grid[role="status"]').waitFor({ state: 'hidden', timeout: 15000 });
          const australia = page.getByRole('group', { name: 'Region' }).getByRole('button', { name: 'Australia', exact: true });
          assert.equal(await australia.getAttribute('aria-pressed'), 'true');
          report({ kind: 'radio-directory', width,
            featured: await page.locator('.radio-hero').count(),
            stations: await page.locator('.station-tile').count(),
            defaultAustralia: true,
            directoryError: await page.locator('.radio-note[role="alert"]').count() > 0
          });
        }
        if (target.path === '/music') {
          // Signed out: the queue of licensed demo tracks and the player, no playlist writes.
          await page.locator('.music-player').waitFor({ timeout: 20000 });
          report({ kind: 'music-catalogue', width,
            player: await page.locator('.music-player').count(),
            queueItems: await page.locator('.music-pick').count(),
            unavailable: await page.locator('.radio-note[role="alert"]').count() > 0
          });
        }
        await page.evaluate(() => document.fonts.ready);
        // Run axe in the browser DevTools execution context without changing the site's CSP.
        await page.evaluate(axe.source);
        const results = await page.evaluate(async tags => {
          const result = await window.axe.run(document, { runOnly: { type: 'tag', values: tags } });
          return {
            version: result.testEngine.version,
            passed: result.passes.length,
            violations: result.violations.map(x => ({
              id:x.id,impact:x.impact,nodes:x.nodes.length,
              // Structural selectors, not markup, text, URLs, or attribute values.
              targets:x.nodes.map(n => n.target.map(t =>
                String(t).replace(/\[[^\]]+\]/g, '[attribute]')
                  .replace(/https?:\/\/\S+/g, '[url]')
                  .replace(/[A-Za-z0-9_-]{32,}/g, '[long-id]').slice(0, 140)))
            })),
            incomplete: result.incomplete.map(x => ({id:x.id,impact:x.impact,nodes:x.nodes.length})),
            // For manual review: structural selector, colours and axe's reason, no text or markup.
            contrastReview: (result.incomplete.find(x => x.id === 'color-contrast')?.nodes ?? []).map(n => {
              const d = (n.any[0] && n.any[0].data) || {};
              return {
                target: n.target.map(t => String(t).replace(/\[[^\]]+\]/g, '[attribute]').slice(0, 140)).join(' '),
                fg: d.fgColor ?? null, bg: d.bgColor ?? null, ratio: d.contrastRatio ?? null,
                fontSize: d.fontSize ?? null, fontWeight: d.fontWeight ?? null, reason: d.messageKey ?? null
              };
            })
          };
        }, tags);
        const layout = await page.evaluate(() => ({
          viewport: innerWidth, width: document.documentElement.scrollWidth,
          lang: document.documentElement.lang
        }));
        report({kind:'page', page:target.name, width, layout, ...results});
        if (target.path === '/radio' && width === 1280) {
          // One short playback attempt only. POST click telemetry is intercepted above.
          // No stream address, song title, or third-party response body is recorded.
          const hero = page.locator('.radio-hero');
          if (await hero.count() === 1) {
            let state = 'not confirmed within 12 seconds';
            try {
              await hero.click({ timeout: 5000 });
              await page.waitForFunction(() => [...document.querySelectorAll('audio')]
                .some(a => !a.paused && a.currentTime > 0.1), null, { timeout: 12000 });
              state = 'audio advanced';
              const pause = page.locator('.now-playing').getByRole('button', { name: /^Pause / });
              if (await pause.count() === 1) {
                await pause.click({ timeout: 5000 });
                state = await page.evaluate(() => [...document.querySelectorAll('audio')].every(a => a.paused))
                  ? 'audio advanced and pause verified' : 'audio advanced; pause not confirmed';
              }
            } catch (error) {
              report({ kind: 'radio-playback-observation', errorName: error.name });
            }
            report({ kind: 'radio-playback', width, state });
          } else report({ kind: 'radio-playback', width, state: 'blocked: no featured playable station' });
        }
        if (target.path === '/music' && width === 1280) {
          // One short playback attempt of the first demo track. No audio address is recorded.
          let state = 'not confirmed within 12 seconds';
          try {
            await page.locator('.music-player').getByRole('button', { name: 'Play', exact: true }).click({ timeout: 5000 });
            await page.waitForFunction(() => [...document.querySelectorAll('audio')]
              .some(a => !a.paused && a.currentTime > 0.1), null, { timeout: 12000 });
            state = 'audio advanced';
            await page.locator('.music-player').getByRole('button', { name: 'Pause', exact: true }).click({ timeout: 5000 });
            state = await page.evaluate(() => [...document.querySelectorAll('audio')].every(a => a.paused))
              ? 'audio advanced and pause verified' : 'audio advanced; pause not confirmed';
          } catch (error) {
            report({ kind: 'music-playback-observation', errorName: error.name });
          }
          report({ kind: 'music-playback', width, state });
        }
        if (target.path === '/') {
          // The music panel left the home page in #132; music is scanned on /music instead.
          for (const section of ['radio']) {
            const state = await page.locator('#' + section).count()
              ? ((await page.locator('#' + section).innerText()).toLowerCase().includes('coming soon')
                ? 'placeholder; interaction blocked' : 'present; requires functional player check')
              : 'missing; interaction blocked';
            report({kind:'section',section,width,state});
          }
        }
      }
      await context.close();
    }
    report({kind:'complete', scope:'public desktop/mobile pages only; axe counts are findings, not an acceptance decision'});
  } finally {
    await browser.close();
  }
}
run().catch(error => {
  console.error('T2.21 scan could not complete:', error.name);
  process.exitCode = 1;
});
