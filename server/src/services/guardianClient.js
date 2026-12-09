const env = require('../config/env')

// Server-side client for the Guardian Open Platform Content API (T2.22).
// The API key is read from the environment and only ever sent to content.guardianapis.com.
// Request URLs contain the key, so they are never logged or returned in errors.

const BASE_URL = 'https://content.guardianapis.com/search'
const TIMEOUT_MS = 10_000
const PAGE_SIZE = 20

const SOURCE = Object.freeze({
  name: 'The Guardian',
  url: 'https://www.theguardian.com',
  attribution: 'Powered by The Guardian',
})

// Portal category slug -> Guardian query. The Guardian has no "health" section, so Health
// uses the society/health subject tag. Run `npm run news:check` once a key is set to confirm
// that every query returns results.
const CATEGORY_QUERIES = Object.freeze({
  sports: { section: 'sport' },
  business: { section: 'business' },
  health: { tag: 'society/health' },
  technology: { section: 'technology' },
  entertainment: { section: 'culture' },
  travel: { section: 'travel' },
})

const CATEGORIES = Object.freeze(Object.keys(CATEGORY_QUERIES))

class GuardianError extends Error {}

// Trail text can contain inline HTML (for example <strong>). The portal shows it as plain
// text: tags are removed and the common entities decoded, and the words are not changed.
function toPlainText(value) {
  if (typeof value !== 'string') return null
  const text = value
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
  return text || null
}

// Only https links are kept, so the HTTPS site never loads mixed content or links to http.
function httpsUrlOrNull(value) {
  if (typeof value !== 'string') return null
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' ? parsed.toString() : null
  } catch {
    return null
  }
}

// Turns one Guardian search result into the fields the portal stores, or null when a
// required field is missing or invalid.
function mapResult(result, category) {
  if (!result || typeof result !== 'object') return null

  const fields = result.fields || {}
  const title = typeof result.webTitle === 'string' ? result.webTitle.trim() : ''
  const url = httpsUrlOrNull(result.webUrl)
  const publishedAt = new Date(result.webPublicationDate)

  if (!result.id || !title || !url || Number.isNaN(publishedAt.getTime())) return null

  return {
    source: 'guardian',
    externalId: String(result.id),
    category,
    title,
    summary: toPlainText(fields.trailText),
    byline: toPlainText(fields.byline),
    imageUrl: httpsUrlOrNull(fields.thumbnail),
    url,
    publishedAt,
  }
}

function buildSearchUrl(category) {
  const params = new URLSearchParams({
    ...CATEGORY_QUERIES[category],
    'order-by': 'newest',
    'page-size': String(PAGE_SIZE),
    'show-fields': 'trailText,byline,thumbnail',
    'api-key': env.guardianApiKey,
  })
  return `${BASE_URL}?${params}`
}

// Fetches the newest articles for one portal category.
// fetchImpl can be replaced in tests.
async function fetchCategory(category, fetchImpl = fetch) {
  if (!CATEGORY_QUERIES[category]) {
    throw new GuardianError(`Unknown category: ${category}`)
  }
  if (!env.guardianApiKey) {
    throw new GuardianError('GUARDIAN_API_KEY is not set')
  }

  let response
  try {
    response = await fetchImpl(buildSearchUrl(category), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (err) {
    // The original error can include the request URL, and so the key: report the type only.
    throw new GuardianError(`Request for ${category} failed (${err.name || 'network error'})`)
  }

  if (!response.ok) {
    throw new GuardianError(`Request for ${category} returned HTTP ${response.status}`)
  }

  let body
  try {
    body = await response.json()
  } catch {
    throw new GuardianError(`Response for ${category} was not valid JSON`)
  }

  const results = body?.response?.status === 'ok' ? body.response.results : null
  if (!Array.isArray(results)) {
    throw new GuardianError(`Response for ${category} had no results list`)
  }

  return results.map((result) => mapResult(result, category)).filter(Boolean)
}

module.exports = {
  SOURCE,
  CATEGORIES,
  CATEGORY_QUERIES,
  GuardianError,
  fetchCategory,
  mapResult,
  toPlainText,
  buildSearchUrl,
}
