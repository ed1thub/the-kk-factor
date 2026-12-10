const { isUuid } = require('../services/radioBrowserClient')

// Input validation for the radio endpoints (T2.01), matching server/docs/openapi.yaml.
const DEFAULT_LIMIT = 20
const MAX_LIMIT = 50
const MAX_OFFSET = 1000
const MAX_FEATURED_ORDER = 1000
// Letters, digits and spaces are expected; control characters (codes 0-31 and 127) are refused.
function hasControlChars(text) {
  return [...text].some((char) => {
    const code = char.charCodeAt(0)
    return code < 32 || code === 127
  })
}

function optionalText(value, maxLength) {
  if (value === undefined) return { ok: true, value: undefined }
  if (typeof value !== 'string') return { ok: false }
  const text = value.trim()
  if (!text || text.length > maxLength || hasControlChars(text)) return { ok: false }
  return { ok: true, value: text }
}

function optionalInteger(value, min, max, fallback) {
  if (value === undefined) return { ok: true, value: fallback }
  if (typeof value !== 'string' || !/^\d{1,4}$/.test(value)) return { ok: false }
  const number = Number(value)
  return number >= min && number <= max ? { ok: true, value: number } : { ok: false }
}

// GET /api/radio/stations?q=&tag=&country=&limit=&offset=
function validateStationSearch(req, res, next) {
  const { q, tag, country, limit, offset } = req.query

  const name = optionalText(q, 100)
  if (!name.ok) return res.status(400).json({ error: 'q must be text of 1 to 100 characters' })

  const genre = optionalText(tag, 50)
  if (!genre.ok) return res.status(400).json({ error: 'tag must be text of 1 to 50 characters' })

  if (country !== undefined && (typeof country !== 'string' || !/^[A-Za-z]{2}$/.test(country))) {
    return res.status(400).json({ error: 'country must be a two-letter country code' })
  }

  const limitValue = optionalInteger(limit, 1, MAX_LIMIT, DEFAULT_LIMIT)
  if (!limitValue.ok) return res.status(400).json({ error: `limit must be a whole number from 1 to ${MAX_LIMIT}` })

  const offsetValue = optionalInteger(offset, 0, MAX_OFFSET, 0)
  if (!offsetValue.ok) return res.status(400).json({ error: `offset must be a whole number from 0 to ${MAX_OFFSET}` })

  res.locals.stationSearch = {
    q: name.value,
    tag: genre.value,
    country: country === undefined ? undefined : country.toUpperCase(),
    limit: limitValue.value,
    offset: offsetValue.value,
  }
  return next()
}

// :id in /api/radio/stations/:id/click and /api/admin/radio/stations/:id
function validateStationId(req, res, next) {
  if (!isUuid(req.params.id)) {
    return res.status(400).json({ error: 'id must be a Radio Browser station UUID' })
  }
  res.locals.stationId = req.params.id.toLowerCase()
  return next()
}

// POST /api/admin/radio/stations { radioBrowserUuid, featuredOrder? }
function validateFeaturedStation(req, res, next) {
  const body = req.body
  const allowed = ['radioBrowserUuid', 'featuredOrder']

  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !allowed.includes(key))) {
    return res.status(400).json({ error: 'Send only radioBrowserUuid and featuredOrder' })
  }
  if (!isUuid(body.radioBrowserUuid)) {
    return res.status(400).json({ error: 'radioBrowserUuid must be a Radio Browser station UUID' })
  }
  const { featuredOrder } = body
  if (featuredOrder !== undefined && (!Number.isInteger(featuredOrder) || featuredOrder < 0 || featuredOrder > MAX_FEATURED_ORDER)) {
    return res.status(400).json({ error: `featuredOrder must be a whole number from 0 to ${MAX_FEATURED_ORDER}` })
  }

  res.locals.featuredStation = { radioBrowserUuid: body.radioBrowserUuid.toLowerCase(), featuredOrder }
  return next()
}

module.exports = { validateStationSearch, validateStationId, validateFeaturedStation, DEFAULT_LIMIT, MAX_LIMIT }
