const { describe, it, before, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const mongoose = require('mongoose')
const bcrypt = require('bcrypt')
const crypto = require('node:crypto')
const env = require('../src/config/env')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')
const origin = 'http://localhost:5173'
env.clientOrigins = [origin]

const app = require('../src/app')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const LoginAttempt = require('../src/models/LoginAttempt')
const { verifyAccessToken, verifyRefreshToken, hashToken } = require('../src/utils/tokens')

describe('T1.12 authentication with real MongoDB', () => {
  const dbName = 'kkfactor_auth_test_' + crypto.randomUUID().replace(/-/g, '')
  const account = {
    name: 'Synthetic Reader',
    email: 'reader@example.com',
    password: crypto.randomBytes(18).toString('hex'),
  }

  before(async () => {
    // Never read MONGODB_URI or connect to staging.
    await mongoose.connect('mongodb://127.0.0.1:27017', {
      dbName,
      serverSelectionTimeoutMS: 5000,
    })
    await Promise.all([User.init(), RefreshSession.init(), LoginAttempt.init()])
  })

  after(async () => {
    try {
      if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) {
        await mongoose.connection.dropDatabase()
      }
    } finally {
      await mongoose.disconnect()
    }
  })

  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), RefreshSession.deleteMany({}), LoginAttempt.deleteMany({})])
  })

  function register() {
    return request(app).post('/api/auth/register').set('Origin', origin).send(account)
  }

  function login(email = account.email, password = account.password) {
    return request(app).post('/api/auth/login').set('Origin', origin).send({ email, password })
  }

  it('TC-03-01 stores a bcrypt hash in MongoDB, not plaintext', async () => {
    const response = await register()
    assert.equal(response.status, 201)
    const stored = await User.collection.findOne({ email: account.email })
    assert.notEqual(stored, null)
    assert.equal(stored.role, 'reader')
    assert.equal(stored.password, undefined)
    assert.notEqual(stored.passwordHash, account.password)
    assert.equal(bcrypt.getRounds(stored.passwordHash), 12)
    assert.equal(await bcrypt.compare(account.password, stored.passwordHash), true)
    assert.deepEqual(response.body.user, {
      id: String(stored._id), name: account.name, email: account.email, role: 'reader',
    })
  })

  it('TC-03-02 logs in, issues cookie-only JWTs and authenticates the user', async () => {
    assert.equal((await register()).status, 201)
    const response = await login()
    assert.equal(response.status, 200)
    const cookies = response.headers['set-cookie']
    assert.equal(cookies.length, 2)
    const access = cookies.find(cookie => cookie.startsWith('accessToken=')).split(';')[0]
    const refresh = cookies.find(cookie => cookie.startsWith('refreshToken=')).split(';')[0]
    const accessToken = access.slice('accessToken='.length)
    const refreshToken = refresh.slice('refreshToken='.length)
    const userId = response.body.user.id
    assert.equal(verifyAccessToken(accessToken).sub, userId)
    assert.equal(verifyRefreshToken(refreshToken).sub, userId)
    assert.deepEqual(response.body, {
      message: 'Login successful',
      user: { id: userId, name: account.name, email: account.email, role: 'reader' },
    })
    const session = await RefreshSession.collection.findOne({
      userId: new mongoose.Types.ObjectId(userId),
    })
    assert.notEqual(session, null)
    assert.equal(session.tokenHash, hashToken(refreshToken))
    const profile = await request(app).get('/api/auth/me').set('Cookie', access)
    assert.equal(profile.status, 200)
    assert.deepEqual(profile.body.user, response.body.user)
  })

  it('TC-03-04 returns identical generic errors for wrong password and unknown email', async () => {
    assert.equal((await register()).status, 201)
    const wrong = await login(account.email, 'incorrect-' + account.password)
    const unknown = await login('unknown@example.com')
    assert.equal(wrong.status, 401)
    assert.equal(unknown.status, 401)
    assert.deepEqual(wrong.body, { error: 'Invalid email or password' })
    assert.deepEqual(unknown.body, wrong.body)
    assert.equal(wrong.headers['set-cookie'], undefined)
    assert.equal(unknown.headers['set-cookie'], undefined)
    assert.equal(await RefreshSession.countDocuments(), 0)
  })
})
