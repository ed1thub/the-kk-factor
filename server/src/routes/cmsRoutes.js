const { Router } = require('express')

const authenticate = require('../middleware/authenticate')
const authorize = require('../middleware/authorize')
const validateOrigin = require('../middleware/validateOrigin')

const {
  validateArticleId,
} = require('../middleware/validateNews')

const {
  validateArticleListQuery,
} = require('../middleware/validateCmsQuery')

const {
  validateCreateArticle,
  validateUpdateArticle,
} = require('../middleware/validateArticle')

const {
  listCmsArticles,
  getCmsArticle,
} = require('../controllers/cmsController')

const {
  createCmsArticle,
  updateCmsArticle,
  publishCmsArticle,
  unpublishCmsArticle,
  deleteCmsArticle,
} = require('../controllers/cmsWriteController')

const router = Router()

// All CMS endpoints require an authenticated
// Admin or Editor session.
router.use(
  authenticate,
  authorize('admin', 'editor'),
)

// List articles across editorial statuses.
router.get(
  '/',
  validateArticleListQuery,
  listCmsArticles,
)

// Create a new draft article.
router.post(
  '/',
  validateOrigin,
  validateCreateArticle,
  createCmsArticle,
)

// Preview an article without publishing it.
router.get(
  '/:id/preview',
  validateArticleId,
  getCmsArticle,
)

// Retrieve an article for editing.
router.get(
  '/:id',
  validateArticleId,
  getCmsArticle,
)

// Update an existing article.
router.patch(
  '/:id',
  validateOrigin,
  validateArticleId,
  validateUpdateArticle,
  updateCmsArticle,
)
// Publish a draft or unpublished article.
// Admin and Editor only.
router.post(
  '/:id/publish',
  validateOrigin,
  validateArticleId,
  publishCmsArticle,
)
// Unpublish a published article.
// Admin only.
router.post(
  '/:id/unpublish',
  validateOrigin,
  authorize('admin'),
  validateArticleId,
  unpublishCmsArticle,
)

// Permanently delete an eligible article.
// Admin only.
router.delete(
  '/:id',
  validateOrigin,
  authorize('admin'),
  validateArticleId,
  deleteCmsArticle,
)

module.exports = router
