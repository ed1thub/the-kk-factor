const env = require('../config/env')

const ACCESS_COOKIE = 'accessToken'
const REFRESH_COOKIE = 'refreshToken'

const baseCookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: 'lax',
}

const accessCookieOptions = {
  ...baseCookieOptions,
  path: '/api',
}

const refreshCookieOptions = {
  ...baseCookieOptions,
  path: '/api/auth',
}

function setAuthCookies(res, accessToken, refreshToken) {
  res.cookie(ACCESS_COOKIE, accessToken, {
    ...accessCookieOptions,
    maxAge: env.accessTokenLifetime * 1000,
  })

  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...refreshCookieOptions,
    maxAge: env.refreshTokenLifetime * 1000,
  })
}

function clearAuthCookies(res) {
  res.clearCookie(ACCESS_COOKIE, accessCookieOptions)
  res.clearCookie(REFRESH_COOKIE, refreshCookieOptions)
}

module.exports = {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  setAuthCookies,
  clearAuthCookies,
}
