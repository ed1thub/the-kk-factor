const mongoose = require('mongoose')
const RefreshSession = require('../models/RefreshSession')

const {
  validateJwtSecrets,
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashToken,
} = require('./tokens')

async function createSession(userId) {
  const sessionId = new mongoose.Types.ObjectId()

  const accessToken = generateAccessToken(userId, sessionId)
  const refreshToken = generateRefreshToken(userId, sessionId)

  const payload = verifyRefreshToken(refreshToken)

  await RefreshSession.create({
    _id: sessionId,
    userId,
    tokenHash: hashToken(refreshToken),
    expiresAt: new Date(payload.exp * 1000),
  })

  return { accessToken, refreshToken }
}

async function rotateSession(oldToken, userId) {
  const oldPayload = verifyRefreshToken(oldToken)

  if (oldPayload.sub !== String(userId)) {
    return null
  }

  const accessToken = generateAccessToken(userId, oldPayload.sid)

  const refreshToken = generateRefreshToken(
    userId,
    oldPayload.sid,
  )

  const payload = verifyRefreshToken(refreshToken)

  const session = await RefreshSession.findOneAndUpdate(
    {
      _id: oldPayload.sid,
      userId,
      tokenHash: hashToken(oldToken),
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    },
    {
      $set: {
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(payload.exp * 1000),
      },
    },
    {
      returnDocument: 'after',
    },
  )

  if (!session) {
    return null
  }

  return { accessToken, refreshToken }
}

async function revokeSession(refreshToken) {
  validateJwtSecrets()

  let payload

  try {
    payload = verifyRefreshToken(refreshToken)
  } catch {
    // Invalid or expired tokens cannot revoke a session.
    return
  }

  // Revoke the stable session rather than the rotating token hash.
  await RefreshSession.updateOne(
    {
      _id: payload.sid,
      userId: payload.sub,
      revokedAt: null,
    },
    {
      $set: {
        revokedAt: new Date(),
      },
    },
  )
}

module.exports = {
  createSession,
  rotateSession,
  revokeSession,
}
