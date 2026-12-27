const request = require('supertest')
const crypto = require('node:crypto')

const app = require('../src/app')
const env = require('../src/config/env')
const LiveStory = require('../src/models/LiveStory')
const LiveUpdate = require('../src/models/LiveUpdate')
const RefreshSession = require('../src/models/RefreshSession')
const User = require('../src/models/User')
const { generateAccessToken } = require('../src/utils/tokens')

// Live stories and updates (T3.01, US-11): who may write, and input checks. MongoDB is mocked;
// saving, closing and replay on a real database are in integration/liveUpdates.integration.cjs.
env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'
const storyId = '507f1f77bcf86cd799439021'
const updateId = '507f1f77bcf86cd799439022'

const STORIES = '/api/live-stories'
const ADMIN = '/api/admin/live-stories'

let create
let transaction
beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists').mockResolvedValue({ _id: sessionId })
  create = jest.spyOn(LiveStory, 'create').mockRejectedValue(new Error('must not run'))
  transaction = jest.spyOn(LiveStory.db, 'transaction').mockRejectedValue(new Error('must not run'))
})

afterEach(() => {
  jest.restoreAllMocks()
})

function send(method, path, role, body, origin = env.clientOrigins[0]) {
  if (role) jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, role, name: 'Eve' })
  const req = request(app)[method](path).set('Origin', origin)
  if (role) req.set('Cookie', `accessToken=${generateAccessToken(userId, sessionId)}`)
  return req.send(body)
}

function mockFind(model, result) {
  const query = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) }
  for (const method of ['sort', 'skip', 'limit', 'populate', 'lean']) query[method] = jest.fn(() => query)
  jest.spyOn(model, 'find').mockReturnValue(query)
  return query
}

function nothingWritten() {
  expect(create).not.toHaveBeenCalled()
  expect(transaction).not.toHaveBeenCalled()
}

const WRITES = [
  ['post', ADMIN, { title: 'Storm' }],
  ['patch', `${ADMIN}/${storyId}`, { status: 'closed' }],
  ['post', `${ADMIN}/${storyId}/updates`, { body: '<p>News</p>' }],
]

describe.each(WRITES)('Access to %s %s', (method, path, body) => {
  test('is refused without a login', async () => {
    expect((await send(method, path, null, body)).status).toBe(401)
    nothingWritten()
  })

  test('is refused for a Reader', async () => {
    expect((await send(method, path, 'reader', body)).status).toBe(403)
    nothingWritten()
  })

  test('is refused from another website', async () => {
    expect((await send(method, path, 'editor', body, 'https://evil.example')).status).toBe(403)
    nothingWritten()
  })
})

test.each([
  ['post', ADMIN, {}],
  ['post', ADMIN, { title: '   ' }],
  ['post', ADMIN, { title: 'x'.repeat(201) }],
  ['post', ADMIN, { title: { $gt: '' } }],
  ['post', ADMIN, { title: 'Storm', article: 'abc' }],
  ['post', ADMIN, { title: 'Storm', status: 'closed' }],
  ['post', ADMIN, { title: 'Storm', createdBy: userId }],
  ['patch', `${ADMIN}/${storyId}`, {}],
  ['patch', `${ADMIN}/${storyId}`, { updatedAt: '2027-01-01T00:00:00.000Z' }],
  ['patch', `${ADMIN}/${storyId}`, { status: 'paused' }],
  ['patch', `${ADMIN}/${storyId}`, { closedAt: null }],
  ['patch', `${ADMIN}/${storyId}`, { title: 'Storm', updatedAt: 'yesterday' }],
  ['patch', `${ADMIN}/${storyId}`, { title: 'Storm', updatedAt: 5 }],
  ['patch', `${ADMIN}/abc`, { status: 'closed' }],
  ['post', `${ADMIN}/${storyId}/updates`, {}],
  ['post', `${ADMIN}/${storyId}/updates`, []],
  ['post', `${ADMIN}/${storyId}/updates`, { body: 'x'.repeat(2001) }],
  ['post', `${ADMIN}/${storyId}/updates`, { body: `<p>${'&'.repeat(1000)}</p>` }], // longer once cleaned
  ['post', `${ADMIN}/${storyId}/updates`, { body: '<script>alert(1)</script>' }],
  ['post', `${ADMIN}/${storyId}/updates`, { body: '<p>News</p>', author: userId }],
  ['post', `${ADMIN}/abc/updates`, { body: '<p>News</p>' }],
])('%s %s refuses bad input %#', async (method, path, body) => {
  const res = await send(method, path, 'editor', body)

  expect(res.status).toBe(400)
  expect(res.body.error).toEqual(expect.any(String))
  nothingWritten()
})

test.each([
  `${STORIES}?status=paused`,
  `${STORIES}?status=active&status=closed`,
  `${STORIES}?page=0`,
  `${STORIES}?limit=101`,
  `${STORIES}?sort=title`,
  `${STORIES}/abc`,
  `${STORIES}/abc/updates`,
  `${STORIES}/${storyId}/updates?after=abc`,
  `${STORIES}/${storyId}/updates?after[$ne]=x`,
  `${STORIES}/${storyId}/updates?after=${updateId}&before=${updateId}`,
  `${STORIES}/${storyId}/updates?limit=0`,
])('GET %s returns 400', async (path) => {
  expect((await request(app).get(path)).status).toBe(400)
})

const story = {
  _id: storyId, title: 'Storm', status: 'active', createdBy: userId,
  article: { _id: updateId, title: 'Draft about the storm', status: 'draft' },
  createdAt: new Date(1000), updatedAt: new Date(2000), closedAt: null, lastUpdateAt: null,
}

test('lists stories without a login, hides an unpublished article and who opened the story', async () => {
  const query = mockFind(LiveStory, [story])
  jest.spyOn(LiveStory, 'countDocuments').mockResolvedValue(6)

  const res = await request(app).get(`${STORIES}?status=active&page=2&limit=5`)

  expect(res.status).toBe(200)
  expect(res.headers['cache-control']).toBe('no-store')
  expect(LiveStory.find).toHaveBeenCalledWith({ status: { $eq: 'active' } })
  expect(query.skip).toHaveBeenCalledWith(5)
  expect(res.body).toEqual({
    stories: [{
      id: storyId, title: 'Storm', status: 'active', article: null,
      createdAt: '1970-01-01T00:00:01.000Z', updatedAt: '1970-01-01T00:00:02.000Z', closedAt: null, lastUpdateAt: null,
    }],
    pagination: { page: 2, limit: 5, total: 6, totalPages: 2 },
  })
})

test('an update shows the author by name only, or the kept or fallback byline', async () => {
  const update = { _id: updateId, story: storyId, body: '<p>News</p>', createdAt: new Date(1000) }
  jest.spyOn(LiveStory, 'exists').mockResolvedValue({ _id: storyId })
  mockFind(LiveUpdate, [
    { ...update, author: { _id: userId, name: 'Eve', email: 'eve@example.com' } },
    { ...update, author: null, authorName: 'Former Editor' },
    { ...update, author: null },
  ])

  const res = await request(app).get(`${STORIES}/${storyId}/updates?limit=3`)

  expect(res.status).toBe(200)
  expect(res.body.hasMore).toBe(false)
  expect(res.body.updates[0]).toEqual({
    id: updateId, storyId, body: '<p>News</p>', author: 'Eve', createdAt: '1970-01-01T00:00:01.000Z',
  })
  expect(res.body.updates.map((item) => item.author)).toEqual(['Eve', 'Former Editor', 'The KK Factor'])
})
