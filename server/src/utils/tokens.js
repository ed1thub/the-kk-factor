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

// The access token carries the refresh session ID (sid) so the API can reject it
// as soon as that session is revoked at logout, instead of accepting it until it
// expires (issue #67).
function generateAccessToken(userId, sessionId) {
  validateJwtSecrets()

  if (!/^[a-fA-F0-9]{24}$/.test(String(sessionId))) {
    throw new Error('Invalid session ID')
  }

  return jwt.sign(
    {
      type: 'access',
      sid: String(sessionId),
    },
    env.jwtAccessSecret,
    {
      algorithm: 'HS256',
      subject: String(userId),
      expiresIn: env.accessTokenLifetime,
      jwtid: crypto.randomUUID(),
    },
  )
}

function generateRefreshToken(userId, sessionId) {
  validateJwtSecrets()

  if (!/^[a-fA-F0-9]{24}$/.test(String(sessionId))) {
    throw new Error('Invalid refresh session ID')
  }

  return jwt.sign(
    {
      type: 'refresh',
      sid: String(sessionId),
    },
    env.jwtRefreshSecret,
    {
      algorithm: 'HS256',
      subject: String(userId),
      expiresIn: env.refreshTokenLifetime,
      jwtid: crypto.randomUUID(),
    },
  )
}

function verifyAccessToken(token) {
  validateJwtSecrets()

  const payload = jwt.verify(token, env.jwtAccessSecret, {
    algorithms: ['HS256'],
  })

  if (
    payload.type !== 'access' ||
    typeof payload.sub !== 'string' ||
    !/^[a-fA-F0-9]{24}$/.test(payload.sub) ||
    typeof payload.sid !== 'string' ||
    !/^[a-fA-F0-9]{24}$/.test(payload.sid) ||
    !Number.isInteger(payload.exp)
  ) {
    throw new Error('Invalid access token')
  }

  return payload
}

function verifyRefreshToken(token) {
  validateJwtSecrets()

  const payload = jwt.verify(token, env.jwtRefreshSecret, {
    algorithms: ['HS256'],
  })

  if (
    payload.type !== 'refresh' ||
    typeof payload.sub !== 'string' ||
    !/^[a-fA-F0-9]{24}$/.test(payload.sub) ||
    typeof payload.sid !== 'string' ||
    !/^[a-fA-F0-9]{24}$/.test(payload.sid) ||
    !Number.isInteger(payload.exp)
  ) {
    throw new Error('Invalid refresh token')
  }

  return payload
}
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
