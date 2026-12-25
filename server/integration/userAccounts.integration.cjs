const { test, before, beforeEach, after } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const mongoose = require('mongoose')
const request = require('supertest')

process.env.NODE_ENV = 'test'

const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const UserChange = require('../src/models/UserChange')
const Article = require('../src/models/Article')
const Category = require('../src/models/Category')
const Playlist = require('../src/models/Playlist')
const LoginAttempt = require('../src/models/LoginAttempt')
const { generateAccessToken } = require('../src/utils/tokens')

// Admin user and role management against a real MongoDB (T2.28, US-16).
env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const dbName = `kkfactor_roles_test_${crypto.randomUUID().replaceAll('-', '')}`
const mongoUri = 'mongodb://127.0.0.1:27018/?replicaSet=kkfactor-rs&directConnection=true'

const cookies = {}
const ids = {}

const PASSWORD = 'integration-only-1'
let passwordHash

async function addUser(name, role) {
  const user = await User.create({ name, email: `${name.toLowerCase()}@example.invalid`, passwordHash, role })
  const session = await RefreshSession.create({
    userId: user._id, tokenHash: crypto.randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + 3600000),
  })
  ids[name] = String(user._id)
  cookies[name] = `accessToken=${generateAccessToken(ids[name], String(session._id))}`
}

const list = (as, query = {}) => request(app).get('/api/admin/users').query(query).set('Cookie', cookies[as])
const setRole = (as, name, role) => request(app)
  .patch(`/api/admin/users/${ids[name]}`).set('Origin', env.clientOrigins[0]).set('Cookie', cookies[as]).send({ role })
const call = (method, as, name, path = '', body) => request(app)
  [method](`/api/admin/users/${ids[name]}${path}`).set('Origin', env.clientOrigins[0]).set('Cookie', cookies[as]).send(body)
const suspend = (as, name, days) => call('put', as, name, '/suspension', { days })
const lift = (as, name) => call('delete', as, name, '/suspension')
const remove = (as, name) => call('delete', as, name)
const me = (name) => request(app).get('/api/auth/me').set('Cookie', cookies[name])
const login = (name) => request(app).post('/api/auth/login').set('Origin', env.clientOrigins[0])
  .send({ email: `${name.toLowerCase()}@example.invalid`, password: PASSWORD })
const roleOf = async (name) => (await User.findById(ids[name])).role

before(async () => {
  await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5000 })
  await Promise.all([User, RefreshSession, UserChange, Article, Category, Playlist, LoginAttempt].map((model) => model.init()))
  passwordHash = await User.hashPassword(PASSWORD)
})

beforeEach(async () => {
  await Promise.all([User, RefreshSession, UserChange, Article, Category, Playlist, LoginAttempt].map((model) => model.deleteMany()))
  await addUser('Ada', 'admin')
  await addUser('ben', 'editor')
  await addUser('Cleo', 'reader')
})

after(async () => {
  try {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase()
  } finally {
    await mongoose.disconnect()
  }
})

test('lists by name and searches name and email (TC-16-01)', async () => {
  assert.deepEqual((await list('Ada')).body.users.map((user) => user.name), ['Ada', 'ben', 'Cleo'])
  assert.deepEqual((await list('Ada', { search: 'CLEO@example' })).body.users, [
    { id: ids.Cleo, name: 'Cleo', email: 'cleo@example.invalid', role: 'reader', suspended: false, suspendedUntil: null },
  ])
})

test('a new role works on the next request and is recorded (TC-16-02, TC-16-05, TC-16-06)', async () => {
  const access = () => request(app).get('/api/admin/access').set('Cookie', cookies.Cleo)
  assert.equal((await access()).status, 403)

  const res = await setRole('Ada', 'Cleo', 'editor')
  assert.equal(res.status, 200)
  assert.deepEqual(res.body, { id: ids.Cleo, name: 'Cleo', email: 'cleo@example.invalid', role: 'editor', suspended: false, suspendedUntil: null })
  assert.equal((await access()).status, 200)

  assert.equal((await setRole('Ada', 'Cleo', 'reader')).status, 200)
  assert.equal((await access()).status, 403)

  const [first, second] = await UserChange.find().sort({ at: 1 }).lean()
  assert.deepEqual([String(first.changedBy), String(first.user), first.from, first.to], [ids.Ada, ids.Cleo, 'reader', 'editor'])
  assert.deepEqual([second.from, second.to], ['editor', 'reader'])
  assert.ok(Math.abs(Date.now() - first.at) < 60000)
})

test('choosing the role the user already has changes and records nothing', async () => {
  assert.equal((await setRole('Ada', 'ben', 'editor')).status, 200)
  assert.equal(await UserChange.countDocuments(), 0)
})

test('an unknown user gives 404', async () => {
  ids.Nobody = String(new mongoose.Types.ObjectId())
  assert.equal((await setRole('Ada', 'Nobody', 'editor')).status, 404)
})

test('the last Admin cannot be demoted (TC-16-04)', async () => {
  const res = await setRole('Ada', 'Ada', 'reader')
  assert.equal(res.status, 409)
  assert.equal(res.body.error, 'There must be at least one Admin')
  assert.equal(await roleOf('Ada'), 'admin')
  assert.equal(await UserChange.countDocuments(), 0)

  await setRole('Ada', 'ben', 'admin')
  assert.equal((await setRole('Ada', 'Ada', 'reader')).status, 200)
  assert.equal(await roleOf('Ada'), 'reader')
})

test('two Admins demoting each other at once still leave one (TC-16-04)', async () => {
  for (let round = 0; round < 10; round += 1) {
    await User.updateMany({ _id: { $in: [ids.Ada, ids.ben] } }, { role: 'admin' })
    const results = await Promise.all([setRole('Ada', 'ben', 'reader'), setRole('ben', 'Ada', 'reader')])
    const statuses = results.map((res) => res.status).sort()
    assert.equal(statuses[0], 200)
    assert.equal(statuses[1], 403)
    assert.equal(await User.countDocuments({ role: 'admin' }), 1, `round ${round}`)
  }
})

test('a suspension ends the session, blocks the login and can be lifted (TC-16-07)', async () => {
  assert.equal((await me('Cleo')).status, 200)
  const res = await suspend('Ada', 'Cleo', null)
  assert.equal(res.status, 200)
  assert.deepEqual([res.body.suspended, res.body.suspendedUntil], [true, null])
  assert.equal((await me('Cleo')).status, 401)

  const refused = await login('Cleo')
  assert.equal(refused.status, 403)
  assert.deepEqual(refused.body, { error: 'This account is suspended', suspendedUntil: null })
  assert.equal(refused.headers['set-cookie'], undefined)

  assert.equal((await lift('Ada', 'Cleo')).body.suspended, false)
  assert.equal((await login('Cleo')).status, 200)
  assert.equal((await me('Cleo')).status, 401, 'the old session stays ended')
  assert.deepEqual((await UserChange.find().sort({ at: 1 }).lean()).map((change) => change.action), ['suspend', 'unsuspend'])
})

test('a suspension for some days ends by itself, and the days can be changed (TC-16-08)', async () => {
  const daysLeft = (res) => (new Date(res.body.suspendedUntil) - Date.now()) / 86400000
  assert.ok(Math.abs(daysLeft(await suspend('Ada', 'Cleo', 7)) - 7) < 0.01)
  assert.ok(Math.abs(daysLeft(await suspend('Ada', 'Cleo', 2)) - 2) < 0.01)
  assert.equal(new Date((await login('Cleo')).body.suspendedUntil) > new Date(), true)

  await User.updateOne({ _id: ids.Cleo }, { suspendedUntil: new Date(Date.now() - 1000) })
  assert.equal((await login('Cleo')).status, 200)
})

test('deleting an account removes its sessions and playlists and keeps its articles with the name (TC-16-09)', async () => {
  const category = await Category.create({ name: 'Health', slug: 'health' })
  const article = await Article.create({
    title: 'Kept', summary: 'Kept', content: '<p>Kept</p>', category: category._id, author: ids.ben, status: 'published', publishedAt: new Date(),
  })
  await Playlist.create([{ owner: ids.ben, name: 'Mine' }, { owner: ids.Cleo, name: 'Other' }])

  assert.equal((await remove('Ada', 'ben')).status, 204)
  assert.equal(await User.exists({ _id: ids.ben }), null)
  assert.equal(await RefreshSession.countDocuments({ userId: ids.ben }), 0)
  assert.deepEqual((await Playlist.find().lean()).map((list) => list.name), ['Other'])
  assert.equal((await me('ben')).status, 401)
  assert.equal((await login('ben')).status, 401)
  assert.equal((await request(app).get(`/api/articles/${article._id}`)).body.author, 'ben')
  assert.equal((await request(app).get('/api/admin/articles').set('Cookie', cookies.Ada)).body.articles[0].author.name, 'ben')

  const [record] = await UserChange.find().lean()
  assert.deepEqual([record.action, String(record.user), record.from], ['delete', ids.ben, 'editor'])
  assert.equal((await remove('Ada', 'ben')).status, 404)
})

test('an Admin who is suspended does not count as the Admin that must remain (TC-16-04)', async () => {
  await setRole('Ada', 'ben', 'admin')
  assert.equal((await suspend('Ada', 'ben', 30)).status, 200)
  assert.equal((await setRole('Ada', 'Ada', 'reader')).status, 409)
})

for (const [name, action] of [['suspending', (as, other) => suspend(as, other, null)], ['deleting', remove]]) {
  test(`two Admins ${name} each other at once still leave one (TC-16-04)`, async () => {
    for (let round = 0; round < 5; round += 1) {
      await Promise.all([User.deleteMany(), RefreshSession.deleteMany()])
      await addUser('Ada', 'admin')
      await addUser('ben', 'admin')
      const results = await Promise.all([action('Ada', 'ben'), action('ben', 'Ada')])
      assert.equal(results.filter((res) => res.status < 300).length, 1, `round ${round}: ${results.map((res) => res.status)}`)
      assert.equal(await User.countDocuments({ role: 'admin', suspendedAt: null }), 1)
    }
  })
}
