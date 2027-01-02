const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const crypto = require('node:crypto')
const yaml = require('js-yaml')
const request = require('supertest')
const { io: connect } = require('socket.io-client')

const app = require('../src/app')
const env = require('../src/config/env')
const Article = require('../src/models/Article')
const LiveStory = require('../src/models/LiveStory')
const RefreshSession = require('../src/models/RefreshSession')
const User = require('../src/models/User')
const { io } = require('../src/services/realtime')
const { generateAccessToken } = require('../src/utils/tokens')

// Real-time events (T3.05, US-11), with real Socket.IO clients over HTTP long-polling. MongoDB is
// mocked; the same requests on a real database are in integration/liveUpdates.integration.cjs.
env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const SOCKET = '/api/socket.io/'
const ORIGIN = env.clientOrigins[0]
const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'
const id = '507f1f77bcf86cd799439021'
const updateId = '507f1f77bcf86cd799439022'

const spec = yaml.load(fs.readFileSync(path.join(__dirname, '../docs/openapi.yaml'), 'utf8'))
const events = spec.paths['/socket.io'].get['x-socket-events']

let server
let url
let clients

beforeAll(async () => {
  server = http.createServer(app)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${server.address().port}`
})

afterAll(async () => {
  io.engine.close() // also the connections that only made a handshake, which keep timers
  await new Promise((resolve) => server.close(resolve))
})

beforeEach(() => {
  clients = []
  jest.spyOn(RefreshSession, 'exists').mockResolvedValue({ _id: sessionId })
})

afterEach(() => {
  jest.restoreAllMocks()
  for (const client of clients) client.disconnect()
})

// A reader: connects like the browser and keeps every event it gets, in order.
async function openReader(options = {}) {
  const client = connect(url, {
    path: '/api/socket.io', transports: ['polling'], forceNew: true, reconnection: false,
    extraHeaders: { Origin: ORIGIN }, ...options,
  })
  clients.push(client)
  client.received = []
  // Socket.IO adds its recovery offset after the payload.
  client.onAny((name, payload) => client.received.push([name, payload]))
  await new Promise((resolve, reject) => {
    client.once('connect', resolve)
    client.once('connect_error', reject)
  })
  return client
}

// Events arrive in order, so once the marker is here, anything sent before it has arrived too.
async function eventsOf(reader) {
  const arrived = new Promise((resolve) => reader.once('marker', resolve))
  io.emit('marker')
  await arrived
  return reader.received.filter(([name]) => name !== 'marker')
}

function send(method, route, body, role = 'editor') {
  jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, role, name: 'Eve', email: 'eve@example.com' })
  return request(url)[method](route)
    .set('Origin', ORIGIN)
    .set('Cookie', `accessToken=${generateAccessToken(userId, sessionId)}`)
    .send(body)
}

const article = {
  _id: id, title: 'Storm', summary: 'A storm', content: '<p>Secret body</p>', image: updateId,
  category: { _id: updateId, name: 'Travel', slug: 'travel' }, author: { _id: userId, name: 'Eve' },
  status: 'published', isBreaking: true, publishedAt: new Date(1000), lastEditedBy: userId,
  editHistory: [{ user: userId, action: 'published', at: new Date(1000), fields: ['status'] }],
  createdAt: new Date(500), updatedAt: new Date(1000),
}

function publish(saved) {
  jest.spyOn(Article.db, 'transaction').mockImplementation(async () => saved)
  jest.spyOn(Article, 'populate').mockImplementation(async (value) => value)
  return send('post', `/api/admin/articles/${id}/publish`)
}

const story = {
  _id: id, title: 'Storm', status: 'active', createdBy: userId, article: { _id: updateId, title: 'Draft', status: 'draft' },
  createdAt: new Date(1000), updatedAt: new Date(2000), closedAt: null, lastUpdateAt: null,
}
story.populate = async () => story

function postUpdate() {
  jest.spyOn(LiveStory.db, 'transaction')
    .mockResolvedValue({ _id: updateId, story: id, body: '<p>News</p>', createdAt: new Date(3000) })
  return send('post', `/api/admin/live-stories/${id}/updates`, { body: '<p>News</p>' })
}

function expectContract(name, payload) {
  const schema = events[name].payload.$ref.split('/').at(-1)
  expect(Object.keys(payload).toSorted()).toEqual(spec.components.schemas[schema].required.toSorted())
}

test('publishing a breaking article sends breaking-news with public fields only (TC-11-01)', async () => {
  const reader = await openReader()

  expect((await publish(article)).status).toBe(200)

  const received = await eventsOf(reader)
  expect(received).toEqual([['breaking-news', {
    id, title: 'Storm', summary: 'A storm', category: { id: updateId, name: 'Travel', slug: 'travel' },
    publishedAt: '1970-01-01T00:00:01.000Z',
  }]])
  expectContract(...received[0])
})

test('posting an update sends live-update to every reader, as the REST API returns it (TC-11-03)', async () => {
  const readers = await Promise.all([openReader(), openReader()])

  const res = await postUpdate()

  expect(res.status).toBe(201)
  for (const reader of readers) {
    const received = await eventsOf(reader)
    expect(received).toEqual([['live-update', res.body]])
    expect(JSON.stringify(received)).not.toMatch(/eve@example|createdBy/)
    expectContract(...received[0])
  }
})

test('opening and closing a story send live-story for the LIVE badge (TC-11-02)', async () => {
  const reader = await openReader()
  jest.spyOn(LiveStory, 'create').mockResolvedValue(story)
  const opened = await send('post', '/api/admin/live-stories', { title: 'Storm' })

  const closedStory = { ...story, status: 'closed', closedAt: new Date(4000) }
  closedStory.populate = async () => closedStory
  jest.spyOn(LiveStory.db, 'transaction').mockResolvedValue(closedStory)
  const closed = await send('patch', `/api/admin/live-stories/${id}`, { status: 'closed' })

  const received = await eventsOf(reader)
  expect(received).toEqual([['live-story', opened.body], ['live-story', closed.body]])
  expect(received.map(([, payload]) => payload.status)).toEqual(['active', 'closed'])
  expect(received[0][1].article).toBeNull() // linked to a draft
  expectContract(...received[0])
})

test('sends nothing for drafts, ordinary articles and requests that fail', async () => {
  const reader = await openReader()
  const conflict = Object.assign(new Error('Conflict'), { status: 409 })

  expect((await publish({ ...article, isBreaking: false })).status).toBe(200)
  expect((await publish({ ...article, category: null })).status).toBe(200) // readers cannot open it either
  // Saving a draft that is flagged as breaking.
  expect((await send('patch', `/api/admin/articles/${id}`, { isBreaking: true })).status).toBe(200)

  for (const db of [Article.db, LiveStory.db]) jest.spyOn(db, 'transaction').mockRejectedValue(conflict)
  expect((await send('post', `/api/admin/articles/${id}/publish`)).status).toBe(409)
  expect((await send('post', `/api/admin/live-stories/${id}/updates`, { body: 'x' })).status).toBe(409)
  expect((await send('patch', `/api/admin/live-stories/${id}`, { status: 'closed' })).status).toBe(409)
  expect((await send('post', `/api/admin/live-stories/${id}/updates`, { body: 'x' }, 'reader')).status).toBe(403)

  expect(await eventsOf(reader)).toEqual([])
})

test('a failure to send never fails the publish or the post', async () => {
  const logged = jest.spyOn(console, 'error').mockImplementation(() => {})
  jest.spyOn(io, 'emit').mockImplementation(() => { throw new Error('socket down') })

  expect((await publish(article)).status).toBe(200)
  expect((await postUpdate()).status).toBe(201)
  expect(logged).toHaveBeenCalledTimes(2)
})

test('a client cannot publish: what it sends reaches nobody', async () => {
  const [sender, reader] = await Promise.all([openReader(), openReader()])
  const onServer = io.sockets.sockets.get(sender.id)
  const arrived = new Promise((resolve) => onServer.onAny((name) => name === 'live-story' && resolve()))

  for (const name of Object.keys(events)) sender.emit(name, { id, title: 'Fake' })
  await arrived

  expect(await eventsOf(reader)).toEqual([])
  expect(await eventsOf(sender)).toEqual([])
})

describe('Connection state recovery', () => {
  // Breaks the connection under the client, runs the work while it is away, and waits for it to return.
  async function dropDuring(reader, work) {
    const gone = new Promise((resolve) => reader.once('disconnect', resolve))
    const left = new Promise((resolve) => io.sockets.sockets.get(reader.id).once('disconnect', resolve))
    reader.io.engine.close()
    await Promise.all([gone, left])
    await work()
    const back = new Promise((resolve) => reader.once('connect', resolve))
    reader.connect()
    await back
  }

  test('a reader that drops for a moment gets the missed events once, in order (TC-11-03)', async () => {
    const reader = await openReader()
    await postUpdate()
    await eventsOf(reader)

    await dropDuring(reader, async () => {
      await publish(article)
      await postUpdate()
    })

    expect(reader.recovered).toBe(true)
    expect((await eventsOf(reader)).map(([name]) => name)).toEqual(['live-update', 'breaking-news', 'live-update'])
  })

  test('a reader that had no event before the drop is told to load from the REST API', async () => {
    const reader = await openReader()

    await dropDuring(reader, postUpdate)

    expect(reader.recovered).toBe(false)
    expect(await eventsOf(reader)).toEqual([])
  })
})

describe('Protection of the polling path', () => {
  const handshake = `${SOCKET}?EIO=4&transport=polling`

  test('has the security headers, the request limit and no caching, like every API route', async () => {
    const res = await request(url).get(handshake)

    expect(res.status).toBe(200)
    expect(res.headers).toMatchObject({
      'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'ratelimit-policy': '3000;w=60',
    })
    expect(res.headers['set-cookie']).toBeUndefined()
    expect(res.headers['x-powered-by']).toBeUndefined()
  })

  test('another website can neither read the events nor send anything', async () => {
    const res = await request(url).get(handshake).set('Origin', 'https://evil.example')
    expect(res.headers['access-control-allow-origin']).not.toBe('https://evil.example')

    const { sid } = JSON.parse(res.text.slice(1))
    const post = await request(url).post(`${handshake}&sid=${sid}`).set('Origin', 'https://evil.example').send('40')
    expect(post.status).toBe(403)
  })

  test('refuses WebSocket, and disconnects a client that sends over 1,024 bytes', async () => {
    expect((await request(url).get(`${SOCKET}?EIO=4&transport=websocket`)).status).toBe(400)

    const sender = await openReader()
    const closed = new Promise((resolve) => io.sockets.sockets.get(sender.id).once('disconnect', resolve))
    sender.emit('big', 'x'.repeat(1024))
    expect(await closed).toBe('transport error')
  })
})
