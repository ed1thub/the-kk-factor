const jwt = require('jsonwebtoken')
const crypto = require('node:crypto')
const env = require('../config/env')

function validateJwtSecrets() {
  if (
    env.jwtAccessSecret.length < 64 ||
    env.jwtRefreshSecret.length < 64
  ) {
    throw new Error(
      'JWT signing secrets must contain at least 64 characters',
    )
  }

  if (env.jwtAccessSecret === env.jwtRefreshSecret) {
    throw new Error(
      'Access and refresh token secrets must be different',
    )
  }
}

const OBJECT_ID = /^[a-fA-F0-9]{24}$/

const TOKEN_TYPES = {
  access: { secret: () => env.jwtAccessSecret, lifetime: () => env.accessTokenLifetime, badSession: 'Invalid session ID' },
  refresh: { secret: () => env.jwtRefreshSecret, lifetime: () => env.refreshTokenLifetime, badSession: 'Invalid refresh session ID' },
}

// Both tokens carry the refresh session ID (sid). The access token needs it so the API can
// reject it as soon as that session is revoked at logout, instead of accepting it until it
// expires (issue #67).
function signToken(type, userId, sessionId) {
  validateJwtSecrets()
  const config = TOKEN_TYPES[type]

  if (!OBJECT_ID.test(String(sessionId))) {
    throw new Error(config.badSession)
  }

  return jwt.sign({ type, sid: String(sessionId) }, config.secret(), {
    algorithm: 'HS256',
    subject: String(userId),
    expiresIn: config.lifetime(),
    jwtid: crypto.randomUUID(),
  })
}

function verifyToken(type, token) {
  validateJwtSecrets()

  const payload = jwt.verify(token, TOKEN_TYPES[type].secret(), {
    algorithms: ['HS256'],
  })

  if (
    payload.type !== type ||
    typeof payload.sub !== 'string' ||
    !OBJECT_ID.test(payload.sub) ||
    typeof payload.sid !== 'string' ||
    !OBJECT_ID.test(payload.sid) ||
    !Number.isInteger(payload.exp)
  ) {
    throw new Error(`Invalid ${type} token`)
  }

  return payload
}

const generateAccessToken = (userId, sessionId) => signToken('access', userId, sessionId)
const generateRefreshToken = (userId, sessionId) => signToken('refresh', userId, sessionId)
const verifyAccessToken = (token) => verifyToken('access', token)
const verifyRefreshToken = (token) => verifyToken('refresh', token)

function hashToken(token) {
  return crypto
    .createHash('sha256')
    .update(token)
    .digest('hex')
}

module.exports = {
  validateJwtSecrets,
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  hashToken,
}
