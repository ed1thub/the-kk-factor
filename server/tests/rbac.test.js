const request = require('supertest')
const crypto = require('node:crypto')
const jwt = require('jsonwebtoken')

const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const authorize = require('../src/middleware/authorize')

const {
  generateAccessToken,
  generateRefreshToken,
} = require('../src/utils/tokens')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'
const endpoint = '/api/admin/access'

// Access tokens are only accepted while their session is active (issue #67).
beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists').mockResolvedValue({ _id: sessionId })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('GET /api/admin/access - RBAC', () => {
  it.each(['admin', 'editor'])(
    'allows an authenticated %s user (TC-03-09)',
    async role => {
      jest.spyOn(User, 'findById').mockResolvedValue({
        _id: userId,
        role,
      })

      const token = generateAccessToken(userId, sessionId)

      const res = await request(app)
        .get(endpoint)
        .set('Cookie', `accessToken=${token}`)

      expect(res.status).toBe(200)
      expect(res.body).toEqual({
        message: 'Access granted',
      })

      expect(User.findById).toHaveBeenCalledWith(userId)
    },
  )

  it('rejects a Reader user (TC-03-07)', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue({
      _id: userId,
      role: 'reader',
    })

    const token = generateAccessToken(userId, sessionId)

    const res = await request(app)
      .get(endpoint)
      .set('Cookie', `accessToken=${token}`)

    expect(res.status).toBe(403)
    expect(res.body.error).toBe(
      'Insufficient role permissions',
    )
  })

  it('rejects an unauthenticated user (TC-03-08)', async () => {
    const res = await request(app)
      .get(endpoint)

    expect(res.status).toBe(401)
    expect(res.body.error).toBe('Authentication required')
  })

  it('rejects an invalid access token', async () => {
    const res = await request(app)
      .get(endpoint)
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
      .get(endpoint)
      .set('Cookie', `accessToken=${token}`)

    expect(res.status).toBe(401)
  })

  it('rejects a refresh token used for privileged access', async () => {
    const token = generateRefreshToken(userId, sessionId)

    const res = await request(app)
      .get(endpoint)
      .set('Cookie', `accessToken=${token}`)

    expect(res.status).toBe(401)
  })

  it('rejects a token with a manipulated role claim (ST13)', async () => {
    const token = generateAccessToken(userId, sessionId)
    const parts = token.split('.')

    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8'),
    )

    payload.role = 'admin'

    parts[1] = Buffer.from(
      JSON.stringify(payload),
    ).toString('base64url')

    const alteredToken = parts.join('.')

    const lookup = jest.spyOn(User, 'findById')

    const res = await request(app)
      .get(endpoint)
      .set('Cookie', `accessToken=${alteredToken}`)

    expect(res.status).toBe(401)
    expect(lookup).not.toHaveBeenCalled()
  })

  it('uses the database role instead of a signed JWT role claim', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue({
      _id: userId,
      role: 'reader',
    })

    const token = jwt.sign(
      {
        type: 'access',
        sid: sessionId,
        role: 'admin',
      },
      env.jwtAccessSecret,
      {
        algorithm: 'HS256',
        subject: userId,
        expiresIn: 900,
      },
    )

    const res = await request(app)
      .get(endpoint)
      .set('Cookie', `accessToken=${token}`)

    expect(res.status).toBe(403)
  })

  it('enforces database role changes without issuing a new token', async () => {
    jest.spyOn(User, 'findById')
      .mockResolvedValueOnce({
        _id: userId,
        role: 'admin',
      })
      .mockResolvedValueOnce({
        _id: userId,
        role: 'reader',
      })

    const token = generateAccessToken(userId, sessionId)

    const before = await request(app)
      .get(endpoint)
      .set('Cookie', `accessToken=${token}`)

    expect(before.status).toBe(200)

    const after = await request(app)
      .get(endpoint)
      .set('Cookie', `accessToken=${token}`)

    expect(after.status).toBe(403)
  })

  it('rejects access when the user no longer exists', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(null)

    const token = generateAccessToken(userId, sessionId)

    const res = await request(app)
      .get(endpoint)
      .set('Cookie', `accessToken=${token}`)

    expect(res.status).toBe(401)
  })

  it('denies an unrecognised database role', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue({
      _id: userId,
      role: 'unknown',
    })

    const token = generateAccessToken(userId, sessionId)

    const res = await request(app)
      .get(endpoint)
      .set('Cookie', `accessToken=${token}`)

    expect(res.status).toBe(403)
  })

  it('ignores role information supplied in request headers', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue({
      _id: userId,
      role: 'reader',
    })

    const token = generateAccessToken(userId, sessionId)

    const res = await request(app)
      .get(endpoint)
      .set('Cookie', `accessToken=${token}`)
      .set('X-Role', 'admin')

    expect(res.status).toBe(403)
  })
})

describe('Reusable authorization middleware', () => {
  it('rejects empty role configuration', () => {
    expect(() => authorize())
      .toThrow('Invalid authorization role configuration')
  })

  it('rejects invalid role configuration', () => {
    expect(() => authorize('superadmin'))
      .toThrow('Invalid authorization role configuration')
  })

  it('rejects requests without an authenticated user', () => {
    const req = {}
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    }
    const next = jest.fn()

    authorize('admin')(req, res, next)

    expect(res.status).toHaveBeenCalledWith(401)
    expect(next).not.toHaveBeenCalled()
  })

  it('supports admin-only access rules', () => {
    const req = {
      user: { role: 'editor' },
    }

    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    }

    const next = jest.fn()

    authorize('admin')(req, res, next)

    expect(res.status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })

  it('allows an authorised user to continue', () => {
    const req = {
      user: { role: 'admin' },
    }

    const res = {}
    const next = jest.fn()

    authorize('admin')(req, res, next)

    expect(next).toHaveBeenCalledTimes(1)
  })
})
