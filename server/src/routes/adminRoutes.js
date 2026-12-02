const { Router } = require('express')
const authenticate = require('../middleware/authenticate')
const authorize = require('../middleware/authorize')
const {
  checkAdminAccess,
} = require('../controllers/adminController')

const router = Router()

// Only authenticated Admin and Editor users can access this endpoint.
router.get(
  '/access',
  authenticate,
  authorize('admin', 'editor'),
  checkAdminAccess,
)

module.exports = router
