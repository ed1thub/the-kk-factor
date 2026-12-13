// Run with `npm test -w client`.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { fromGuardianItem, fromPortalArticle, loadFeed, mergeFeed } from './feed.js'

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

test('loadFeed merges both sources and returns the attribution', async () => {
  fakeFetch({
    articles: { status: 200, body: { articles: [portalArticle] } },
    external: { status: 200, body: { source, items: [guardianItem], updatedAt: null } },
  })
  const { items, attribution } = await loadFeed({ limit: 10 })
  assert.deepEqual(items.map((i) => i.source), ['portal', 'guardian'])
  assert.equal(attribution.attribution, 'Powered by The Guardian')
})

test('loadFeed still returns portal stories when the Guardian request fails', async () => {
  fakeFetch({
    articles: { status: 200, body: { articles: [portalArticle] } },
    external: { status: 503, body: {} },
  })
  const { items, attribution } = await loadFeed({ limit: 10 })
  assert.equal(items.length, 1)
  assert.equal(attribution, null)
})

test('loadFeed rejects when both requests fail', async () => {
  fakeFetch({ articles: { status: 503, body: {} }, external: { status: 503, body: {} } })
  await assert.rejects(loadFeed({ limit: 10 }))
})
