
const { Router } = require('express')
const { register, login } = require('../controllers/authController')
const {
  validateRegister,
  validateLogin,
} = require('../middleware/validateAuth')

const router = Router()

// Register a new Reader account.
router.post('/register', validateRegister, register)

// Verify user credentials.
// JWT authentication cookies will be added in T1.09.
router.post('/login', validateLogin, login)

module.exports = router
