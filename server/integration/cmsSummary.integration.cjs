const { test, before, beforeEach, after } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const mongoose = require('mongoose')
const request = require('supertest')

process.env.NODE_ENV = 'test'

const app = require('../src/app')
const env = require('../src/config/env')
const Article = require('../src/models/Article')
const Category = require('../src/models/Category')
const LiveStory = require('../src/models/LiveStory')
const LiveUpdate = require('../src/models/LiveUpdate')
const Media = require('../src/models/Media')
const RefreshSession = require('../src/models/RefreshSession')
const User = require('../src/models/User')
const UserChange = require('../src/models/UserChange')
const { buildSummary } = require('../src/services/cmsSummary')
const storage = require('../src/services/blobStorage')
const { generateAccessToken } = require('../src/utils/tokens')

// Figures of the CMS dashboard against a real MongoDB (T3.29).
env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')
storage.generateReadUrl = async (name) => `https://storage.invalid/${name}`

const dbName = `kkfactor_summary_test_${crypto.randomUUID().replaceAll('-', '')}`
const mongoUri = 'mongodb://127.0.0.1:27018/?replicaSet=kkfactor-rs&directConnection=true'
const models = [User, RefreshSession, Article, Category, LiveStory, LiveUpdate, Media, UserChange]

const NOW = new Date('2026-12-28T12:00:00Z')
const HOUR = 3600000
const ago = (hours) => new Date(NOW - hours * HOUR)
let ada
let sports
let world

// timestamps: false keeps the times given here.
const insert = async (model, fields) => (await model.create([fields], { timestamps: false }))[0]
const article = (title, status, updatedAt, fields = {}) => insert(Article, {
  title, status, summary: 's', content: '<p>c</p>', category: world._id, author: ada._id,
  createdAt: updatedAt, updatedAt, publishedAt: status === 'published' ? updatedAt : null, ...fields,
})
const file = (originalName, kind, createdAt) => insert(Media, {
  originalName, kind, blobName: originalName, contentType: 'x/y', sizeBytes: 1, uploadedBy: ada._id, createdAt, updatedAt: createdAt,
})
const summary = (options = {}) => buildSummary({ timeZone: 'UTC', isAdmin: true, now: NOW, ...options })
const day = (result, date) => result.publishedPerDay.find((entry) => entry.date === date)?.count

before(async () => {
  await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5000 })
  await Promise.all(models.map((model) => model.init()))
})

beforeEach(async () => {
  await Promise.all(models.map((model) => model.deleteMany()))
  ada = await User.create({ name: 'Ada', email: 'ada@example.invalid', passwordHash: 'not-a-hash', role: 'admin' })
  world = await Category.create({ name: 'World', slug: 'world', sortOrder: 2 })
  sports = await Category.create({ name: 'Sports', slug: 'sports', sortOrder: 1 })
})

after(async () => {
  try {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase()
  } finally {
    await mongoose.disconnect()
  }
})

test('an empty CMS gives zeros', async () => {
  const result = await summary()
  assert.deepEqual(result.articles, { total: 0, draft: 0, scheduled: 0, published: 0, unpublished: 0, oldDrafts: 0 })
  assert.equal(result.publishedPerDay.length, 30)
  assert.ok(result.publishedPerDay.every(({ count }) => count === 0))
  assert.deepEqual(result.publishedByCategory.map(({ name, count }) => [name, count]), [['Sports', 0], ['World', 0]])
  assert.deepEqual(result.media, { image: 0, audio: 0 })
  assert.deepEqual(result.liveStories, { active: 0, lastUpdateAt: null, quiet: [] })
  assert.deepEqual(result.recentDrafts, [])
  assert.deepEqual(result.activity, [])
  assert.equal(result.users, 1)
})

test('articles are counted by status, day and category', async () => {
  await article('Today', 'published', ago(1))
  await article('Also today', 'published', ago(2), { category: sports._id })
  await article('Late', 'published', new Date('2026-12-26T20:00:00Z'))
  await article('Long ago', 'published', ago(24 * 60))
  await article('Taken down', 'unpublished', ago(3), { publishedAt: ago(4) })
  await article('Old draft', 'draft', ago(24 * 8))
  await article('New draft', 'draft', ago(24 * 6))

  const result = await summary()
  assert.deepEqual(result.articles, { total: 7, draft: 2, scheduled: 0, published: 4, unpublished: 1, oldDrafts: 1 })
  assert.equal(day(result, '2026-12-28'), 2)
  assert.equal(day(result, '2026-12-26'), 1)
  assert.equal(result.publishedPerDay.reduce((sum, { count }) => sum + count, 0), 3)
  assert.deepEqual(result.publishedByCategory.map(({ name, count }) => [name, count]), [['Sports', 1], ['World', 3]])

  // 20:00 UTC on the 26th is the 27th in Melbourne.
  const melbourne = await summary({ timeZone: 'Australia/Melbourne' })
  assert.equal(day(melbourne, '2026-12-26'), 0)
  assert.equal(day(melbourne, '2026-12-27'), 1)
})

test('the newest five drafts come with category and cover', async () => {
  const cover = await file('cover.png', 'image', ago(50))
  for (const n of [6, 5, 4, 3, 2, 1]) await article(`Draft ${n}`, 'draft', ago(n), n === 1 ? { image: cover._id } : {})
  const { recentDrafts } = await summary()
  assert.deepEqual(recentDrafts.map(({ title }) => title), ['Draft 1', 'Draft 2', 'Draft 3', 'Draft 4', 'Draft 5'])
  assert.deepEqual(recentDrafts.map(({ imageUrl }) => imageUrl), ['https://storage.invalid/cover.png', null, null, null, null])
  assert.equal(recentDrafts[0].category, 'World')
})

test('active stories without news for three hours are quiet, longest first', async () => {
  const story = (title, opened, fields) => insert(LiveStory, { title, createdBy: ada._id, createdAt: opened, updatedAt: opened, ...fields })
  await story('Fresh', ago(20), { lastUpdateAt: ago(1) })
  await story('Quiet', ago(20), { lastUpdateAt: ago(5) })
  await story('Never', ago(9), {})
  await story('Closed', ago(30), { status: 'closed', lastUpdateAt: ago(29) })
  const { liveStories } = await summary()
  assert.equal(liveStories.active, 3)
  assert.equal(liveStories.lastUpdateAt, ago(1).toISOString())
  assert.deepEqual(liveStories.quiet.map(({ title }) => title), ['Never', 'Quiet'])
})

test('the activity list merges all kinds, newest first', async () => {
  const entry = (action, at) => ({ user: ada._id, action, at, fields: [] })
  await article('Harbour', 'published', ago(1), {
    editHistory: [entry('created', ago(9)), entry('edited', ago(4)), entry('edited', ago(3)), entry('published', ago(1))],
  })
  await file('song.mp3', 'audio', ago(2))
  const story = await insert(LiveStory, { title: 'Storm', createdBy: ada._id, createdAt: ago(8), updatedAt: ago(8) })
  await insert(LiveUpdate, { story: story._id, body: '<p>x</p>', author: new mongoose.Types.ObjectId(), createdAt: ago(5) })
  await UserChange.create({ changedBy: ada._id, user: new mongoose.Types.ObjectId(), action: 'delete', from: 'reader', at: ago(6) })

  const seen = (result) => result.activity.map(({ by, action, target }) => [by, action, target?.name ?? null])
  assert.deepEqual(seen(await summary()), [
    ['Ada', 'article-published', 'Harbour'],
    ['Ada', 'media-uploaded', 'song.mp3'],
    ['Ada', 'article-edited', 'Harbour'], // two saves in a row count once
    [null, 'update-posted', 'Storm'], // the author's account is gone
    ['Ada', 'user-delete', null],
  ])

  // An Editor sees no account changes and no number of accounts; the next entry takes the free place.
  const editor = await summary({ isAdmin: false })
  assert.ok(!seen(editor).some(([, action]) => action.startsWith('user-')))
  assert.deepEqual(seen(editor).at(-1), ['Ada', 'story-opened', 'Storm'])
  assert.equal('users' in editor, false)
})

test('the route answers an Admin and an Editor by role', async () => {
  for (const role of ['admin', 'editor']) {
    const user = await User.create({ name: role, email: `${role}@example.invalid`, passwordHash: 'not-a-hash', role })
    const session = await RefreshSession.create({
      userId: user._id, tokenHash: crypto.randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + HOUR),
    })
    const res = await request(app).get('/api/admin/summary?timeZone=australia/melbourne')
      .set('Cookie', `accessToken=${generateAccessToken(String(user._id), String(session._id))}`)
    assert.equal(res.status, 200)
    assert.equal(res.headers['cache-control'], 'no-store')
    assert.equal('users' in res.body, role === 'admin')
  }
})
