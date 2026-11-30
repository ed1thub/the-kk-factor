const env = require('../src/config/env')

const originalProduction = env.isProduction

function loadCookieUtils(isProduction) {
  jest.resetModules()

  const testEnv = require('../src/config/env')
  testEnv.isProduction = isProduction

  return require('../src/utils/authCookies')
}

afterEach(() => {
  jest.resetModules()
  env.isProduction = originalProduction
})

describe('Authentication cookie security', () => {
  it('sets secure cookies in production', () => {
    const { setAuthCookies } = loadCookieUtils(true)

    const res = {
      cookie: jest.fn(),
    }

    setAuthCookies(res, 'test-access', 'test-refresh')

    expect(res.cookie).toHaveBeenCalledTimes(2)

    expect(res.cookie).toHaveBeenCalledWith(
      'accessToken',
      'test-access',
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/api',
        maxAge: 900000,
      }),
    )

    expect(res.cookie).toHaveBeenCalledWith(
      'refreshToken',
      'test-refresh',
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/api/auth',
        maxAge: 604800000,
      }),
    )
  })

  it('supports local HTTP development', () => {
    const { setAuthCookies } = loadCookieUtils(false)

    const res = {
      cookie: jest.fn(),
    }

    setAuthCookies(res, 'test-access', 'test-refresh')

    expect(res.cookie).toHaveBeenCalledTimes(2)

    for (const call of res.cookie.mock.calls) {
      expect(call[2].secure).toBe(false)
      expect(call[2].httpOnly).toBe(true)
      expect(call[2].sameSite).toBe('lax')
    }
  })

  it('clears production cookies with matching security options', () => {
    const { clearAuthCookies } = loadCookieUtils(true)

    const res = {
      clearCookie: jest.fn(),
    }

    clearAuthCookies(res)

    expect(res.clearCookie).toHaveBeenCalledTimes(2)

    expect(res.clearCookie).toHaveBeenCalledWith(
      'accessToken',
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/api',
      }),
    )

    expect(res.clearCookie).toHaveBeenCalledWith(
      'refreshToken',
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/api/auth',
      }),
    )
  })
})
