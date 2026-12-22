const request = require('supertest')
const crypto = require('node:crypto')

const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const { generateAccessToken } = require('../src/utils/tokens')

// Admin user and role management (T2.28, US-16): who may call it, and input checks.
// MongoDB is mocked; role changes on a real database are in integration/userRoles.integration.cjs.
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

test('a role change from another website is refused', async () => {
  jest.spyOn(User, 'findById').mockResolvedValue({ _id: adminId, role: 'admin' })
  const res = await request(app)
    .patch(`/api/admin/users/${otherId}`)
    .set('Origin', 'https://evil.example')
    .set('Cookie', `accessToken=${generateAccessToken(adminId, sessionId)}`)
    .send({ role: 'admin' })

  expect(res.status).toBe(403)
  expect(transaction).not.toHaveBeenCalled()
})

test('lists name, email and role only, by name, and never caches (TC-16-01)', async () => {
  const query = mockUsers([{
    _id: otherId, name: 'Ana', email: 'ana@example.com', role: 'reader', passwordHash: 'secret', adminVersion: 3,
  }])

  const res = await send('get', '/api/admin/users?page=2&limit=5', 'admin')

  expect(res.status).toBe(200)
  expect(res.headers['cache-control']).toBe('no-store')
  expect(res.body).toEqual({
    users: [{ id: otherId, name: 'Ana', email: 'ana@example.com', role: 'reader' }],
    pagination: { page: 2, limit: 5, total: 1, totalPages: 1 },
  })
  expect(query.sort).toHaveBeenCalledWith({ name: 1, _id: 1 })
  expect(query.skip).toHaveBeenCalledWith(5)
})

test('searches names and emails as plain text', async () => {
  mockUsers([])

  await send('get', '/api/admin/users?search=ana.%2B*', 'admin')

  const pattern = { $regex: 'ana\\.\\+\\*', $options: 'i' }
  expect(User.find).toHaveBeenCalledWith({ $or: [{ name: pattern }, { email: pattern }] })
})

test.each(['search=', 'search[$ne]=x', 'page=0', 'limit=101', 'role=admin', 'status=draft'])(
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

test('refuses an invalid user ID', async () => {
  expect((await send('patch', '/api/admin/users/abc', 'admin', { role: 'editor' })).status).toBe(400)
})
