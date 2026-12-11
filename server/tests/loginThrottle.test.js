const request = require('supertest')
const crypto = require('node:crypto')
const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const LoginAttempt = require('../src/models/LoginAttempt')
const RefreshSession = require('../src/models/RefreshSession')

const {
  MAX_EMAIL_FAILURES,
  MAX_IP_FAILURES,
  COOLDOWN_SECONDS,
  getRetryAfter,
  reserveLoginAttempt,
  clearSuccessfulLogin,
} = require('../src/utils/loginThrottle')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const allowedOrigin = 'http://localhost:5173'
env.clientOrigins = [allowedOrigin]

const email = 'reader@example.com'
const ip = '127.0.0.1'
const password = 'TestPassword123'

function expectedKey(type, value) {
  return crypto
    .createHmac('sha256', env.jwtAccessSecret)
    .update(`${type}:${value}`)
    .digest('hex')
}

beforeEach(() => {
  jest.spyOn(LoginAttempt, 'find').mockReturnValue({
    lean: jest.fn().mockResolvedValue([]),
  })

  // Counter before this attempt: none yet, so not blocked.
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

describe('Login throttling utilities', () => {
  it('uses five email failures, twenty IP failures and a 15-minute cooldown', () => {
    expect(MAX_EMAIL_FAILURES).toBe(5)
    expect(MAX_IP_FAILURES).toBe(20)
    expect(COOLDOWN_SECONDS).toBe(900)
  })

  it('allows login when no active block exists', async () => {
    const retryAfter = await getRetryAfter(email, ip)

    expect(retryAfter).toBe(0)
  })

  it('checks both email and IP counters', async () => {
    await getRetryAfter(email, ip)

    const filter = LoginAttempt.find.mock.calls[0][0]

    expect(filter.key.$in).toEqual(
      expect.arrayContaining([
        expectedKey('email', email),
        expectedKey('ip', ip),
      ]),
    )

    expect(filter.blockedUntil.$gt).toBeInstanceOf(Date)
  })

  it('normalises email addresses consistently', async () => {
    await getRetryAfter(' READER@EXAMPLE.COM ', ip)

    const filter = LoginAttempt.find.mock.calls[0][0]

    expect(filter.key.$in).toContain(
      expectedKey('email', email),
    )
  })

  it('returns the remaining cooldown in seconds', async () => {
    LoginAttempt.find.mockReturnValue({
      lean: jest.fn().mockResolvedValue([
        {
          blockedUntil: new Date(Date.now() + 120000),
        },
      ]),
    })

    const retryAfter = await getRetryAfter(email, ip)

    expect(retryAfter).toBeGreaterThan(0)
    expect(retryAfter).toBeLessThanOrEqual(120)
  })

  it('uses the longest active cooldown', async () => {
    LoginAttempt.find.mockReturnValue({
      lean: jest.fn().mockResolvedValue([
        {
          blockedUntil: new Date(Date.now() + 60000),
        },
        {
          blockedUntil: new Date(Date.now() + 300000),
        },
      ]),
    })

    const retryAfter = await getRetryAfter(email, ip)

    expect(retryAfter).toBeGreaterThan(60)
    expect(retryAfter).toBeLessThanOrEqual(300)
  })

  it('records failures for both email and IP', async () => {
    await reserveLoginAttempt(email, ip)

    expect(LoginAttempt.findOneAndUpdate)
      .toHaveBeenCalledTimes(2)

    const keys = LoginAttempt.findOneAndUpdate.mock.calls.map(
      call => call[0].key,
    )

    expect(keys).toEqual(
      expect.arrayContaining([
        expectedKey('email', email),
        expectedKey('ip', ip),
      ]),
    )
  })
  it('applies the five-failure threshold to the email counter', async () => {
    await reserveLoginAttempt(email, ip)

    const emailCall = LoginAttempt.findOneAndUpdate.mock.calls.find(
      call => call[0].key === expectedKey('email', email),
    )

    expect(emailCall).toBeDefined()

    const pipeline = emailCall[1]

    expect(
      pipeline[1].$set.blockedUntil.$cond[2].$cond[0],
    ).toEqual({
      $gte: ['$failures', 5],
    })

    expect(
      pipeline[1].$set.expiresAt.$cond[2].$cond[0],
    ).toEqual({
      $gte: ['$failures', 5],
    })
  })

  it('applies the twenty-failure threshold to the IP counter', async () => {
    await reserveLoginAttempt(email, ip)

    const ipCall = LoginAttempt.findOneAndUpdate.mock.calls.find(
      call => call[0].key === expectedKey('ip', ip),
    )

    expect(ipCall).toBeDefined()

    const pipeline = ipCall[1]

    expect(
      pipeline[1].$set.blockedUntil.$cond[2].$cond[0],
    ).toEqual({
      $gte: ['$failures', 20],
    })

    expect(
      pipeline[1].$set.expiresAt.$cond[2].$cond[0],
    ).toEqual({
      $gte: ['$failures', 20],
    })
  })

  it('stores hashed counter keys instead of raw identifiers', async () => {
    await reserveLoginAttempt(email, ip)

    const keys = LoginAttempt.findOneAndUpdate.mock.calls.map(
      call => call[0].key,
    )

    for (const key of keys) {
      expect(key).toMatch(/^[a-f0-9]{64}$/)
      expect(key).not.toBe(email)
      expect(key).not.toBe(ip)
    }
  })

  it('uses atomic update pipelines with upsert', async () => {
    await reserveLoginAttempt(email, ip)

    for (const call of LoginAttempt.findOneAndUpdate.mock.calls) {
      expect(Array.isArray(call[1])).toBe(true)

      expect(call[2]).toEqual(
        expect.objectContaining({
          upsert: true,
          updatePipeline: true,
        }),
      )

      expect(call[1][0].$set.createdAt).toBeDefined()
    }
  })

  it('retries a duplicate-key race during counter creation', async () => {
    LoginAttempt.findOneAndUpdate.mockReturnValueOnce({
      lean: jest.fn().mockRejectedValue(
        Object.assign(new Error('Duplicate key'), {
          code: 11000,
        }),
      ),
    })

    await reserveLoginAttempt(email, ip)

    expect(LoginAttempt.findOneAndUpdate)
      .toHaveBeenCalledTimes(3)
  })

  it('clears the email counter and gives back the IP attempt after login', async () => {
    await clearSuccessfulLogin(email, ip, { emailFailures: 3 })

    // Cleared only if no other failure was counted after this attempt.
    expect(LoginAttempt.deleteOne)
      .toHaveBeenCalledWith({ key: expectedKey('email', email), failures: { $lte: 3 } })

    expect(LoginAttempt.updateOne).toHaveBeenCalledTimes(1)
    expect(LoginAttempt.updateOne.mock.calls[0][0])
      .toEqual({ key: expectedKey('ip', ip) })
  })

  it('refuses an attempt when a counter was already blocked, and gives back the other', async () => {
    LoginAttempt.findOneAndUpdate.mockImplementation(({ key }) => ({
      lean: jest.fn().mockResolvedValue(
        key === expectedKey('email', email)
          ? { failures: 5, blockedUntil: new Date(Date.now() + 60000) }
          : { failures: 3, blockedUntil: null },
      ),
    }))

    await expect(reserveLoginAttempt(email, ip)).resolves.toBeNull()

    // Only the IP counter, which this attempt increased, is given back.
    expect(LoginAttempt.updateOne).toHaveBeenCalledTimes(1)
    expect(LoginAttempt.updateOne.mock.calls[0][0])
      .toEqual({ key: expectedKey('ip', ip) })
  })

  it('allows an attempt when neither counter was blocked, and returns its count', async () => {
    LoginAttempt.findOneAndUpdate.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ failures: 2, blockedUntil: null }),
    })

    await expect(reserveLoginAttempt(email, ip)).resolves.toEqual({ emailFailures: 3 })
    expect(LoginAttempt.updateOne).not.toHaveBeenCalled()
  })
})

describe('Login throttling API protection', () => {
  it('returns HTTP 429 during an active cooldown', async () => {
    LoginAttempt.find.mockReturnValue({
      lean: jest.fn().mockResolvedValue([
        {
          blockedUntil: new Date(Date.now() + 900000),
        },
      ]),
    })

    const findUserMock = jest.spyOn(User, 'findOne')

    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', allowedOrigin)
      .send({ email, password })

    expect(res.status).toBe(429)

    expect(res.body.error).toBe(
      'Too many login attempts. Please try again later.',
    )

    expect(Number(res.headers['retry-after']))
      .toBeGreaterThan(0)

    expect(Number(res.headers['retry-after']))
      .toBeLessThanOrEqual(900)

    expect(findUserMock).not.toHaveBeenCalled()
    expect(LoginAttempt.findOneAndUpdate).not.toHaveBeenCalled()
    expect(RefreshSession.create).not.toHaveBeenCalled()
    expect(res.headers['set-cookie']).toBeUndefined()
  })

  it('records a failed login for a nonexistent account', async () => {
    jest.spyOn(User, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(null),
    })

    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', allowedOrigin)
      .send({ email, password })

    expect(res.status).toBe(401)

    expect(res.body.error).toBe(
      'Invalid email or password',
    )

    expect(LoginAttempt.findOneAndUpdate)
      .toHaveBeenCalledTimes(2)

    expect(RefreshSession.create).not.toHaveBeenCalled()
  })

  it('allows valid login when no active cooldown exists', async () => {
    const storedUser = new User({
      _id: '507f1f77bcf86cd799439011',
      name: 'Test Reader',
      email,
      role: 'reader',
      passwordHash: await User.hashPassword(password),
    })

    jest.spyOn(User, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(storedUser),
    })

    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', allowedOrigin)
      .send({ email, password })

    expect(res.status).toBe(200)
    expect(res.body.message).toBe('Login successful')

    expect(LoginAttempt.deleteOne)
      .toHaveBeenCalledTimes(1)

    expect(RefreshSession.create)
      .toHaveBeenCalledTimes(1)

    // The attempt was counted first, then the IP attempt given back.
    expect(LoginAttempt.findOneAndUpdate).toHaveBeenCalledTimes(2)
    expect(LoginAttempt.updateOne).toHaveBeenCalledTimes(1)
  })

  it('returns HTTP 429 without a password check when the attempt cannot be counted', async () => {
    LoginAttempt.find
      .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue([]) })
      .mockReturnValueOnce({
        lean: jest.fn().mockResolvedValue([{ blockedUntil: new Date(Date.now() + 60000) }]),
      })
    LoginAttempt.findOneAndUpdate.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ failures: 5, blockedUntil: new Date(Date.now() + 60000) }),
    })
    const findUserMock = jest.spyOn(User, 'findOne')

    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', allowedOrigin)
      .send({ email, password })

    expect(res.status).toBe(429)
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0)
    expect(findUserMock).not.toHaveBeenCalled()
  })
})

describe('Azure proxy login throttling regression (T1.09)', () => {
  let originalTrustProxy

  const clientIp = '203.0.113.105'
  const swaIp = '13.75.34.197'
  const spoofedIp = '198.51.100.7'

  beforeEach(() => {
    originalTrustProxy = app.get('trust proxy')
    app.set('trust proxy', 2)

    jest.spyOn(User, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(null),
    })
  })

  afterEach(() => {
    app.set('trust proxy', originalTrustProxy)
  })

  function failedLogin(forwardedFor, loginEmail) {
    return request(app)
      .post('/api/auth/login')
      .set('Origin', allowedOrigin)
      .set('X-Forwarded-For', forwardedFor)
      .send({
        email: loginEmail,
        password,
      })
  }

  it('uses the same hashed IP key when source ports change', async () => {
    const first = await failedLogin(
      `${clientIp}:63535, ${swaIp}:9558`,
      'proxy-test-1@example.com',
    )

    const second = await failedLogin(
      `${clientIp}:57458, ${swaIp}:56478`,
      'proxy-test-2@example.com',
    )

    expect(first.status).toBe(401)
    expect(second.status).toBe(401)

    const keys = LoginAttempt.findOneAndUpdate.mock.calls.map(
      call => call[0].key,
    )

    const clientKey = expectedKey('ip', clientIp)

    expect(
      keys.filter(key => key === clientKey),
    ).toHaveLength(2)

    expect(keys).not.toContain(
      expectedKey('ip', swaIp),
    )

    expect(keys).not.toContain(
      expectedKey('ip', `${clientIp}:63535`),
    )

    expect(keys).not.toContain(
      expectedKey('ip', `${clientIp}:57458`),
    )
  })

  it('ignores spoofed entries when generating login counter keys', async () => {
    const res = await failedLogin(
      `${spoofedIp}, ${clientIp}:57458, ${swaIp}:7717`,
      'proxy-spoof-test@example.com',
    )

    expect(res.status).toBe(401)

    const keys = LoginAttempt.findOneAndUpdate.mock.calls.map(
      call => call[0].key,
    )

    expect(keys).toContain(
      expectedKey('ip', clientIp),
    )

    expect(keys).not.toContain(
      expectedKey('ip', spoofedIp),
    )

    expect(keys).not.toContain(
      expectedKey('ip', swaIp),
    )
  })

  it('uses a consistent IPv6 counter key despite changing ports', async () => {
    const first = await failedLogin(
      `[2001:db8::1]:54321, ${swaIp}:9558`,
      'ipv6-test-1@example.com',
    )

    const second = await failedLogin(
      `[2001:db8::1]:54322, ${swaIp}:56478`,
      'ipv6-test-2@example.com',
    )

    expect(first.status).toBe(401)
    expect(second.status).toBe(401)

    const keys = LoginAttempt.findOneAndUpdate.mock.calls.map(
      call => call[0].key,
    )

    expect(
      keys.filter(
        key => key === expectedKey('ip', '2001:db8::1'),
      ),
    ).toHaveLength(2)
  })

  it('rejects invalid selected addresses before checking credentials', async () => {
    const res = await failedLogin(
      `invalid-address, ${swaIp}:9558`,
      'invalid-ip-test@example.com',
    )

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Invalid client IP address')

    expect(User.findOne).not.toHaveBeenCalled()
    expect(LoginAttempt.find).not.toHaveBeenCalled()
    expect(LoginAttempt.findOneAndUpdate).not.toHaveBeenCalled()
  })
})
