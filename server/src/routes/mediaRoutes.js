const { Router } = require('express')

const authenticate = require('../middleware/authenticate')
const authorize = require('../middleware/authorize')
const validateOrigin = require('../middleware/validateOrigin')

const uploadMedia = require('../middleware/uploadMedia')
const { validateMedia } = require('../middleware/validateMedia')

const {
  createMedia,
} = require('../controllers/mediaController')

const router = Router()

// Media management is restricted to Admins and Editors.
router.use(
  authenticate,
  authorize('admin', 'editor'),
)

// POST /api/media (T2.12).
router.post(
  '/',
  validateOrigin,
  uploadMedia,
  validateMedia,
  createMedia,
)

module.exports = router
