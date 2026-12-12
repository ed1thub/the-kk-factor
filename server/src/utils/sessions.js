const mongoose = require('mongoose')
const RefreshSession = require('../models/RefreshSession')

const {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashToken,
} = require('./tokens')

// Grace period for two requests refreshing with the same token at once.
const REUSE_GRACE_MS = 30 * 1000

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

  const session = await RefreshSession.findOneAndUpdate(
    {
      _id: oldPayload.sid,
      userId,
      tokenHash: hashToken(oldToken),
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    },
    {
      // expiresAt is not moved: a session ends 7 days after login, however often it is
      // refreshed, so a stolen refresh token cannot keep it alive forever (T2.15).
      $set: {
        tokenHash: hashToken(refreshToken),
      },
    },
    {
      returnDocument: 'after',
    },
  )

  if (!session) {
    // An older token of a live session means it was copied and used by someone else:
    // end the whole session (refresh token reuse detection, T2.15).
    // shortcut: two tabs refreshing in the same few seconds send the same token, so a
    // session rotated in the last REUSE_GRACE_MS is left alone; the late tab just gets 401.
    await RefreshSession.updateOne(
      {
        _id: oldPayload.sid,
        userId,
        revokedAt: null,
        tokenHash: { $ne: hashToken(oldToken) },
        updatedAt: { $lt: new Date(Date.now() - REUSE_GRACE_MS) },
      },
      { $set: { revokedAt: new Date() } },
    )

    return null
  }

  return { accessToken, refreshToken }
}

async function revokeSession(refreshToken) {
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
