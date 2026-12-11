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

function validationError(message) {
  const error = new Error(message)
  error.status = 400
  return error
}

function parsePositiveInteger(value, field, defaultValue, maximum) {
  if (value === undefined) {
    return defaultValue
  }

  if (
    typeof value !== 'string' ||
    !/^[1-9][0-9]*$/.test(value)
  ) {
    throw validationError(`Invalid ${field}`)
  }

  const parsed = Number(value)

  if (!Number.isSafeInteger(parsed) || parsed > maximum) {
    throw validationError(`Invalid ${field}`)
  }

  return parsed
}

function validateCmsQuery(query = {}) {
  for (const key of Object.keys(query)) {
    if (!ALLOWED_QUERY_FIELDS.includes(key)) {
      throw validationError(`Unknown query field: ${key}`)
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
      throw validationError('Invalid article status')
    }

    validated.status = query.status
  }

  if (query.category !== undefined) {
    if (
      typeof query.category !== 'string' ||
      !/^[a-fA-F0-9]{24}$/.test(query.category)
    ) {
      throw validationError('Invalid category ID')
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
      throw validationError('Invalid search')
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
