const { Router } = require('express')
const { listExternalNews, getExternalArticle } = require('../controllers/externalNewsController')
const { validateExternalNewsQuery, validateExternalArticleQuery } = require('../middleware/validateExternalNews')

// Public, read-only external news (T2.22).
const router = Router()

// Current headlines, by category.
router.get('/', validateExternalNewsQuery, listExternalNews)

// One article with its body, for the portal's article page. The ID goes in the query string
// because Guardian content IDs contain slashes.
router.get('/article', validateExternalArticleQuery, getExternalArticle)

module.exports = router
