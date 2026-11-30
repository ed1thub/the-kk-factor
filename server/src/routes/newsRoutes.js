const { Router } = require('express')
const { listArticles, getArticle, listCategories } = require('../controllers/newsController')
const { validateArticleQuery, validateArticleId } = require('../middleware/validateNews')

// Public, read-only news routes (T1.13). Express 5 passes errors from async handlers
// to the central error handler, so no try/catch is needed here.
const articleRouter = Router()
const categoryRouter = Router()

// List published articles, newest first, optionally filtered by category slug.
articleRouter.get('/', validateArticleQuery, listArticles)

// Read one published article.
articleRouter.get('/:id', validateArticleId, getArticle)

// List all categories in navigation order.
categoryRouter.get('/', listCategories)

module.exports = { articleRouter, categoryRouter }
