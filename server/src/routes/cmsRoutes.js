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
  listCmsArticles,
  getCmsArticle,
} = require('../controllers/cmsController')

const router = Router()

// All CMS endpoints require an active authenticated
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

// Retrieve an article for editing.
router.get(
  '/:id',
  validateArticleId,
  getCmsArticle,
)

module.exports = router
