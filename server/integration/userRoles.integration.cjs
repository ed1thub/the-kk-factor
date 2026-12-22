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
const RoleChange = require('../src/models/RoleChange')
const { generateAccessToken } = require('../src/utils/tokens')

// Admin user and role management against a real MongoDB (T2.28, US-16).
env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const dbName = `kkfactor_roles_test_${crypto.randomUUID().replaceAll('-', '')}`
const mongoUri = 'mongodb://127.0.0.1:27018/?replicaSet=kkfactor-rs&directConnection=true'

const cookies = {}
const ids = {}

async function addUser(name, role) {
  const user = await User.create({ name, email: `${name.toLowerCase()}@example.invalid`, passwordHash: 'unused', role })
  const session = await RefreshSession.create({
    userId: user._id, tokenHash: crypto.randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + 3600000),
  })
  ids[name] = String(user._id)
  cookies[name] = `accessToken=${generateAccessToken(ids[name], String(session._id))}`
}

const list = (as, query = {}) => request(app).get('/api/admin/users').query(query).set('Cookie', cookies[as])
const setRole = (as, name, role) => request(app)
  .patch(`/api/admin/users/${ids[name]}`).set('Origin', env.clientOrigins[0]).set('Cookie', cookies[as]).send({ role })
const roleOf = async (name) => (await User.findById(ids[name])).role

before(async () => {
  await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5000 })
  await Promise.all([User.init(), RefreshSession.init(), RoleChange.init()])
})

beforeEach(async () => {
  await Promise.all([User.deleteMany(), RefreshSession.deleteMany(), RoleChange.deleteMany()])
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
    { id: ids.Cleo, name: 'Cleo', email: 'cleo@example.invalid', role: 'reader' },
  ])
})

test('a new role works on the next request and is recorded (TC-16-02, TC-16-05, TC-16-06)', async () => {
  const access = () => request(app).get('/api/admin/access').set('Cookie', cookies.Cleo)
  assert.equal((await access()).status, 403)

  const res = await setRole('Ada', 'Cleo', 'editor')
  assert.equal(res.status, 200)
  assert.deepEqual(res.body, { id: ids.Cleo, name: 'Cleo', email: 'cleo@example.invalid', role: 'editor' })
  assert.equal((await access()).status, 200)

  assert.equal((await setRole('Ada', 'Cleo', 'reader')).status, 200)
  assert.equal((await access()).status, 403)

  const [first, second] = await RoleChange.find().sort({ at: 1 }).lean()
  assert.deepEqual([String(first.changedBy), String(first.user), first.from, first.to], [ids.Ada, ids.Cleo, 'reader', 'editor'])
  assert.deepEqual([second.from, second.to], ['editor', 'reader'])
  assert.ok(Math.abs(Date.now() - first.at) < 60000)
})

test('choosing the role the user already has changes and records nothing', async () => {
  assert.equal((await setRole('Ada', 'ben', 'editor')).status, 200)
  assert.equal(await RoleChange.countDocuments(), 0)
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
  assert.equal(await RoleChange.countDocuments(), 0)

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
