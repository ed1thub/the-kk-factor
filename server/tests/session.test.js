const request = require('supertest')
const crypto = require('node:crypto')
const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')

const {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  verifyRefreshToken,
} = require('../src/utils/tokens')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const allowedOrigin = 'http://localhost:5173'
env.clientOrigins = [allowedOrigin]

const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'

// Access tokens are only accepted while their session is active (issue #67).
beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists').mockResolvedValue({ _id: sessionId })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('POST /api/auth/refresh', () => {

  it('revokes the same session using a previously rotated token', async () => {
    const oldToken = generateRefreshToken(userId, sessionId)
    const newToken = generateRefreshToken(userId, sessionId)

    expect(oldToken).not.toBe(newToken)

    const updateMock = jest
      .spyOn(RefreshSession, 'updateOne')
      .mockResolvedValue({
        acknowledged: true,
        modifiedCount: 1,
      })

    const res = await request(app)
      .post('/api/auth/logout')
      .set('Origin', allowedOrigin)
      .set('Cookie', `refreshToken=${oldToken}`)

    expect(res.status).toBe(200)

    const [filter, update] = updateMock.mock.calls[0]

    expect(filter._id).toBe(
      verifyRefreshToken(newToken).sid,
    )

    expect(filter.userId).toBe(userId)
    expect(filter.tokenHash).toBeUndefined()
    expect(filter.revokedAt).toBeNull()
    expect(update.$set.revokedAt).toBeInstanceOf(Date)
  })

  it('does not revoke sessions using an invalid refresh token', async () => {
    const updateMock = jest
      .spyOn(RefreshSession, 'updateOne')

    const res = await request(app)
      .post('/api/auth/logout')
      .set('Origin', allowedOrigin)
      .set('Cookie', 'refreshToken=invalid-token')

    expect(res.status).toBe(200)
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('does not revoke sessions using an access token', async () => {
    const token = generateAccessToken(userId, sessionId)

    const updateMock = jest
      .spyOn(RefreshSession, 'updateOne')

    const res = await request(app)
      .post('/api/auth/logout')
      .set('Origin', allowedOrigin)
      .set('Cookie', `refreshToken=${token}`)

    expect(res.status).toBe(200)
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('rejects requests without a refresh token', async () => {
    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Origin', allowedOrigin)

    expect(res.status).toBe(401)
    expect(res.body.error).toBe(
      'Invalid or expired refresh token',
    )
  })

  it('rejects an invalid refresh token', async () => {
    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Origin', allowedOrigin)
      .set('Cookie', 'refreshToken=invalid-token')

    expect(res.status).toBe(401)
  })

  it('rejects an access token used for refresh', async () => {
    const token = generateAccessToken(userId, sessionId)

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Origin', allowedOrigin)
      .set('Cookie', `refreshToken=${token}`)

    expect(res.status).toBe(401)
  })

  it('rotates refresh tokens and issues new cookies', async () => {
    const oldToken = generateRefreshToken(userId, sessionId)

    jest.spyOn(User, 'findById').mockResolvedValue({
      _id: userId,
    })

    const updateMock = jest
      .spyOn(RefreshSession, 'findOneAndUpdate')
      .mockResolvedValue({
        userId,
      })

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Origin', allowedOrigin)
      .set('Cookie', `refreshToken=${oldToken}`)

    expect(res.status).toBe(200)
    expect(res.body.message).toBe(
      'Authentication tokens refreshed',
    )

    const cookies = res.headers['set-cookie']

    const accessCookie = cookies.find(
      cookie => cookie.startsWith('accessToken='),
    )

    const refreshCookie = cookies.find(
      cookie => cookie.startsWith('refreshToken='),
    )

    expect(accessCookie).toBeDefined()
    expect(refreshCookie).toBeDefined()

    expect(accessCookie).toContain('HttpOnly')
    expect(refreshCookie).toContain('HttpOnly')

    expect(accessCookie).toContain('SameSite=Lax')
    expect(refreshCookie).toContain('SameSite=Lax')

    expect(accessCookie).toContain('Path=/api;')
    expect(refreshCookie).toContain('Path=/api/auth;')

    expect(accessCookie).toContain('Max-Age=900')
    expect(refreshCookie).toContain('Max-Age=604800')

    const newToken = refreshCookie
      .split(';')[0]
      .slice('refreshToken='.length)

    expect(newToken).not.toBe(oldToken)
    expect(verifyRefreshToken(newToken).sub).toBe(userId)
    expect(verifyRefreshToken(newToken).sid).toBe(sessionId)

    expect(updateMock).toHaveBeenCalledTimes(1)

    const [filter, update] = updateMock.mock.calls[0]

    expect(filter._id).toBe(sessionId)
    expect(filter.userId).toBe(userId)
    expect(filter.tokenHash).toBe(hashToken(oldToken))
    expect(filter.revokedAt).toBeNull()

    expect(filter.expiresAt.$gt).toBeInstanceOf(Date)

    expect(update.$set.tokenHash).toBe(
      hashToken(newToken),
    )

    expect(update.$set.tokenHash).not.toBe(
      hashToken(oldToken),
    )

    // The session keeps its original end; refreshing does not extend it.
    expect(update.$set.expiresAt).toBeUndefined()
  })

  it('rejects a refresh token without an active session', async () => {
    const token = generateRefreshToken(userId, sessionId)

    jest.spyOn(User, 'findById').mockResolvedValue({
      _id: userId,
    })

    jest.spyOn(RefreshSession, 'findOneAndUpdate')
      .mockResolvedValue(null)

    const revokeMock = jest.spyOn(RefreshSession, 'updateOne').mockResolvedValue({ modifiedCount: 0 })

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Origin', allowedOrigin)
      .set('Cookie', `refreshToken=${token}`)

    expect(res.status).toBe(401)
    expect(res.headers['set-cookie']).toBeUndefined()

    // A token that no longer matches its live session is treated as stolen: the session ends,
    // unless it was rotated in the last few seconds (two tabs refreshing at once).
    const [filter, update] = revokeMock.mock.calls[0]
    expect(filter).toEqual(expect.objectContaining({
      _id: sessionId,
      userId,
      revokedAt: null,
      tokenHash: { $ne: hashToken(token) },
    }))
    expect(filter.updatedAt.$lt.getTime()).toBeLessThanOrEqual(Date.now() - 30000)
    expect(update.$set.revokedAt).toBeInstanceOf(Date)
  })

  it('rejects refresh when the user no longer exists', async () => {
    const token = generateRefreshToken(userId, sessionId)

    jest.spyOn(User, 'findById').mockResolvedValue(null)

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Origin', allowedOrigin)
      .set('Cookie', `refreshToken=${token}`)

    expect(res.status).toBe(401)
  })
})

describe('POST /api/auth/logout', () => {
  it('revokes the refresh session and clears cookies', async () => {
    const token = generateRefreshToken(userId, sessionId)

    const updateMock = jest
      .spyOn(RefreshSession, 'updateOne')
      .mockResolvedValue({
        acknowledged: true,
        modifiedCount: 1,
      })

    const res = await request(app)
      .post('/api/auth/logout')
      .set('Origin', allowedOrigin)
      .set('Cookie', `refreshToken=${token}`)

    expect(res.status).toBe(200)
    expect(res.body.message).toBe('Logout successful')

    expect(updateMock).toHaveBeenCalledTimes(1)

    const [filter, update] = updateMock.mock.calls[0]

    expect(filter._id).toBe(sessionId)
    expect(filter.userId).toBe(userId)
    expect(filter.tokenHash).toBeUndefined()
    expect(filter.revokedAt).toBeNull()
    expect(update.$set.revokedAt).toBeInstanceOf(Date)

    const cookies = res.headers['set-cookie']

    expect(cookies).toEqual(
      expect.arrayContaining([
        expect.stringContaining('accessToken=;'),
        expect.stringContaining('refreshToken=;'),
      ]),
    )

    expect(cookies).toEqual(
      expect.arrayContaining([
        expect.stringContaining(
          'Expires=Thu, 01 Jan 1970',
        ),
      ]),
    )
  })

  it('allows logout without an existing session', async () => {
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Origin', allowedOrigin)

    expect(res.status).toBe(200)
    expect(res.body.message).toBe('Logout successful')
  })
})

describe('CSRF Origin protection', () => {
  const endpoints = [
    '/api/auth/register',
    '/api/auth/login',
    '/api/auth/refresh',
    '/api/auth/logout',
  ]

  it.each(endpoints)(
    'rejects an untrusted Origin for %s',
    async endpoint => {
      const res = await request(app)
        .post(endpoint)
        .set('Origin', 'https://untrusted.example.com')

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden origin')
    },
  )

  it.each(endpoints)(
    'rejects a missing Origin for %s',
    async endpoint => {
      const res = await request(app)
        .post(endpoint)

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Forbidden origin')
    },
  )
})

// Issue #67 / ST10: an access token stops working as soon as its session is revoked.
describe('Access tokens and revoked sessions', () => {
  it('rejects an access token whose session has been revoked', async () => {
    RefreshSession.exists.mockResolvedValue(null)
    const findUser = jest.spyOn(User, 'findById')

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `accessToken=${generateAccessToken(userId, sessionId)}`)

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Session has ended' })
    expect(findUser).not.toHaveBeenCalled()
  })

  it('checks that the session belongs to the user, is not revoked and has not expired', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue({
      _id: userId,
      role: 'reader',
      toPublicJSON: () => ({ id: userId }),
    })

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `accessToken=${generateAccessToken(userId, sessionId)}`)

    expect(res.status).toBe(200)

    const [filter] = RefreshSession.exists.mock.calls[0]

    expect(filter._id).toBe(sessionId)
    expect(filter.userId).toBe(userId)
    expect(filter.revokedAt).toBeNull()
    expect(filter.expiresAt.$gt).toBeInstanceOf(Date)
  })

  it('rejects an access token without a session ID', async () => {
    const jwt = require('jsonwebtoken')
    const token = jwt.sign({ type: 'access' }, env.jwtAccessSecret, {
      algorithm: 'HS256',
      subject: userId,
      expiresIn: 900,
    })

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `accessToken=${token}`)

    expect(res.status).toBe(401)
    expect(RefreshSession.exists).not.toHaveBeenCalled()
  })

  it('refuses to create an access token without a valid session ID', () => {
    expect(() => generateAccessToken(userId)).toThrow('Invalid session ID')
  })
})
