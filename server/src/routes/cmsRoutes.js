const { Router } = require('express')

const authenticate = require('../middleware/authenticate')
const authorize = require('../middleware/authorize')

const {
  validateArticleId,
} = require('../middleware/validateNews')

const {
  validateArticleListQuery,
} = require('../middleware/validateCmsQuery')

const {
  validateArticleVersion,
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
  validateCreateArticle,
  createCmsArticle,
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
  validateArticleId,
  validateUpdateArticle,
  updateCmsArticle,
)
// Publish a draft or unpublished article.
// Admin and Editor only.
router.post(
  '/:id/publish',
  validateArticleId,
  validateArticleVersion,
  publishCmsArticle,
)
// Unpublish a published article.
// Admin only.
router.post(
  '/:id/unpublish',
  authorize('admin'),
  validateArticleId,
  validateArticleVersion,
  unpublishCmsArticle,
)

// Permanently delete an eligible article.
// Admin only.
router.delete(
  '/:id',
  authorize('admin'),
  validateArticleId,
  deleteCmsArticle,
)

module.exports = router
