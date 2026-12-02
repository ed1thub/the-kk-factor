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
const proxyDiagnostic = require('../middleware/proxyDiagnostic')

const router = Router()

// Register a new Reader account.
router.post('/register', validateOrigin, validateRegister, register)

// Verify credentials and issue authentication cookies.
router.post(
  '/login',
  validateOrigin,
  validateLogin,
  proxyDiagnostic,
  login,
)

// Rotate authentication tokens.
router.post('/refresh', validateOrigin, refresh)

// Revoke the refresh session and clear authentication cookies.
router.post('/logout', validateOrigin, logout)

// Retrieve the authenticated user.
router.get('/me', authenticate, me)

module.exports = router
