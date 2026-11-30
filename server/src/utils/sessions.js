const RefreshSession = require('../models/RefreshSession')
const {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashToken,
} = require('./tokens')

async function createSession(userId) {
  const accessToken = generateAccessToken(userId)
  const refreshToken = generateRefreshToken(userId)

  const payload = verifyRefreshToken(refreshToken)

  await RefreshSession.create({
    userId,
    tokenHash: hashToken(refreshToken),
    expiresAt: new Date(payload.exp * 1000),
  })

  return { accessToken, refreshToken }
}

async function rotateSession(oldToken, userId) {
  const accessToken = generateAccessToken(userId)
  const refreshToken = generateRefreshToken(userId)

  const payload = verifyRefreshToken(refreshToken)

  const session = await RefreshSession.findOneAndUpdate(
    {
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
  await RefreshSession.updateOne(
    {
      tokenHash: hashToken(refreshToken),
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
