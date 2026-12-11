const ALLOWED_FIELDS = [
  'title',
  'summary',
  'content',
  'category',
  'image',
  'isBreaking',
]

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

function validationError(message) {
  const error = new Error(message)
  error.status = 400
  return error
}

function isValidObjectId(value) {
  return (
    typeof value === 'string' &&
    /^[a-fA-F0-9]{24}$/.test(value)
  )
}

function validateArticleBody(body, partial = false) {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body)
  ) {
    throw validationError('Invalid article body')
  }

  const keys = Object.keys(body)

  if (keys.length === 0) {
    throw validationError('Article body cannot be empty')
  }

  for (const key of keys) {
    if (!ALLOWED_FIELDS.includes(key)) {
      throw validationError(`Unknown article field: ${key}`)
    }
  }

  if (!partial) {
    for (const field of REQUIRED_FIELDS) {
      if (!Object.hasOwn(body, field)) {
        throw validationError(`${field} is required`)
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
      throw validationError(`Invalid ${field}`)
    }

    validated[field] = value.trim()
  }

  if (Object.hasOwn(body, 'category')) {
    if (!isValidObjectId(body.category)) {
      throw validationError('Invalid category ID')
    }

    validated.category = body.category
  }

  if (Object.hasOwn(body, 'image')) {
    if (
      body.image !== null &&
      !isValidObjectId(body.image)
    ) {
      throw validationError('Invalid image ID')
    }

    validated.image = body.image
  }

  if (Object.hasOwn(body, 'isBreaking')) {
    if (typeof body.isBreaking !== 'boolean') {
      throw validationError('Invalid isBreaking value')
    }

    validated.isBreaking = body.isBreaking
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
