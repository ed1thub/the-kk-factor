const { SLUG_PATTERN } = require('../models/Category')
const { readNewsSearch } = require('../utils/newsSearch')

// Input validation for the public news endpoints (T1.13), matching server/docs/openapi.yaml.
// Invalid input returns 400 instead of being silently corrected, so client bugs show up early.

const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 10
const MAX_LIMIT = 100
const MAX_SLUG_LENGTH = 50
const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/
const POSITIVE_INTEGER_PATTERN = /^[1-9][0-9]*$/

// Reads an optional positive whole number from the query string.
// Returns null when the value is present but not valid.
function readPositiveInteger(value, defaultValue) {
  if (value === undefined) {
    return defaultValue
  }

  // A repeated parameter (?page=1&page=2) arrives as an array and is rejected.
  if (typeof value !== 'string' || !POSITIVE_INTEGER_PATTERN.test(value)) {
    return null
  }

  const number = Number(value)
  return Number.isSafeInteger(number) ? number : null
}

// GET /api/articles?category=&page=&limit=&breaking=&q=&days=
// Stores the cleaned values on res.locals.newsQuery for the controller.
function validateArticleQuery(req, res, next) {
  const { category, page, limit, breaking } = req.query

  if (
    category !== undefined &&
    (typeof category !== 'string' ||
      category.length > MAX_SLUG_LENGTH ||
      !SLUG_PATTERN.test(category))
  ) {
    return res.status(400).json({
      error: 'category must be a category slug such as technology',
    })
  }

  const pageNumber = readPositiveInteger(page, DEFAULT_PAGE)

  if (pageNumber === null) {
    return res.status(400).json({ error: 'page must be a whole number of 1 or more' })
  }

  const limitNumber = readPositiveInteger(limit, DEFAULT_LIMIT)

  if (limitNumber === null || limitNumber > MAX_LIMIT) {
    return res.status(400).json({
      error: `limit must be a whole number from 1 to ${MAX_LIMIT}`,
    })
  }

  // Only breaking=true is meaningful: leaving the parameter out already returns every article.
  if (breaking !== undefined && breaking !== 'true') {
    return res.status(400).json({ error: 'breaking must be true or left out' })
  }

  const search = readNewsSearch(req.query)

  if (search.error) {
    return res.status(400).json({ error: search.error })
  }

  res.locals.newsQuery = {
    category,
    page: pageNumber,
    limit: limitNumber,
    breaking: breaking === 'true',
    search: search.filter,
  }

  return next()
}

// GET /api/articles/:id
function validateArticleId(req, res, next) {
  if (!OBJECT_ID_PATTERN.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid article ID' })
  }

  return next()
}

module.exports = {
  validateArticleQuery,
  validateArticleId,
  DEFAULT_LIMIT,
  MAX_LIMIT,
}
