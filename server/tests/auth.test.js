const request = require('supertest')
const bcrypt = require('bcrypt')
const crypto = require('node:crypto')
const app = require('../src/app')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const LoginAttempt = require('../src/models/LoginAttempt')
const { resetRateLimits } = require('../src/middleware/rateLimit')
const env = require('../src/config/env')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const allowedOrigin = 'http://localhost:5173'
env.clientOrigins = [allowedOrigin]

const testUser = {
  name: 'Test Reader',
  email: 'reader@example.com',
  password: 'TestPassword123',
}

const publicUser = {
  id: '507f1f77bcf86cd799439011',
  name: testUser.name,
  email: testUser.email,
  role: 'reader',
}

beforeEach(() => {
  // This file registers more accounts than the per-IP registration limit allows (T2.15).
  resetRateLimits()

  jest.spyOn(LoginAttempt, 'find').mockReturnValue({
    lean: jest.fn().mockResolvedValue([]),
  })

  jest.spyOn(LoginAttempt, 'findOneAndUpdate').mockReturnValue({
    lean: jest.fn().mockResolvedValue(null),
  })

  jest.spyOn(LoginAttempt, 'updateOne').mockResolvedValue({
    acknowledged: true,
    modifiedCount: 1,
  })

  jest.spyOn(LoginAttempt, 'deleteOne').mockResolvedValue({
    acknowledged: true,
    deletedCount: 1,
  })

  jest.spyOn(RefreshSession, 'create').mockResolvedValue({})
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('POST /api/auth/register', () => {
  it('registers a new Reader with a hashed password', async () => {
    jest.spyOn(User, 'findOne').mockResolvedValue(null)

    const createMock = jest
      .spyOn(User, 'create')
      .mockResolvedValue({
        toPublicJSON: () => publicUser,
      })

    const res = await request(app)
      .post('/api/auth/register').set('Origin', allowedOrigin)
      .send(testUser)

    expect(res.status).toBe(201)
    expect(res.body.message).toBe('User registered successfully')
    expect(res.body.user).toEqual(publicUser)
    expect(res.body.user.password).toBeUndefined()
    expect(res.body.user.passwordHash).toBeUndefined()

    expect(createMock).toHaveBeenCalledTimes(1)

    const savedUser = createMock.mock.calls[0][0]

    expect(savedUser.role).toBe('reader')
    expect(savedUser.password).toBeUndefined()
    expect(savedUser.passwordHash).not.toBe(testUser.password)
    expect(bcrypt.getRounds(savedUser.passwordHash)).toBe(12)

    expect(
      await bcrypt.compare(
        testUser.password,
        savedUser.passwordHash,
      ),
    ).toBe(true)
  })

  it('rejects duplicate email registration', async () => {
    jest.spyOn(User, 'findOne').mockResolvedValue(publicUser)

    const res = await request(app)
      .post('/api/auth/register').set('Origin', allowedOrigin)
      .send(testUser)

    expect(res.status).toBe(409)
    expect(res.body.error).toBe('Email already registered')
  })

  it('handles concurrent duplicate email registration', async () => {
    jest.spyOn(User, 'findOne').mockResolvedValue(null)

    jest.spyOn(User, 'create').mockRejectedValue(
      Object.assign(new Error('Duplicate email'), {
        code: 11000,
      }),
    )

    const res = await request(app)
      .post('/api/auth/register').set('Origin', allowedOrigin)
      .send(testUser)

    expect(res.status).toBe(409)
    expect(res.body.error).toBe('Email already registered')
  })

  it.each([
    ['a domain with two dots in a row', 'user@example..com'],
    ['a domain that starts with a dot', 'user@.example.com'],
    ['a domain that ends with a dot', 'user@example.com.'],
  ])('rejects an email address with %s', async (_label, email) => {
    const res = await request(app)
      .post('/api/auth/register').set('Origin', allowedOrigin)
      .send({ ...testUser, email })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Invalid email address')
  })

  it('checks a long crafted email address quickly (no regular expression backtracking)', async () => {
    const email = `a@${'.'.repeat(240)}`
    const started = Date.now()
    const res = await request(app)
      .post('/api/auth/register').set('Origin', allowedOrigin)
      .send({ ...testUser, email })

    expect(res.status).toBe(400)
    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('rejects an invalid email address', async () => {
    const res = await request(app)
      .post('/api/auth/register').set('Origin', allowedOrigin)
      .send({
        ...testUser,
        email: 'invalid-email',
      })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Invalid email address')
  })

  it('rejects passwords shorter than 8 characters', async () => {
    const res = await request(app)
      .post('/api/auth/register').set('Origin', allowedOrigin)
      .send({
        ...testUser,
        password: 'abc123',
      })

    expect(res.status).toBe(400)
  })

  it('rejects passwords exceeding 72 bytes', async () => {
    const res = await request(app)
      .post('/api/auth/register').set('Origin', allowedOrigin)
      .send({
        ...testUser,
        password: 'a'.repeat(73),
      })

    expect(res.status).toBe(400)
  })

  it('rejects multibyte passwords exceeding 72 bytes', async () => {
    const res = await request(app)
      .post('/api/auth/register').set('Origin', allowedOrigin)
      .send({
        ...testUser,
        password: 'é'.repeat(37),
      })

    expect(res.status).toBe(400)
  })

  it('rejects attempts to register as Admin', async () => {
    const res = await request(app)
      .post('/api/auth/register').set('Origin', allowedOrigin)
      .send({
        ...testUser,
        role: 'admin',
      })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Invalid registration data')
  })

  it('rejects missing required fields', async () => {
    const res = await request(app)
      .post('/api/auth/register').set('Origin', allowedOrigin)
      .send({
        email: testUser.email,
      })

    expect(res.status).toBe(400)
  })

  it('rejects non-string email input', async () => {
    const res = await request(app)
      .post('/api/auth/register').set('Origin', allowedOrigin)
      .send({
        ...testUser,
        email: { $ne: null },
      })

    expect(res.status).toBe(400)
  })
})

describe('POST /api/auth/login', () => {
  let storedUser

  beforeAll(async () => {
    const passwordHash = await User.hashPassword(testUser.password)

    storedUser = new User({
      _id: publicUser.id,
      name: testUser.name,
      email: testUser.email,
      passwordHash,
      role: 'reader',
    })
  })

  it('logs in with valid credentials', async () => {
    jest.spyOn(User, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(storedUser),
    })

    const res = await request(app)
      .post('/api/auth/login').set('Origin', allowedOrigin)
      .send({
        email: testUser.email,
        password: testUser.password,
      })

    expect(res.status).toBe(200)
    expect(res.body.message).toBe('Login successful')
    expect(res.body.user).toEqual(publicUser)
    expect(res.body.user.password).toBeUndefined()
    expect(res.body.user.passwordHash).toBeUndefined()
  })

  it('rejects an incorrect password', async () => {
    jest.spyOn(User, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(storedUser),
    })

    const res = await request(app)
      .post('/api/auth/login').set('Origin', allowedOrigin)
      .send({
        email: testUser.email,
        password: 'WrongPassword123',
      })

    expect(res.status).toBe(401)
    expect(res.body.error).toBe('Invalid email or password')
  })

  it('returns the same error for a nonexistent account', async () => {
    jest.spyOn(User, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(null),
    })

    const res = await request(app)
      .post('/api/auth/login').set('Origin', allowedOrigin)
      .send({
        email: 'nonexistent@example.com',
        password: testUser.password,
      })

    expect(res.status).toBe(401)
    expect(res.body.error).toBe('Invalid email or password')
  })

  it('rejects missing login credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login').set('Origin', allowedOrigin)
      .send({
        email: testUser.email,
      })

    expect(res.status).toBe(400)
  })
})
