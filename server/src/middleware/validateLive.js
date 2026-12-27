const { STATUSES } = require('../models/LiveStory')
const httpError = require('../utils/httpError')
const { isObjectId, readPositiveInteger } = require('../utils/listQuery')

// Input checks for live stories and updates (T3.01), matching server/docs/openapi.yaml.
const TITLE_LENGTH = 200
const BODY_LENGTH = 2000
const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100

function readFields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw httpError(400, 'Invalid request body')
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) throw httpError(400, `Unknown field: ${key}`)
  }
  return body
}

function readText(value, name, maximum) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text || text.length > maximum) {
    throw httpError(400, `${name} must be text of 1 to ${maximum} characters`)
  }
  return text
}

function readArticle(value) {
  if (value !== null && !isObjectId(value)) throw httpError(400, 'Invalid article ID')
  return value
}

function readQuery(query, allowed) {
  for (const key of Object.keys(query)) {
    if (!allowed.includes(key)) throw httpError(400, `Unknown query field: ${key}`)
  }
  const limit = readPositiveInteger(query.limit, DEFAULT_LIMIT)
  if (limit === null || limit > MAX_LIMIT) {
    throw httpError(400, `limit must be a whole number from 1 to ${MAX_LIMIT}`)
  }
  return { limit }
}

function validateLiveId(req, res, next) {
  if (!isObjectId(req.params.id)) throw httpError(400, 'Invalid live story ID')
  next()
}

function validateStoryQuery(req, res, next) {
  const { status } = req.query
  const { limit } = readQuery(req.query, ['status', 'page', 'limit'])
  const page = readPositiveInteger(req.query.page, 1)
  if (page === null || page > 1000) throw httpError(400, 'page must be a whole number from 1 to 1000')
  if (status !== undefined && !STATUSES.includes(status)) throw httpError(400, 'status must be active or closed')
  res.locals.liveQuery = { status, page, limit }
  next()
}

function validateUpdateQuery(req, res, next) {
  const { after, before } = req.query
  const { limit } = readQuery(req.query, ['after', 'before', 'limit'])
  if (after !== undefined && before !== undefined) throw httpError(400, 'Use after or before, not both')
  for (const id of [after, before]) {
    if (id !== undefined && !isObjectId(id)) throw httpError(400, 'Invalid update ID')
  }
  res.locals.liveQuery = { after, before, limit }
  next()
}

function validateCreateStory(req, res, next) {
  const body = readFields(req.body, ['title', 'article'])
  res.locals.liveBody = { title: readText(body.title, 'title', TITLE_LENGTH), article: readArticle(body.article ?? null) }
  next()
}

function validateUpdateStory(req, res, next) {
  const body = readFields(req.body, ['title', 'article', 'status', 'updatedAt'])
  const changes = {}

  if (body.title !== undefined) changes.title = readText(body.title, 'title', TITLE_LENGTH)
  if (body.article !== undefined) changes.article = readArticle(body.article)
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) throw httpError(400, 'status must be active or closed')
    changes.status = body.status
  }
  if (Object.keys(changes).length === 0) throw httpError(400, 'Send a title, an article or a status')

  // The version of the story that the editor started from.
  if (body.updatedAt !== undefined) {
    const version = new Date(body.updatedAt)
    if (typeof body.updatedAt !== 'string' || Number.isNaN(version.getTime())) throw httpError(400, 'Invalid updatedAt')
    changes.updatedAt = version
  }
  res.locals.liveBody = changes
  next()
}

function validatePostUpdate(req, res, next) {
  const body = readFields(req.body, ['body'])
  res.locals.liveBody = { body: readText(body.body, 'body', BODY_LENGTH) }
  next()
}

module.exports = {
  BODY_LENGTH,
  validateLiveId,
  validateStoryQuery,
  validateUpdateQuery,
  validateCreateStory,
  validateUpdateStory,
  validatePostUpdate,
}
