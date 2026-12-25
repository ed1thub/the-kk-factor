const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const mongoose = require('mongoose')
const request = require('supertest')

process.env.NODE_ENV = 'test'

const app = require('../src/app')
const Article = require('../src/models/Article')
const Category = require('../src/models/Category')
const ExternalArticle = require('../src/models/ExternalArticle')
const User = require('../src/models/User')

// Keyword search against a real MongoDB (T2.14, US-09): 1,000 published articles.
const dbName = `kkfactor_search_test_${crypto.randomUUID().replaceAll('-', '')}`
const mongoUri = 'mongodb://127.0.0.1:27018/?replicaSet=kkfactor-rs&directConnection=true'
const DAY_MS = 24 * 60 * 60 * 1000
const FILLER = 'Reporters followed the council meeting while residents asked about roads, schools and parks. '

const titles = (res) => res.body.articles.map((article) => article.title)
const search = (query) => request(app).get('/api/articles').query(query)

before(async () => {
  await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5000 })
  await Promise.all([Article.init(), Category.init(), ExternalArticle.init(), User.init()])

  const [business, health] = await Category.create([
    { name: 'Business', slug: 'business', sortOrder: 1 },
    { name: 'Health', slug: 'health', sortOrder: 2 },
  ])
  const author = new mongoose.Types.ObjectId()
  const now = Date.now()

  const article = (overrides) => ({
    summary: 'A synthetic article for the search test.',
    content: `<p>${FILLER.repeat(30)}</p>`,
    category: business._id,
    author,
    status: 'published',
    publishedAt: new Date(now - 40 * DAY_MS),
    ...overrides,
  })

  await Article.insertMany([
    article({ title: 'Budget surplus grows', publishedAt: new Date(now - DAY_MS) }),
    article({ title: 'Hospital funding', summary: 'The budget adds beds.', category: health._id, publishedAt: new Date(now - 2 * DAY_MS) }),
    article({ title: 'Old accounts', content: '<p>Last year the budget had a surplus.</p>' }),
    article({ title: 'Budget draft', status: 'draft', publishedAt: null }),
    article({ title: 'Budget withdrawn', status: 'unpublished' }),
    article({ title: 'Café opens' }),
    ...Array.from({ length: 996 }, (_, i) => article({ title: `Council report ${i}` })),
  ])
  assert.equal(await Article.countDocuments({ status: 'published' }), 1000)

  const external = (externalId, overrides) => ({
    source: 'guardian', externalId, category: 'business', title: 'Markets steady', url: 'https://www.theguardian.com/x',
    publishedAt: new Date(now - DAY_MS), fetchedAt: new Date(now), expiresAt: new Date(now + DAY_MS), ...overrides,
  })
  await ExternalArticle.insertMany([
    external('business/budget', { title: 'Budget night explained' }),
    external('health/budget', { category: 'health', summary: 'What the budget means for clinics' }),
    external('business/steady', {}),
  ])
})

after(async () => {
  try {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase()
  } finally {
    await mongoose.disconnect()
  }
})

test('finds a word in the title, summary or text, newest first, published only', async () => {
  const res = await search({ q: 'BUDGET' })

  assert.equal(res.status, 200)
  assert.deepEqual(titles(res), ['Budget surplus grows', 'Hospital funding', 'Old accounts'])
  assert.equal(res.body.pagination.total, 3)
})

test('needs every word, in any order and any field', async () => {
  assert.deepEqual(titles(await search({ q: 'surplus budget' })), ['Budget surplus grows', 'Old accounts'])
  assert.deepEqual(titles(await search({ q: 'budget unicorn' })), [])
})

test('ignores accents', async () => {
  assert.deepEqual(titles(await search({ q: 'cafe' })), ['Café opens'])
})

test('combines keyword, category and time (TC-09-02)', async () => {
  assert.deepEqual(titles(await search({ q: 'budget', category: 'business' })), ['Budget surplus grows', 'Old accounts'])
  assert.deepEqual(titles(await search({ q: 'budget', days: 7 })), ['Budget surplus grows', 'Hospital funding'])
  assert.deepEqual(titles(await search({ q: 'budget', category: 'business', days: 7 })), ['Budget surplus grows'])
})

test('combines the filters on stored Guardian stories too (TC-09-02)', async () => {
  const ids = async (query) => (await request(app).get('/api/external-news').query(query)).body.items.map((item) => item.id).sort()

  assert.deepEqual(await ids({ q: 'budget' }), ['business/budget', 'health/budget'])
  assert.deepEqual(await ids({ q: 'budget', category: 'health', days: 7 }), ['health/budget'])
})

test('answers in under 1 second across 1,000 articles (TC-09-01)', async (t) => {
  const times = []
  // "council" is in almost every article: the slowest case, with a full page of results.
  for (const query of [{ q: 'council' }, { q: 'council roads schools' }, { q: 'budget' }, { q: 'council', category: 'business', days: 60 }]) {
    for (let i = 0; i < 5; i += 1) {
      const start = performance.now()
      const res = await search({ ...query, limit: 50 })
      times.push(performance.now() - start)
      assert.equal(res.status, 200)
    }
  }
  const slowest = Math.max(...times)
  t.diagnostic(`slowest of ${times.length} searches: ${Math.round(slowest)} ms`)
  assert.ok(slowest < 1000, `slowest search took ${Math.round(slowest)} ms`)
})
