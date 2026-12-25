const httpError = require('../utils/httpError')
const { isObjectId, readPositiveInteger } = require('../utils/listQuery')

const ALLOWED_QUERY_FIELDS = [
  'status',
  'category',
  'search',
  'page',
  'limit',
]

const ALLOWED_STATUSES = [
  'draft',
  'scheduled',
  'published',
  'unpublished',
]

function parsePositiveInteger(value, field, defaultValue, maximum) {
  const parsed = readPositiveInteger(value, defaultValue)

  if (parsed === null || parsed > maximum) {
    throw httpError(400, `Invalid ${field}`)
  }

  return parsed
}

function validateCmsQuery(query = {}) {
  for (const key of Object.keys(query)) {
    if (!ALLOWED_QUERY_FIELDS.includes(key)) {
      throw httpError(400, `Unknown query field: ${key}`)
    }
  }

  const validated = {
    page: parsePositiveInteger(query.page, 'page', 1, 1000),
    limit: parsePositiveInteger(query.limit, 'limit', 10, 100),
  }

  if (query.status !== undefined) {
    if (
      typeof query.status !== 'string' ||
      !ALLOWED_STATUSES.includes(query.status)
    ) {
      throw httpError(400, 'Invalid article status')
    }

    validated.status = query.status
  }

  if (query.category !== undefined) {
    if (
      !isObjectId(query.category)
    ) {
      throw httpError(400, 'Invalid category ID')
    }

    validated.category = query.category
  }

  if (query.search !== undefined) {
    if (
      typeof query.search !== 'string' ||
      !query.search.trim() ||
      query.search.length > 100 ||
      Array.from(query.search).some(character => {
        const code = character.charCodeAt(0)
        return code <= 31 || code === 127
   })
    ) {
      throw httpError(400, 'Invalid search')
    }

    validated.search = query.search.trim()
  }

  return validated
}

function validateArticleListQuery(req, res, next) {
  try {
    res.locals.cmsQuery = validateCmsQuery(req.query)
    next()
  } catch (error) {
    next(error)
  }
}

module.exports = {
  validateCmsQuery,
  validateArticleListQuery,
}
