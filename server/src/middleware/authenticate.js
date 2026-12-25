const User = require('../models/User')
const RefreshSession = require('../models/RefreshSession')
const {
  verifyAccessToken,
} = require('../utils/tokens')
const { ACCESS_COOKIE } = require('../utils/authCookies')

async function authenticate(req, res, next) {
  try {
    const token = req.cookies?.[ACCESS_COOKIE]

    if (!token || typeof token !== 'string') {
      return res.status(401).json({
        error: 'Authentication required',
      })
    }

    let payload

    try {
      payload = verifyAccessToken(token)
    } catch {
      return res.status(401).json({
        error: 'Invalid or expired access token',
      })
    }

    // Reject the token once its session has been revoked (logout) or has expired,
    // even if the browser still sends the cookie (issue #67, threat model ST10).
    const activeSession = await RefreshSession.exists({
      _id: payload.sid,
      userId: payload.sub,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })

    if (!activeSession) {
      return res.status(401).json({
        error: 'Session has ended',
      })
    }

    const user = await User.findById(payload.sub)

    if (!user) {
      return res.status(401).json({
        error: 'Authentication required',
      })
    }

    // Suspending ends every session. This catches a login that was under way at that moment.
    if (User.isSuspended(user)) {
      return res.status(401).json({
        error: 'Session has ended',
      })
    }

    req.user = user

    return next()
  } catch (err) {
    return next(err)
  }
}

module.exports = authenticate
