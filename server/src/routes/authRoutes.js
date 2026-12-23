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
const { registerLimit } = require('../middleware/rateLimit')

const router = Router()

// Register a new Reader account. Limited per IP to slow automated sign-ups (T2.15).
router.post('/register', registerLimit, validateRegister, register)

// Verify credentials and issue authentication cookies.
router.post('/login', validateLogin, login)

// Rotate authentication tokens.
router.post('/refresh', refresh)

// Revoke the refresh session and clear authentication cookies.
router.post('/logout', logout)

// Retrieve the authenticated user.
router.get('/me', authenticate, me)

module.exports = router
