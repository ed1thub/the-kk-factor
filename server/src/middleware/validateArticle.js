const httpError = require('../utils/httpError')
const { isObjectId } = require('../utils/listQuery')

const ALLOWED_FIELDS = [
  'title',
  'summary',
  'content',
  'category',
  'image',
  'isBreaking',
]

// Sent with an update only: the version of the article that the editor started from.
const VERSION_FIELD = 'updatedAt'

const REQUIRED_FIELDS = [
  'title',
  'summary',
  'content',
  'category',
]

const FIELD_LIMITS = {
  title: 200,
  summary: 500,
  content: 50000,
}

function validateArticleBody(body, partial = false) {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body)
  ) {
    throw httpError(400, 'Invalid article body')
  }

  const keys = Object.keys(body).filter(
    key => !(partial && key === VERSION_FIELD),
  )

  if (keys.length === 0) {
    throw httpError(400, 'Article body cannot be empty')
  }

  for (const key of keys) {
    if (!ALLOWED_FIELDS.includes(key)) {
      throw httpError(400, `Unknown article field: ${key}`)
    }
  }

  if (!partial) {
    for (const field of REQUIRED_FIELDS) {
      if (!Object.hasOwn(body, field)) {
        throw httpError(400, `${field} is required`)
      }
    }
  }

  const validated = {}

  for (const field of ['title', 'summary', 'content']) {
    if (!Object.hasOwn(body, field)) {
      continue
    }

    const value = body[field]

    if (
      typeof value !== 'string' ||
      !value.trim() ||
      value.trim().length > FIELD_LIMITS[field]
    ) {
      throw httpError(400, `Invalid ${field}`)
    }

    validated[field] = value.trim()
  }

  if (Object.hasOwn(body, 'category')) {
    if (!isObjectId(body.category)) {
      throw httpError(400, 'Invalid category ID')
    }

    validated.category = body.category
  }

  if (Object.hasOwn(body, 'image')) {
    if (
      body.image !== null &&
      !isObjectId(body.image)
    ) {
      throw httpError(400, 'Invalid image ID')
    }

    validated.image = body.image
  }

  if (Object.hasOwn(body, 'isBreaking')) {
    if (typeof body.isBreaking !== 'boolean') {
      throw httpError(400, 'Invalid isBreaking value')
    }

    validated.isBreaking = body.isBreaking
  }

  if (partial && Object.hasOwn(body, VERSION_FIELD)) {
    const version = new Date(body[VERSION_FIELD])

    if (
      typeof body[VERSION_FIELD] !== 'string' ||
      Number.isNaN(version.getTime())
    ) {
      throw httpError(400, 'Invalid updatedAt')
    }

    validated[VERSION_FIELD] = version
  }

  return validated
}

function validateCreateArticle(req, res, next) {
  try {
    res.locals.articleBody = validateArticleBody(req.body)
    next()
  } catch (error) {
    next(error)
  }
}

function validateUpdateArticle(req, res, next) {
  try {
    res.locals.articleBody = validateArticleBody(
      req.body,
      true,
    )

    next()
  } catch (error) {
    next(error)
  }
}

module.exports = {
  validateArticleBody,
  validateCreateArticle,
  validateUpdateArticle,
}
