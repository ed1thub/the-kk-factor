const request = require('supertest')
const crypto = require('node:crypto')

const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const { generateAccessToken } = require('../src/utils/tokens')

// Admin user and role management (T2.28, US-16): who may call it, and input checks.
// MongoDB is mocked; role changes on a real database are in integration/userAccounts.integration.cjs.
env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const adminId = '507f1f77bcf86cd799439011'
const otherId = '507f1f77bcf86cd799439013'
const sessionId = '507f1f77bcf86cd799439012'

let transaction
beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists').mockResolvedValue({ _id: sessionId })
  transaction = jest.spyOn(User.db, 'transaction').mockRejectedValue(new Error('must not run'))
})

afterEach(() => {
  jest.restoreAllMocks()
})

function send(method, path, role, body) {
  if (role) jest.spyOn(User, 'findById').mockResolvedValue({ _id: adminId, role })
  const req = request(app)[method](path).set('Origin', env.clientOrigins[0])
  if (role) req.set('Cookie', `accessToken=${generateAccessToken(adminId, sessionId)}`)
  return body === undefined ? req : req.send(body)
}

function mockUsers(users) {
  const query = { then: (resolve, reject) => Promise.resolve(users).then(resolve, reject) }
  for (const method of ['collation', 'sort', 'skip', 'limit', 'select', 'lean']) query[method] = jest.fn(() => query)
  jest.spyOn(User, 'find').mockReturnValue(query)
  jest.spyOn(User, 'countDocuments').mockResolvedValue(users.length)
  return query
}

describe.each([
  ['get', '/api/admin/users', undefined],
  ['patch', `/api/admin/users/${otherId}`, { role: 'editor' }],
  ['put', `/api/admin/users/${otherId}/suspension`, { days: 7 }],
  ['delete', `/api/admin/users/${otherId}/suspension`, undefined],
  ['delete', `/api/admin/users/${otherId}`, undefined],
])('Access to %s %s (TC-16-03)', (method, path, body) => {
  test('is refused without a login', async () => {
    expect((await send(method, path, null, body)).status).toBe(401)
  })

  test.each(['editor', 'reader'])('is refused for an %s', async (role) => {
    const find = jest.spyOn(User, 'find')

    expect((await send(method, path, role, body)).status).toBe(403)
    expect(find).not.toHaveBeenCalled()
    expect(transaction).not.toHaveBeenCalled()
  })
})

test.each([
  ['patch', '', { role: 'admin' }],
  ['put', '/suspension', { days: null }],
  ['delete', '/suspension', undefined],
  ['delete', '', undefined],
])('%s %s from another website is refused', async (method, path, body) => {
  jest.spyOn(User, 'findById').mockResolvedValue({ _id: adminId, role: 'admin' })
  const res = await request(app)
  [method](`/api/admin/users/${otherId}${path}`)
    .set('Origin', 'https://evil.example')
    .set('Cookie', `accessToken=${generateAccessToken(adminId, sessionId)}`)
    .send(body)

  expect(res.status).toBe(403)
  expect(transaction).not.toHaveBeenCalled()
})

test('lists name, email and role only, by name, and never caches (TC-16-01)', async () => {
  const query = mockUsers([{
    _id: otherId, name: 'Ana', email: 'ana@example.com', role: 'reader', passwordHash: 'secret', adminVersion: 3,
    suspendedAt: new Date(0), suspendedUntil: new Date('2999-01-01'),
  }])

  const res = await send('get', '/api/admin/users?page=2&limit=5', 'admin')

  expect(res.status).toBe(200)
  expect(res.headers['cache-control']).toBe('no-store')
  expect(res.body).toEqual({
    users: [{
      id: otherId, name: 'Ana', email: 'ana@example.com', role: 'reader', suspended: true, suspendedUntil: '2999-01-01T00:00:00.000Z',
    }],
    counts: { admin: 1, editor: 1, reader: 1 }, // the mock gives 1 for each role
    pagination: { page: 2, limit: 5, total: 3, totalPages: 1 },
  })
  expect(query.sort).toHaveBeenCalledWith({ name: 1, _id: 1 })
  expect(query.skip).toHaveBeenCalledWith(5)
})

test('lists one role at a time, and a suspension that ran out as not suspended', async () => {
  mockUsers([{
    _id: otherId, name: 'Ana', email: 'ana@example.com', role: 'editor', suspendedAt: new Date(0), suspendedUntil: new Date(1),
  }])

  const res = await send('get', '/api/admin/users?role=editor', 'admin')

  expect(User.find).toHaveBeenCalledWith({ role: 'editor' })
  expect(User.countDocuments).toHaveBeenCalledWith({ role: 'editor' })
  expect(res.body.pagination.total).toBe(1) // the tab that is open, not every account
  expect(res.body.users[0]).toMatchObject({ suspended: false, suspendedUntil: null })
})

test('searches names and emails as plain text', async () => {
  mockUsers([])

  await send('get', '/api/admin/users?search=ana.%2B*', 'admin')

  const pattern = { $regex: 'ana\\.\\+\\*', $options: 'i' }
  expect(User.find).toHaveBeenCalledWith({ $or: [{ name: pattern }, { email: pattern }] })
  expect(User.countDocuments).toHaveBeenCalledWith({ role: 'reader', $or: [{ name: pattern }, { email: pattern }] })
})

test.each(['search=', 'search[$ne]=x', 'page=0', 'limit=101', 'role=owner', 'role[$ne]=admin', 'role=admin&role=reader', 'status=draft'])(
  'refuses the list query %s',
  async (query) => {
    const find = jest.spyOn(User, 'find')

    expect((await send('get', `/api/admin/users?${query}`, 'admin')).status).toBe(400)
    expect(find).not.toHaveBeenCalled()
  },
)

test.each([
  ['an unknown role', { role: 'owner' }],
  ['a missing role', {}],
  ['a query object', { role: { $ne: 'reader' } }],
  ['any other field', { role: 'editor', email: 'x@example.com' }],
  ['a list', ['editor']],
])('refuses %s', async (name, body) => {
  const res = await send('patch', `/api/admin/users/${otherId}`, 'admin', body)

  expect(res.status).toBe(400)
  expect(res.body.error).toBe('Send only role: admin, editor or reader')
  expect(transaction).not.toHaveBeenCalled()
})

test.each([
  ['no days', {}],
  ['zero days', { days: 0 }],
  ['half a day', { days: 1.5 }],
  ['text', { days: '7' }],
  ['more than 3650 days', { days: 3651 }],
  ['any other field', { days: 7, role: 'admin' }],
])('refuses a suspension with %s', async (name, body) => {
  const res = await send('put', `/api/admin/users/${otherId}/suspension`, 'admin', body)

  expect(res.status).toBe(400)
  expect(res.body.error).toBe('Send only days: 1 to 3650, or null for no end date')
  expect(transaction).not.toHaveBeenCalled()
})

test.each([
  ['patch', '', { role: 'editor' }],
  ['put', '/suspension', { days: 7 }],
  ['delete', '/suspension', undefined],
  ['delete', '', undefined],
])('%s %s refuses an invalid user ID', async (method, path, body) => {
  expect((await send(method, `/api/admin/users/abc${path}`, 'admin', body)).status).toBe(400)
})

test.each([
  ['put', '/suspension', { days: 7 }],
  ['delete', '', undefined],
])('%s %s is refused for your own account', async (method, path, body) => {
  const res = await send(method, `/api/admin/users/${adminId}${path}`, 'admin', body)

  expect(res.status).toBe(409)
  expect(res.body.error).toBe('You cannot suspend or delete your own account')
  expect(transaction).not.toHaveBeenCalled()
})

test('a suspended Admin is refused even with a live session', async () => {
  jest.spyOn(User, 'findById').mockResolvedValue({ _id: adminId, role: 'admin', suspendedAt: new Date(), suspendedUntil: null })
  const res = await request(app).get('/api/admin/users').set('Cookie', `accessToken=${generateAccessToken(adminId, sessionId)}`)

  expect(res.status).toBe(401)
})
