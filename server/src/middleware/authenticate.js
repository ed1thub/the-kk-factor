const User = require('../models/User')
const {
  validateJwtSecrets,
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

    validateJwtSecrets()

    let payload

    try {
      payload = verifyAccessToken(token)
    } catch {
      return res.status(401).json({
        error: 'Invalid or expired access token',
      })
    }

    const user = await User.findById(payload.sub)

    if (!user) {
      return res.status(401).json({
        error: 'Authentication required',
      })
    }

    req.user = user

    return next()
  } catch (err) {
    return next(err)
  }
}

module.exports = authenticate
