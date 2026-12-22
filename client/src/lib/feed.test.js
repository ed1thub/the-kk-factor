// Run with `npm test -w client`.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { HOME_FEEDS, fromGuardianItem, fromPortalArticle, loadFeed, loadHome, mergeFeed, pickHome } from './feed.js'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

// Answers /api/articles and /api/external-news with the given status and body.
function fakeFetch({ articles, external }) {
  globalThis.fetch = async (url) => {
    const reply = url.startsWith('/api/articles') ? articles : external
    return { ok: reply.status < 300, status: reply.status, json: async () => reply.body }
  }
}

const portalArticle = {
  id: '7',
  title: 'Local story',
  summary: 'S',
  imageUrl: null,
  category: { name: 'Health', slug: 'health' },
  author: 'Ana',
  publishedAt: '2026-12-13T09:00:00Z',
}
const guardianItem = {
  id: 'technology/2026/dec/13/x',
  category: 'technology',
  title: 'T',
  summary: 'S',
  byline: null,
  imageUrl: null,
  publishedAt: '2026-12-13T07:00:01.000Z',
}
const source = { name: 'The Guardian', url: 'https://www.theguardian.com', attribution: 'Powered by The Guardian' }

test('merges newest first and drops repeated links', () => {
  const a = { key: 'p1', href: '/article/1', publishedAt: '2026-12-13T09:00:00Z' }
  const b = { key: 'g1', href: '/guardian/x', publishedAt: '2026-12-13T10:00:00Z' }
  const bAgain = { ...b, key: 'g1-dup' }
  assert.deepEqual(mergeFeed([[a], [b, bAgain]], 10).map((i) => i.key), ['g1', 'p1'])
})

test('compares dates, not strings, and stops at the limit', () => {
  const items = [
    { key: 'a', href: '/a', publishedAt: '2026-12-13T09:00:00Z' },
    { key: 'b', href: '/b', publishedAt: '2026-12-13T10:00:00.000+02:00' }, // 08:00 UTC
    { key: 'c', href: '/c', publishedAt: '2026-12-13T09:30:00.000Z' },
  ]
  assert.deepEqual(mergeFeed([items], 2).map((i) => i.key), ['c', 'a'])
})

test('maps a Guardian item to its category name and portal route', () => {
  const item = fromGuardianItem(guardianItem)
  assert.equal(item.href, '/guardian/technology/2026/dec/13/x')
  assert.equal(item.categoryName, 'Technology')
  assert.equal(item.byline, '')
  assert.equal(item.source, 'guardian')
})

test('maps a portal article', () => {
  const item = fromPortalArticle(portalArticle)
  assert.equal(item.href, '/article/7')
  assert.equal(item.categoryName, 'Health')
  assert.equal(item.byline, 'Ana')
  assert.equal(item.source, 'portal')
})

test('loadFeed merges both sources', async () => {
  fakeFetch({
    articles: { status: 200, body: { articles: [portalArticle] } },
    external: { status: 200, body: { source, items: [guardianItem], updatedAt: null } },
  })
  const { items } = await loadFeed({ limit: 10 })
  assert.deepEqual(items.map((i) => i.source), ['portal', 'guardian'])
})

test('loadFeed still returns portal stories when the Guardian request fails', async () => {
  fakeFetch({
    articles: { status: 200, body: { articles: [portalArticle] } },
    external: { status: 503, body: {} },
  })
  const { items } = await loadFeed({ limit: 10 })
  assert.equal(items.length, 1)
})

test('loadFeed rejects when both requests fail', async () => {
  fakeFetch({ articles: { status: 503, body: {} }, external: { status: 503, body: {} } })
  await assert.rejects(loadFeed({ limit: 10 }))
})

test('loadFeed sends the search text and every filter to both sources (T2.14)', async () => {
  const urls = []
  globalThis.fetch = async (url) => {
    urls.push(new URL(url, 'http://localhost'))
    return { ok: true, status: 200, json: async () => ({ articles: [], items: [] }) }
  }
  await loadFeed({ q: 'tax & budget', category: 'business', days: 7, limit: 50 })
  assert.deepEqual(urls.map((url) => url.pathname).sort(), ['/api/articles', '/api/external-news'])
  for (const { searchParams } of urls) {
    assert.equal(searchParams.get('q'), 'tax & budget')
    assert.equal(searchParams.get('category'), 'business')
    assert.equal(searchParams.get('days'), '7')
    assert.equal(searchParams.get('limit'), '50')
  }
})

test('loadFeed says when one source is missing from the results', async () => {
  const articles = { status: 200, body: { articles: [portalArticle] } }
  fakeFetch({ articles, external: { status: 503, body: {} } })
  assert.equal((await loadFeed({ limit: 10 })).partial, true)
  fakeFetch({ articles, external: { status: 200, body: { source, items: [], updatedAt: null } } })
  assert.equal((await loadFeed({ limit: 10 })).partial, false)
})

// ---- Home page picks (T2.23) ----
function item(categorySlug, href, publishedAt, source = 'guardian') {
  return { key: href, href, title: href, summary: '', byline: '', imageUrl: null, categoryName: categorySlug, categorySlug, publishedAt, source }
}
// n items per feed, each a minute older than the last; `offset` shifts a feed's clock.
function fullFeeds(n, offset = 0) {
  return Object.fromEntries(
    HOME_FEEDS.map((f, fi) => [
      f,
      Array.from({ length: n }, (_, i) =>
        item(f, `/guardian/${f}${i}`, new Date(Date.UTC(2026, 11, 13, 10, 0) - (i + fi * offset) * 60000).toISOString()),
      ),
    ]),
  )
}

test('the newest business story is in the Business box only', () => {
  const b1 = item('business', '/guardian/b1', '2026-12-13T10:00:00Z')
  const b2 = item('business', '/guardian/b2', '2026-12-13T09:00:00Z')
  const home = pickHome({ feeds: { business: [b1, b2] }, portal: [] })
  assert.equal(home.business.href, '/guardian/b1')
  assert.deepEqual(home.top.map((i) => i.href), ['/guardian/b2'])
})

test('no story appears twice across the page', () => {
  const portal = [item('sports', '/article/1', '2026-12-13T11:00:00Z', 'portal'), item('health', '/article/2', '2026-12-13T08:00:00Z', 'portal')]
  const home = pickHome({ feeds: fullFeeds(3), portal })
  const all = [
    home.business, home.sports, ...home.top, ...home.australia, ...home.world,
    ...home.byCategory.flatMap((c) => c.items),
  ].filter(Boolean)
  const hrefs = all.map((i) => i.href)
  assert.equal(new Set(hrefs).size, hrefs.length)
  assert.equal(home.australia.length, 2) // 3 minus the one taken by top
  assert.equal(home.world.length, 2)
})

test('the Australia box takes 3 stories, so it lines up with the Sports box', () => {
  const home = pickHome({ feeds: fullFeeds(6), portal: [] })
  assert.equal(home.australia.length, 3)
})

test('top has one story per feed, newest first', () => {
  const home = pickHome({ feeds: fullFeeds(2, 1), portal: [] })
  assert.equal(home.top.length, 8)
  assert.equal(new Set(home.top.map((i) => i.categorySlug)).size, 8)
  const times = home.top.map((i) => Date.parse(i.publishedAt))
  assert.deepEqual(times, [...times].sort((a, b) => b - a))
})

test('a failed feed leaves only its own box empty', () => {
  const feeds = { ...fullFeeds(3), australia: null }
  const home = pickHome({ feeds, portal: [] })
  assert.deepEqual(home.australia, [])
  assert.ok(home.world.length > 0)
  assert.ok(home.business)
})

test('portal stories join their category pool', () => {
  const guardianSports = item('sports', '/guardian/s1', '2026-12-13T09:00:00Z')
  const portalSports = item('sports', '/article/9', '2026-12-13T10:00:00Z', 'portal')
  const home = pickHome({ feeds: { sports: [guardianSports] }, portal: [portalSports] })
  assert.equal(home.sports.href, '/article/9')
})

test('byCategory lists the six portal categories in order, up to 3 each', () => {
  const home = pickHome({ feeds: fullFeeds(10), portal: null })
  assert.deepEqual(home.byCategory.map((c) => c.slug), ['sports', 'business', 'health', 'technology', 'entertainment', 'travel'])
  assert.equal(home.byCategory[0].name, 'Sports')
  assert.ok(home.byCategory.every((c) => c.items.length <= 3))
})

test('a Guardian world or australia item gets its own category name', () => {
  assert.equal(fromGuardianItem({ ...guardianItem, category: 'world' }).categoryName, 'World')
  assert.equal(fromGuardianItem({ ...guardianItem, category: 'australia' }).categoryName, 'Australia')
  assert.equal(fromGuardianItem(guardianItem).categorySlug, 'technology')
  assert.equal(fromPortalArticle(portalArticle).categorySlug, 'health')
})

test('loadHome rejects when every request fails', async () => {
  fakeFetch({ articles: { status: 503, body: {} }, external: { status: 503, body: {} } })
  await assert.rejects(loadHome())
})

test('loadHome fills the page when only the CMS answers', async () => {
  const mk = (id, slug) => ({ ...portalArticle, id, category: { name: slug, slug } })
  fakeFetch({
    articles: { status: 200, body: { articles: [mk('1', 'business'), mk('2', 'sports')] } },
    external: { status: 503, body: {} },
  })
  const home = await loadHome()
  assert.equal(home.business.href, '/article/1')
  assert.equal(home.sports.href, '/article/2')
})

test('loadHome uses Guardian stories when the portal request fails', async () => {
  fakeFetch({
    articles: { status: 503, body: {} },
    external: { status: 200, body: { source, items: [guardianItem], updatedAt: null } },
  })
  const home = await loadHome()
  assert.equal(home.business.source, 'guardian')
})

test('pickHome has no developing box, so its stories stay available to byCategory', () => {
  const home = pickHome({ feeds: fullFeeds(4), portal: null })
  assert.equal('developing' in home, false)
  // each category has 4 stories; 1 goes to top, so 3 are left
  assert.equal(home.byCategory.find((c) => c.slug === 'health').items.length, 3)
})
