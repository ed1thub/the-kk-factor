const request = require('supertest')
const crypto = require('node:crypto')
const jwt = require('jsonwebtoken')
const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')

const {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  hashToken,
} = require('../src/utils/tokens')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'

const publicUser = {
  id: userId,
  name: 'Test Reader',
  email: 'reader@example.com',
  role: 'reader',
}

// Access tokens are only accepted while their session is active (issue #67).
beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists').mockResolvedValue({ _id: sessionId })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('JWT token utilities', () => {
  it('generates an access token with a 15-minute lifetime', () => {
    const token = generateAccessToken(userId, sessionId)
    const payload = verifyAccessToken(token)

    expect(payload.sub).toBe(userId)
    expect(payload.type).toBe('access')
    expect(payload.exp - payload.iat).toBe(900)
  })

  it('generates a refresh token with a 7-day lifetime', () => {
    const token = generateRefreshToken(userId, sessionId)
    const payload = verifyRefreshToken(token)

    expect(payload.sub).toBe(userId)
    expect(payload.type).toBe('refresh')
    expect(payload.exp - payload.iat).toBe(604800)
  })

  it('includes the stable session ID in refresh tokens', () => {
    const token = generateRefreshToken(userId, sessionId)
    const payload = verifyRefreshToken(token)

    expect(payload.sid).toBe(sessionId)
    expect(payload.sub).toBe(userId)
  })

  it('preserves the session ID across replacement tokens', () => {
    const first = generateRefreshToken(userId, sessionId)
    const second = generateRefreshToken(userId, sessionId)

    expect(first).not.toBe(second)

    expect(verifyRefreshToken(first).sid).toBe(sessionId)
    expect(verifyRefreshToken(second).sid).toBe(sessionId)

    expect(verifyRefreshToken(first).jti)
      .not.toBe(verifyRefreshToken(second).jti)
  })

  it('rejects an invalid session ID during token generation', () => {
    expect(() => generateRefreshToken(userId, 'invalid-id'))
      .toThrow('Invalid refresh session ID')
  })

  it('rejects refresh tokens without a session ID', () => {
    const token = jwt.sign(
      { type: 'refresh' },
      env.jwtRefreshSecret,
      {
        algorithm: 'HS256',
        subject: userId,
        expiresIn: 604800,
      },
    )

    expect(() => verifyRefreshToken(token))
      .toThrow('Invalid refresh token')
  })

  it('generates unique tokens for the same user', () => {
    expect(generateAccessToken(userId, sessionId))
      .not.toBe(generateAccessToken(userId, sessionId))

    expect(generateRefreshToken(userId, sessionId))
      .not.toBe(generateRefreshToken(userId, sessionId))
  })

  it('rejects a refresh token used as an access token', () => {
    const token = generateRefreshToken(userId, sessionId)

    expect(() => verifyAccessToken(token)).toThrow('invalid signature')
  })

  it('rejects an access token used as a refresh token', () => {
    const token = generateAccessToken(userId, sessionId)

    expect(() => verifyRefreshToken(token)).toThrow('invalid signature')
  })

  it('hashes refresh tokens using SHA-256', () => {
    const token = generateRefreshToken(userId, sessionId)
    const hashed = hashToken(token)

    expect(hashed).toMatch(/^[a-f0-9]{64}$/)
    expect(hashed).not.toBe(token)
    expect(hashed).toBe(hashToken(token))
    expect(hashed).toBe(
      crypto.createHash('sha256').update(token).digest('hex'),
    )
  })
})

describe('GET /api/auth/me', () => {
  it('rejects requests without an access token', async () => {
    const res = await request(app)
      .get('/api/auth/me')

    expect(res.status).toBe(401)
    expect(res.body.error).toBe('Authentication required')
  })

  it('returns the authenticated user profile', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue({
      toPublicJSON: () => publicUser,
    })

    const token = generateAccessToken(userId, sessionId)

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `accessToken=${token}`)

    expect(res.status).toBe(200)
    expect(res.body.user).toEqual(publicUser)
    expect(User.findById).toHaveBeenCalledWith(userId)
  })

  it('rejects an invalid access token', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', 'accessToken=invalid-token')

    expect(res.status).toBe(401)
  })

  it('rejects an expired access token', async () => {
    const token = jwt.sign(
      { type: 'access' },
      env.jwtAccessSecret,
      {
        algorithm: 'HS256',
        subject: userId,
        expiresIn: -60,
      },
    )

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `accessToken=${token}`)

    expect(res.status).toBe(401)
  })

  it('rejects a tampered access token', async () => {
    const parts = generateAccessToken(userId, sessionId).split('.')

    parts[2] =
      (parts[2][0] === 'A' ? 'B' : 'A') +
      parts[2].slice(1)

    const token = parts.join('.')

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `accessToken=${token}`)

    expect(res.status).toBe(401)
  })

  it('rejects a refresh token in the access cookie', async () => {
    const token = generateRefreshToken(userId, sessionId)

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `accessToken=${token}`)

    expect(res.status).toBe(401)
  })

  it('rejects authentication when the user no longer exists', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(null)

    const token = generateAccessToken(userId, sessionId)

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `accessToken=${token}`)

    expect(res.status).toBe(401)
  })
})
