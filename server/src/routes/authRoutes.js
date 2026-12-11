const { Router } = require('express')

const {
  register,
  login,
  refresh,
  logout,
  me,
} = require('../controllers/authController')

const {
  validateRegister,
  validateLogin,
} = require('../middleware/validateAuth')

const authenticate = require('../middleware/authenticate')
const validateOrigin = require('../middleware/validateOrigin')
const { registerLimit } = require('../middleware/rateLimit')

const router = Router()

// Register a new Reader account. Limited per IP to slow automated sign-ups (T2.15).
router.post('/register', registerLimit, validateOrigin, validateRegister, register)

// Verify credentials and issue authentication cookies.
router.post('/login', validateOrigin, validateLogin, login)

// Rotate authentication tokens.
router.post('/refresh', validateOrigin, refresh)

// Revoke the refresh session and clear authentication cookies.
router.post('/logout', validateOrigin, logout)

// Retrieve the authenticated user.
router.get('/me', authenticate, me)

module.exports = router
