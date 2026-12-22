const User = require('../models/User')
const bcrypt = require('bcrypt')
const { getClientIp } = require('../utils/clientIp')


const {
  verifyRefreshToken,
} = require('../utils/tokens')

const {
  REFRESH_COOKIE,
  setAuthCookies,
  clearAuthCookies,
} = require('../utils/authCookies')

const {
  createSession,
  rotateSession,
  revokeSession,
} = require('../utils/sessions')

const {
  getRetryAfter,
  reserveLoginAttempt,
  clearSuccessfulLogin,
} = require('../utils/loginThrottle')

// Used to reduce timing differences when an email does not exist.
const dummyHash = bcrypt.hashSync(
  'dummy-password-for-timing',
  User.SALT_ROUNDS,
)

// POST /api/auth/register
async function register(req, res, next) {
  try {
    const { name, email, password } = req.body

    const existingUser = await User.findOne({ email: { $eq: email } })

    if (existingUser) {
      return res.status(409).json({
        error: 'Email already registered',
      })
    }

    const passwordHash = await User.hashPassword(password)

    const user = await User.create({
      name,
      email,
      passwordHash,
      role: 'reader',
    })

    return res.status(201).json({
      message: 'User registered successfully',
      user: user.toPublicJSON(),
    })
  } catch (err) {
    // Handles duplicate emails even when requests arrive concurrently.
    if (err.code === 11000) {
      return res.status(409).json({
        error: 'Email already registered',
      })
    }

    return next(err)
  }
}

// POST /api/auth/login
async function login(req, res, next) {
  try {
    const { email, password } = req.body
    const ip = getClientIp(req)

    // Refuse at once while the email or IP address is blocked.
    let retryAfter = await getRetryAfter(email, ip)

    // Count the attempt before checking the password, so parallel requests cannot get
    // more than five password checks (T2.15). A blocked counter refuses the attempt.
    const reservation = retryAfter === 0 ? await reserveLoginAttempt(email, ip) : null

    if (retryAfter === 0 && !reservation) {
      retryAfter = Math.max(1, await getRetryAfter(email, ip))
    }

    if (retryAfter > 0) {
      res.set('Retry-After', String(retryAfter))

      return res.status(429).json({
        error: 'Too many login attempts. Please try again later.',
      })
    }

    const user = await User.findOne({ email: { $eq: email } }).select('+passwordHash')

    const passwordMatches = user
      ? await user.comparePassword(password)
      : await bcrypt.compare(password, dummyHash)

    if (!user || !passwordMatches) {
      // The attempt was already counted as a failure above.
      return res.status(401).json({
        error: 'Invalid email or password',
      })
    }

    // A successful login clears the account counter and gives back the IP attempt.
    await clearSuccessfulLogin(email, ip, reservation)

    // Only after the right password, so nobody else learns that the account is suspended (T2.28).
    if (User.isSuspended(user)) {
      return res.status(403).json({
        error: 'This account is suspended',
        suspendedUntil: user.suspendedUntil ?? null,
      })
    }

    const { accessToken, refreshToken } = await createSession(user._id)

    setAuthCookies(res, accessToken, refreshToken)

    return res.status(200).json({
      message: 'Login successful',
      user: user.toPublicJSON(),
    })
  } catch (err) {
    return next(err)
  }
}


// POST /api/auth/refresh
async function refresh(req, res, next) {
  try {
    const oldToken = req.cookies?.[REFRESH_COOKIE]

    if (!oldToken || typeof oldToken !== 'string') {
      return res.status(401).json({
        error: 'Invalid or expired refresh token',
      })
    }

    let payload

    try {
      payload = verifyRefreshToken(oldToken)
    } catch {
      return res.status(401).json({
        error: 'Invalid or expired refresh token',
      })
    }

    const user = await User.findById(payload.sub)

    if (!user || User.isSuspended(user)) {
      return res.status(401).json({
        error: 'Invalid or expired refresh token',
      })
    }

    const tokens = await rotateSession(oldToken, user._id)

    if (!tokens) {
      return res.status(401).json({
        error: 'Invalid or expired refresh token',
      })
    }

    setAuthCookies(
      res,
      tokens.accessToken,
      tokens.refreshToken,
    )

    return res.status(200).json({
      message: 'Authentication tokens refreshed',
    })
  } catch (err) {
    return next(err)
  }
}

// POST /api/auth/logout
async function logout(req, res, next) {
  try {
    const refreshToken = req.cookies?.[REFRESH_COOKIE]

    if (refreshToken && typeof refreshToken === 'string') {
      await revokeSession(refreshToken)
    }

    clearAuthCookies(res)

    return res.status(200).json({
      message: 'Logout successful',
    })
  } catch (err) {
    return next(err)
  }
}

// GET /api/auth/me
function me(req, res) {
  return res.status(200).json({
    user: req.user.toPublicJSON(),
  })
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  me,
}
