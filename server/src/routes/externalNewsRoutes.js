const { Router } = require('express')
const { guardianArticleLimit } = require('../middleware/rateLimit')
const { listExternalNews, getExternalArticle } = require('../controllers/externalNewsController')
const { validateExternalNewsQuery, validateExternalArticleQuery } = require('../middleware/validateExternalNews')

// Public, read-only external news (T2.22).
const router = Router()

// Current headlines, by category.
router.get('/', validateExternalNewsQuery, listExternalNews)

// One article with its body, for the portal's article page. The ID goes in the query string
// because Guardian content IDs contain slashes.
// Limited per IP: an article that is not stored is fetched from the Guardian (T2.15).
router.get('/article', guardianArticleLimit, validateExternalArticleQuery, getExternalArticle)

module.exports = router
