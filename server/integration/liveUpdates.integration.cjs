const { test, before, beforeEach, after } = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const crypto = require('node:crypto')
const mongoose = require('mongoose')
const request = require('supertest')
const { io: connect } = require('socket.io-client')

process.env.NODE_ENV = 'test'

const app = require('../src/app')
const env = require('../src/config/env')
const Article = require('../src/models/Article')
const Category = require('../src/models/Category')
const LiveStory = require('../src/models/LiveStory')
const LiveUpdate = require('../src/models/LiveUpdate')
const RefreshSession = require('../src/models/RefreshSession')
const User = require('../src/models/User')
const { io } = require('../src/services/realtime')
const { deleteUser } = require('../src/services/userAccounts')
const { generateAccessToken } = require('../src/utils/tokens')

// Live stories and updates against a real MongoDB (T3.01, US-11).
env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const dbName = `kkfactor_live_test_${crypto.randomUUID().replaceAll('-', '')}`
const mongoUri = 'mongodb://127.0.0.1:27018/?replicaSet=kkfactor-rs&directConnection=true'
const models = [User, RefreshSession, Article, Category, LiveStory, LiveUpdate]

const STORIES = '/api/live-stories'
const ADMIN = '/api/admin/live-stories'
const MISSING = '507f1f77bcf86cd799439099'

let cookie
let editor

async function addUser(name, role) {
  const user = await User.create({ name, email: `${name}@example.invalid`, passwordHash: 'not-a-hash', role })
  const session = await RefreshSession.create({
    userId: user._id, tokenHash: crypto.randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + 3600000),
  })
  return { user, cookie: `accessToken=${generateAccessToken(String(user._id), String(session._id))}` }
}

const write = (method, path, body) => request(app)
  [method](path).set('Origin', env.clientOrigins[0]).set('Cookie', cookie).send(body)
const read = (path) => request(app).get(path)
const open = async (body = { title: 'Storm' }) => (await write('post', ADMIN, body)).body
const post = (id, body) => write('post', `${ADMIN}/${id}/updates`, { body })
const texts = (res) => res.body.updates.map((update) => update.body)

const addArticle = (status) => Article.create({
  title: `A ${status} article`, summary: 's', content: '<p>c</p>', category: new mongoose.Types.ObjectId(),
  author: editor.user._id, status, publishedAt: status === 'published' ? new Date() : null,
})

before(async () => {
  await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5000 })
  await Promise.all(models.map((model) => model.init()))
})

beforeEach(async () => {
  await Promise.all(models.map((model) => model.deleteMany()))
  editor = await addUser('eve', 'editor')
  cookie = editor.cookie
})

after(async () => {
  try {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase()
  } finally {
    await mongoose.disconnect()
  }
})

test('an Editor opens a story and posts an update that everyone can read', async () => {
  const created = await write('post', ADMIN, { title: '  Storm  ' })
  assert.equal(created.status, 201)
  assert.equal(created.body.title, 'Storm')
  assert.equal(created.body.status, 'active')
  assert.equal(created.body.lastUpdateAt, null)

  const posted = await post(created.body.id, '<p onclick="x()">Trains <strong>stopped</strong></p><script>x()</script>')
  assert.equal(posted.status, 201)
  assert.equal(posted.body.body, '<p>Trains <strong>stopped</strong></p>')
  assert.equal(posted.body.author, 'eve')
  assert.equal(posted.body.storyId, created.body.id)
  assert.ok(Math.abs(Date.now() - Date.parse(posted.body.createdAt)) < 60000)

  const feed = await read(`${STORIES}/${created.body.id}/updates`)
  assert.deepEqual(feed.body, { updates: [posted.body], hasMore: false })

  const story = (await read(`${STORIES}/${created.body.id}`)).body
  assert.equal(story.lastUpdateAt, posted.body.createdAt)
  assert.equal(story.updatedAt, created.body.updatedAt, 'an update must not look like an edit of the story')
})

test('a closed story takes no updates, stays readable and can be opened again', async () => {
  const story = await open()
  await post(story.id, 'One')

  const closed = await write('patch', `${ADMIN}/${story.id}`, { status: 'closed', updatedAt: story.updatedAt })
  assert.equal(closed.status, 200)
  assert.ok(closed.body.closedAt)
  assert.equal((await post(story.id, 'Two')).status, 409)
  assert.deepEqual(texts(await read(`${STORIES}/${story.id}/updates`)), ['One'])
  assert.deepEqual((await read(`${STORIES}?status=active`)).body.stories, [])

  // Closing again changes nothing, so the first closing time is kept.
  const again = await write('patch', `${ADMIN}/${story.id}`, { status: 'closed' })
  assert.equal(again.body.closedAt, closed.body.closedAt)

  const reopened = await write('patch', `${ADMIN}/${story.id}`, { status: 'active' })
  assert.equal(reopened.body.closedAt, null)
  assert.equal((await post(story.id, 'Two')).status, 201)
})

test('an update and a closing at the same moment never leave an update posted after the closing', async () => {
  for (let round = 0; round < 10; round += 1) {
    const story = await open()
    const [posted, closed] = await Promise.all([
      post(story.id, 'Late'),
      write('patch', `${ADMIN}/${story.id}`, { status: 'closed' }),
    ])
    assert.equal(closed.status, 200)
    assert.ok([201, 409].includes(posted.status), `unexpected ${posted.status}`)
    assert.equal(await LiveUpdate.countDocuments({ story: story.id }), posted.status === 201 ? 1 : 0)
    assert.equal((await LiveStory.findById(story.id)).status, 'closed')
  }
})

test('updates page backwards from the newest and replay forwards from the last one seen', async () => {
  const story = await open()
  const other = await open({ title: 'Another story' })
  const ids = []
  for (const text of ['1', '2', '3', '4', '5']) ids.push((await post(story.id, text)).body.id)
  await post(other.id, 'not this one')

  const path = `${STORIES}/${story.id}/updates`
  const first = await read(`${path}?limit=2`)
  assert.deepEqual([texts(first), first.body.hasMore], [['5', '4'], true])
  const older = await read(`${path}?limit=3&before=${ids[3]}`)
  assert.deepEqual([texts(older), older.body.hasMore], [['3', '2', '1'], false])

  const missed = await read(`${path}?limit=2&after=${ids[1]}`)
  assert.deepEqual([texts(missed), missed.body.hasMore], [['3', '4'], true])
  const rest = await read(`${path}?limit=2&after=${missed.body.updates.at(-1).id}`)
  assert.deepEqual([texts(rest), rest.body.hasMore], [['5'], false])
  assert.deepEqual(texts(await read(`${path}?after=${ids[4]}`)), [])
})

test('ten updates posted at once are all saved, and a reader polling with after misses none', async () => {
  const story = await open()
  const seen = []
  let last = '0'.repeat(24)
  let posting = true

  const posts = Promise.all(Array.from({ length: 10 }, (_, i) => post(story.id, `Update ${i}`)))
    .finally(() => { posting = false })

  async function poll() {
    const { updates } = (await read(`${STORIES}/${story.id}/updates?after=${last}`)).body
    seen.push(...updates.map((update) => update.id))
    last = updates.at(-1)?.id ?? last
  }
  while (posting) await poll()
  await poll()

  const results = await posts
  assert.deepEqual(results.map((res) => res.status), Array(10).fill(201))
  assert.deepEqual(seen.toSorted(), results.map((res) => res.body.id).toSorted())
})

test('only a published article can be linked, and the link hides while it is not published', async () => {
  const draft = await addArticle('draft')
  const article = await addArticle('published')
  assert.equal((await write('post', ADMIN, { title: 'Storm', article: String(draft._id) })).status, 400)
  assert.equal((await write('post', ADMIN, { title: 'Storm', article: MISSING })).status, 400)

  const story = await open({ title: 'Storm', article: String(article._id) })
  const link = { id: String(article._id), title: 'A published article' }
  assert.deepEqual(story.article, link)
  assert.deepEqual((await read(STORIES)).body.stories[0].article, link)

  await Article.updateOne({ _id: article._id }, { status: 'unpublished' })
  assert.equal((await read(`${STORIES}/${story.id}`)).body.article, null)
  // The title can still be changed while the linked article is hidden.
  assert.equal((await write('patch', `${ADMIN}/${story.id}`, { title: 'Big storm' })).status, 200)

  assert.equal((await write('patch', `${ADMIN}/${story.id}`, { article: null })).status, 200)
  assert.equal((await LiveStory.findById(story.id)).article, null)
})

test('two editors cannot save over each other, and the same save sent twice succeeds', async () => {
  const story = await open()
  const save = (title) => write('patch', `${ADMIN}/${story.id}`, { title, updatedAt: story.updatedAt })

  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal((await save('First')).status, 200)
  assert.equal((await save('Second')).status, 409)
  assert.equal((await save('First')).status, 200)
  assert.equal((await LiveStory.findById(story.id)).title, 'First')
})

test('unknown stories give 404', async () => {
  assert.equal((await read(`${STORIES}/${MISSING}`)).status, 404)
  assert.equal((await read(`${STORIES}/${MISSING}/updates`)).status, 404)
  assert.equal((await post(MISSING, 'x')).status, 404)
  assert.equal((await write('patch', `${ADMIN}/${MISSING}`, { title: 'x' })).status, 404)
})

test('updates keep the name of an Editor whose account is deleted', async () => {
  const story = await open()
  await post(story.id, 'One')
  const admin = await addUser('ada', 'admin')

  await deleteUser(admin.user._id, editor.user._id)

  assert.equal((await read(`${STORIES}/${story.id}/updates`)).body.updates[0].author, 'eve')
})

test('a listening reader gets each event once, and only when the change can be read (T3.05)', async () => {
  const server = http.createServer(app)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const reader = connect(`http://127.0.0.1:${server.address().port}`, {
    path: '/api/socket.io', transports: ['polling'], extraHeaders: { Origin: env.clientOrigins[0] },
  })
  const received = []
  const checks = []
  reader.onAny((name, payload) => {
    received.push([name, payload])
    const path = { 'live-story': `${STORIES}/${payload.id}`, 'breaking-news': `/api/articles/${payload.id}` }[name]
      ?? `${STORIES}/${payload.storyId}/updates`
    checks.push(read(path).then((res) => {
      assert.equal(res.status, 200)
      if (name === 'live-update') assert.ok(res.body.updates.some((update) => update.id === payload.id))
    }))
  })

  try {
    await new Promise((resolve, reject) => reader.once('connect', resolve).once('connect_error', reject))

    const story = await open()
    const posted = (await post(story.id, '<p>One</p>')).body
    const category = await Category.create({ name: 'Travel', slug: 'travel' })
    const draft = (await write('post', '/api/admin/articles', {
      title: 'Storm', summary: 's', content: '<p>c</p>', category: String(category._id), isBreaking: true,
    })).body
    assert.equal((await write('post', `/api/admin/articles/${draft.id}/publish`)).status, 200)
    const closed = (await write('patch', `${ADMIN}/${story.id}`, { status: 'closed' })).body
    assert.equal((await post(story.id, 'Late')).status, 409)

    const deadline = Date.now() + 5000
    while (received.length < 4 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20))

    assert.deepEqual(received.map(([name]) => name), ['live-story', 'live-update', 'breaking-news', 'live-story'])
    assert.deepEqual([received[0][1], received[1][1], received[3][1]], [story, posted, closed])
    assert.deepEqual(Object.keys(received[2][1]), ['id', 'title', 'summary', 'category', 'publishedAt'])
    await Promise.all(checks)
  } finally {
    reader.disconnect()
    io.engine.close()
    await new Promise((resolve) => server.close(resolve))
  }
})
