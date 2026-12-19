const { Router } = require('express')

const authenticate = require('../middleware/authenticate')
const authorize = require('../middleware/authorize')
const validateOrigin = require('../middleware/validateOrigin')

const uploadMedia = require('../middleware/uploadMedia')
const { validateMedia } = require('../middleware/validateMedia')

const {
  validateMediaQuery,
  validateMediaId,
} = require('../middleware/validateMediaQuery')

const {
  createMedia,
  listMedia,
  getMedia,
  deleteMedia,
} = require('../controllers/mediaController')

const router = Router()

// All media management endpoints require an active
// authenticated Admin or Editor session.
router.use(
  authenticate,
  authorize('admin', 'editor'),
)

// GET /api/media
router.get(
  '/',
  validateMediaQuery,
  listMedia,
)

// GET /api/media/:id
router.get(
  '/:id',
  validateMediaId,
  getMedia,
)

// POST /api/media
router.post(
  '/',
  validateOrigin,
  uploadMedia,
  validateMedia,
  createMedia,
)

// DELETE /api/media/:id
router.delete(
  '/:id',
  validateOrigin,
  validateMediaId,
  deleteMedia,
)

module.exports = router
