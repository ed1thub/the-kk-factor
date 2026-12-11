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

// Exercise production cookie and error settings against the disposable database.
env.isProduction = true
const app = require('../src/app')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const LoginAttempt = require('../src/models/LoginAttempt')
const { resetRateLimits } = require('../src/middleware/rateLimit')
const { generateAccessToken, verifyAccessToken, verifyRefreshToken, hashToken } = require('../src/utils/tokens')

describe('T1.12 and T1.24 authentication with real MongoDB', () => {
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
    // Every case runs from one address; start each with fresh per-IP request counts (T2.15).
    resetRateLimits()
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

  it('TC-03-03 sets secure production cookie attributes', async () => {
    assert.equal((await register()).status, 201)
    const response = await login()
    assert.equal(response.status, 200)
    const cookies = response.headers['set-cookie']
    assert.equal(cookies.length, 2)
    for (const [name, path, age] of [
      ['accessToken', '/api', 900],
      ['refreshToken', '/api/auth', 604800],
    ]) {
      const cookie = cookies.find(value => value.startsWith(name + '='))
      assert.ok(cookie)
      const attributes = cookie.split(';').slice(1).map(value => value.trim().toLowerCase())
      for (const attribute of ['httponly', 'secure', 'samesite=lax', 'path=' + path, 'max-age=' + age]) {
        assert.ok(attributes.includes(attribute), name + ' missing ' + attribute)
      }
    }
  })

  it('TC-03-05 blocks the sixth failed login and recovers after cooldown', async () => {
    assert.equal((await register()).status, 201)
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await login(account.email, 'incorrect-' + account.password)
      assert.equal(response.status, 401)
      assert.equal(response.headers['set-cookie'], undefined)
    }
    const blocked = await login(account.email, 'incorrect-' + account.password)
    assert.equal(blocked.status, 429)
    const retryAfter = Number(blocked.headers['retry-after'])
    assert.ok(Number.isInteger(retryAfter) && retryAfter > 0 && retryAfter <= 900)
    assert.equal(blocked.headers['set-cookie'], undefined)
    assert.equal((await login()).status, 429)
    assert.equal(await RefreshSession.countDocuments(), 0)
    // Simulate elapsed cooldown only in the isolated test database.
    const past = new Date(Date.now() - 1000)
    const result = await LoginAttempt.updateMany({ blockedUntil: { $gt: new Date() } }, {
      $set: { blockedUntil: past, expiresAt: past },
    })
    assert.equal(result.matchedCount, 1)
    assert.equal((await login()).status, 200)
  })

  it('T2.15 allows at most five password checks for parallel wrong logins', async () => {
    assert.equal((await register()).status, 201)
    const responses = await Promise.all(
      Array.from({ length: 10 }, () => login(account.email, 'incorrect-' + account.password)),
    )
    const statuses = responses.map(response => response.status)
    assert.equal(statuses.filter(status => status === 401).length, 5)
    assert.equal(statuses.filter(status => status === 429).length, 5)
  })

  it('TC-03-06 rejects expired access, rotates refresh and rejects replay', async () => {
    assert.equal((await register()).status, 201)
    const loggedIn = await login()
    assert.equal(loggedIn.status, 200)
    const userId = loggedIn.body.user.id
    const oldRefresh = loggedIn.headers['set-cookie'].find(value => value.startsWith('refreshToken=')).split(';')[0]
    const originalLifetime = env.accessTokenLifetime
    let expired
    try {
      env.accessTokenLifetime = -60
      expired = generateAccessToken(userId, verifyRefreshToken(oldRefresh.split('=')[1]).sid)
    } finally {
      env.accessTokenLifetime = originalLifetime
    }
    assert.equal((await request(app).get('/api/auth/me').set('Cookie', 'accessToken=' + expired)).status, 401)
    const refreshed = await request(app).post('/api/auth/refresh').set('Origin', origin).set('Cookie', oldRefresh)
    assert.equal(refreshed.status, 200)
    assert.deepEqual(refreshed.body, { message: 'Authentication tokens refreshed' })
    const newAccess = refreshed.headers['set-cookie'].find(value => value.startsWith('accessToken=')).split(';')[0]
    const newRefresh = refreshed.headers['set-cookie'].find(value => value.startsWith('refreshToken=')).split(';')[0]
    assert.notEqual(newRefresh, oldRefresh)
    assert.equal((await request(app).get('/api/auth/me').set('Cookie', newAccess)).status, 200)
    const replay = await request(app).post('/api/auth/refresh').set('Origin', origin).set('Cookie', oldRefresh)
    assert.equal(replay.status, 401)
    assert.equal(replay.headers['set-cookie'], undefined)
  })

  it('T2.15 ends the session when an old refresh token is reused', async () => {
    assert.equal((await register()).status, 201)
    const loggedIn = await login()
    const oldRefresh = loggedIn.headers['set-cookie'].find(value => value.startsWith('refreshToken=')).split(';')[0]
    const refreshed = await request(app).post('/api/auth/refresh').set('Origin', origin).set('Cookie', oldRefresh)
    assert.equal(refreshed.status, 200)
    const newRefresh = refreshed.headers['set-cookie'].find(value => value.startsWith('refreshToken=')).split(';')[0]
    // Make the rotation older than the grace period for two tabs refreshing at once.
    await RefreshSession.collection.updateMany({}, { $set: { updatedAt: new Date(Date.now() - 60000) } })
    const replay = await request(app).post('/api/auth/refresh').set('Origin', origin).set('Cookie', oldRefresh)
    assert.equal(replay.status, 401)
    // The thief's replay also ends the real user's session.
    assert.equal((await request(app).post('/api/auth/refresh').set('Origin', origin).set('Cookie', newRefresh)).status, 401)
  })

  it('ST10 logout ends the session, so the old access token is rejected (issue #67)', async () => {
    assert.equal((await register()).status, 201)
    const loggedIn = await login()
    assert.equal(loggedIn.status, 200)
    const access = loggedIn.headers['set-cookie'].find(value => value.startsWith('accessToken=')).split(';')[0]
    const refresh = loggedIn.headers['set-cookie'].find(value => value.startsWith('refreshToken=')).split(';')[0]
    assert.equal((await request(app).get('/api/auth/me').set('Cookie', access)).status, 200)
    const loggedOut = await request(app).post('/api/auth/logout').set('Origin', origin).set('Cookie', refresh)
    assert.equal(loggedOut.status, 200)
    // Even if a browser keeps sending the old access cookie, the API refuses it.
    const after = await request(app).get('/api/auth/me').set('Cookie', access)
    assert.equal(after.status, 401)
    assert.deepEqual(after.body, { error: 'Session has ended' })
    assert.equal((await request(app).post('/api/auth/refresh').set('Origin', origin).set('Cookie', refresh)).status, 401)
  })

  it('TC-03-10 local production-mode error response hides internal details', async () => {
    const original = User.findOne
    const originalLog = console.error
    try {
      User.findOne = () => { throw new Error('synthetic internal failure') }
      console.error = () => {}
      const response = await register()
      assert.equal(response.status, 500)
      assert.deepEqual(response.body, { error: 'Internal server error' })
    } finally {
      User.findOne = original
      console.error = originalLog
    }
  })

  it('TC-03-07/08/09 enforces current database roles on privileged access', async () => {
    const registered = await register()
    assert.equal(registered.status, 201)
    const loggedIn = await login()
    assert.equal(loggedIn.status, 200)
    const cookie = loggedIn.headers['set-cookie'].find(value => value.startsWith('accessToken=')).split(';')[0]
    const endpoint = '/api/admin/access'
    assert.equal((await request(app).get(endpoint)).status, 401)
    assert.equal((await request(app).get(endpoint).set('Cookie', cookie)).status, 403)
    for (const role of ['admin', 'editor', 'reader']) {
      const updated = await User.updateOne({ _id: registered.body.user.id }, { $set: { role } })
      assert.equal(updated.matchedCount, 1)
      const response = await request(app).get(endpoint).set('Cookie', cookie)
      assert.equal(response.status, role === 'reader' ? 403 : 200)
    }
  })

  it('blocks the twenty-first failed login despite changing Azure forwarded ports', async () => {
    const clientIp = '203.0.113.105'
    const swaIp = '13.75.34.197'

    assert.equal(app.get('trust proxy'), 2)

    for (let attempt = 0; attempt < 21; attempt++) {
      const clientPort = 54000 + attempt
      const swaPort = 55000 + attempt

      const forwardedFor =
        `198.51.100.7, ${clientIp}:${clientPort}, ${swaIp}:${swaPort}`

      const response = await request(app)
        .post('/api/auth/login')
        .set('Origin', env.clientOrigins[0])
        .set('X-Forwarded-For', forwardedFor)
        .send({
          email: `azure-proxy-${attempt}@example.com`,
          password: account.password,
        })

      if (attempt < 20) {
        assert.equal(response.status, 401)
      } else {
        assert.equal(response.status, 429)

        const retryAfter = Number(response.headers['retry-after'])

        assert.ok(
          Number.isInteger(retryAfter) &&
          retryAfter > 0 &&
          retryAfter <= 900,
        )

        assert.equal(response.headers['set-cookie'], undefined)
      }
    }

    assert.equal(await RefreshSession.countDocuments(), 0)
  })

  it('blocks the twenty-first failed login across distinct emails from one IP', async () => {
    for (let attempt = 0; attempt < 20; attempt++) {
      const response = await login('synthetic-' + attempt + '@example.com', account.password)
      assert.equal(response.status, 401)
    }
    const blocked = await login('synthetic-next@example.com', account.password)
    assert.equal(blocked.status, 429)
    const retryAfter = Number(blocked.headers['retry-after'])
    assert.ok(Number.isInteger(retryAfter) && retryAfter > 0 && retryAfter <= 900)
    assert.equal(blocked.headers['set-cookie'], undefined)
    assert.equal(await RefreshSession.countDocuments(), 0)
  })
})
