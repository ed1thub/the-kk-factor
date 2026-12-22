const { FEEDS, isContentId } = require('../services/guardianClient')
const { readNewsSearch } = require('../utils/newsSearch')

// Input validation for GET /api/external-news (T2.22), matching server/docs/openapi.yaml.
const DEFAULT_LIMIT = 10
const MAX_LIMIT = 50
const LIMIT_PATTERN = /^[1-9][0-9]?$/

function validateExternalNewsQuery(req, res, next) {
  const { category, limit } = req.query

  if (category !== undefined && (typeof category !== 'string' || !FEEDS.includes(category))) {
    return res.status(400).json({ error: `category must be one of: ${FEEDS.join(', ')}` })
  }

  let limitNumber = DEFAULT_LIMIT
  if (limit !== undefined) {
    if (typeof limit !== 'string' || !LIMIT_PATTERN.test(limit) || Number(limit) > MAX_LIMIT) {
      return res.status(400).json({ error: `limit must be a whole number from 1 to ${MAX_LIMIT}` })
    }
    limitNumber = Number(limit)
  }

  const search = readNewsSearch(req.query)
  if (search.error) {
    return res.status(400).json({ error: search.error })
  }

  res.locals.externalNewsQuery = { category, limit: limitNumber, search: search.filter }
  return next()
}

// GET /api/external-news/article?id=
function validateExternalArticleQuery(req, res, next) {
  const { id } = req.query

  if (!isContentId(id)) {
    return res.status(400).json({ error: 'id must be a content ID such as technology/2026/dec/09/headline' })
  }

  res.locals.externalArticleQuery = { id }
  return next()
}

module.exports = { validateExternalNewsQuery, validateExternalArticleQuery, DEFAULT_LIMIT, MAX_LIMIT }
