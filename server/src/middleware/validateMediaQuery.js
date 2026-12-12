const { MEDIA_KINDS } = require('../models/Media')

const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 10
const MAX_LIMIT = 50
const MAX_PAGE = 1000
const MAX_SEARCH_LENGTH = 100

const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/
const POSITIVE_INTEGER_PATTERN = /^[1-9][0-9]*$/

function readPositiveInteger(value, defaultValue) {
  if (value === undefined) {
    return defaultValue
  }

  if (
    typeof value !== 'string' ||
    !POSITIVE_INTEGER_PATTERN.test(value)
  ) {
    return null
  }

  const number = Number(value)

  return Number.isSafeInteger(number)
    ? number
    : null
}

// GET /api/media?kind=&search=&page=&limit=
function validateMediaQuery(req, res, next) {
  const allowedFields = ['kind', 'search', 'page', 'limit']

  if (
    Object.keys(req.query).some(
      key => !allowedFields.includes(key),
    )
  ) {
    return res.status(400).json({
      error: 'Unsupported media query parameter',
    })
  }

  const { kind, search, page, limit } = req.query

  if (
    kind !== undefined &&
    (
      typeof kind !== 'string' ||
      !MEDIA_KINDS.includes(kind)
    )
  ) {
    return res.status(400).json({
      error: 'kind must be image or audio',
    })
  }

  let searchText = ''

  if (search !== undefined) {
    if (
      typeof search !== 'string' ||
      search.length > MAX_SEARCH_LENGTH ||
      Array.from(search).some(character => {
        const code = character.charCodeAt(0)
        return code < 32 || code === 127
      })
    ) {
      return res.status(400).json({
        error: 'Invalid media search value',
      })
    }

    searchText = search.trim()
  }

  const pageNumber = readPositiveInteger(
    page,
    DEFAULT_PAGE,
  )

  if (
    pageNumber === null ||
    pageNumber > MAX_PAGE
  ) {
    return res.status(400).json({
      error: `page must be a whole number from 1 to ${MAX_PAGE}`,
    })
  }

  const limitNumber = readPositiveInteger(
    limit,
    DEFAULT_LIMIT,
  )

  if (
    limitNumber === null ||
    limitNumber > MAX_LIMIT
  ) {
    return res.status(400).json({
      error: `limit must be a whole number from 1 to ${MAX_LIMIT}`,
    })
  }

  res.locals.mediaQuery = {
    kind,
    search: searchText,
    page: pageNumber,
    limit: limitNumber,
  }

  return next()
}

// GET or DELETE /api/media/:id
function validateMediaId(req, res, next) {
  if (
    typeof req.params.id !== 'string' ||
    !OBJECT_ID_PATTERN.test(req.params.id)
  ) {
    return res.status(400).json({
      error: 'Invalid media ID',
    })
  }

  return next()
}

module.exports = {
  validateMediaQuery,
  validateMediaId,
  DEFAULT_PAGE,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  MAX_PAGE,
}
