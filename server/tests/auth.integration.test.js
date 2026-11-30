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

const integration = process.env.RUN_AUTH_INTEGRATION === '1' ? describe : describe.skip

integration('T1.12 authentication with real MongoDB', () => {
  const dbName = 'kkfactor_auth_test_' + crypto.randomUUID().replace(/-/g, '')
  const account = {
    name: 'Synthetic Reader',
    email: 'reader@example.com',
    password: crypto.randomBytes(18).toString('hex'),
  }

  beforeAll(async () => {
    // Never read MONGODB_URI or connect to staging.
    await mongoose.connect('mongodb://127.0.0.1:27017', {
      dbName,
      serverSelectionTimeoutMS: 5000,
    })
    await Promise.all([User.init(), RefreshSession.init(), LoginAttempt.init()])
  }, 20000)

  afterAll(async () => {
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
    expect(response.status).toBe(201)
    const stored = await User.collection.findOne({ email: account.email })
    expect(stored).not.toBeNull()
    expect(stored.role).toBe('reader')
    expect(stored.password).toBeUndefined()
    expect(stored.passwordHash).not.toBe(account.password)
    expect(bcrypt.getRounds(stored.passwordHash)).toBe(12)
    expect(await bcrypt.compare(account.password, stored.passwordHash)).toBe(true)
    expect(response.body.user).toEqual({
      id: String(stored._id), name: account.name, email: account.email, role: 'reader',
    })
  })

  it('TC-03-02 logs in, issues cookie-only JWTs and authenticates the user', async () => {
    expect((await register()).status).toBe(201)
    const response = await login()
    expect(response.status).toBe(200)
    const cookies = response.headers['set-cookie']
    expect(cookies).toHaveLength(2)
    const access = cookies.find(cookie => cookie.startsWith('accessToken=')).split(';')[0]
    const refresh = cookies.find(cookie => cookie.startsWith('refreshToken=')).split(';')[0]
    const accessToken = access.slice('accessToken='.length)
    const refreshToken = refresh.slice('refreshToken='.length)
    const userId = response.body.user.id
    expect(verifyAccessToken(accessToken).sub).toBe(userId)
    expect(verifyRefreshToken(refreshToken).sub).toBe(userId)
    expect(response.body).toEqual({
      message: 'Login successful',
      user: { id: userId, name: account.name, email: account.email, role: 'reader' },
    })
    const session = await RefreshSession.collection.findOne({
      userId: new mongoose.Types.ObjectId(userId),
    })
    expect(session).not.toBeNull()
    expect(session.tokenHash).toBe(hashToken(refreshToken))
    const profile = await request(app).get('/api/auth/me').set('Cookie', access)
    expect(profile.status).toBe(200)
    expect(profile.body.user).toEqual(response.body.user)
  })

  it('TC-03-04 returns identical generic errors for wrong password and unknown email', async () => {
    expect((await register()).status).toBe(201)
    const wrong = await login(account.email, 'incorrect-' + account.password)
    const unknown = await login('unknown@example.com')
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(wrong.body).toEqual({ error: 'Invalid email or password' })
    expect(unknown.body).toEqual(wrong.body)
    expect(wrong.headers['set-cookie']).toBeUndefined()
    expect(unknown.headers['set-cookie']).toBeUndefined()
    expect(await RefreshSession.countDocuments()).toBe(0)
  })
})
