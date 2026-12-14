const { FilterXSS } = require('xss')
const env = require('../config/env')

// Server-side client for the Guardian Open Platform Content API (T2.22).
// The API key is read from the environment and only ever sent to content.guardianapis.com.
// Request URLs contain the key, so they are never logged or returned in errors.

const API_ORIGIN = 'https://content.guardianapis.com'
const BASE_URL = `${API_ORIGIN}/search`
const SHOW_FIELDS = 'trailText,byline,thumbnail,body'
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
  // Home-page feeds (T2.23). They are not portal categories.
  world: { section: 'world' },
  australia: { section: 'australia-news' },
})

// The six portal categories (what the category-less list returns), and every feed we refresh.
const CATEGORIES = Object.freeze(['sports', 'business', 'health', 'technology', 'entertainment', 'travel'])
const FEEDS = Object.freeze([...CATEGORIES, 'world', 'australia'])

// Guardian section -> portal category, for articles fetched one at a time by ID.
// Articles from any other section are stored as "other" and never appear in the
// category lists, but can still be read on the portal.
const SECTION_CATEGORIES = Object.freeze({
  sport: 'sports',
  football: 'sports',
  business: 'business',
  society: 'health',
  technology: 'technology',
  culture: 'entertainment',
  film: 'entertainment',
  music: 'entertainment',
  'tv-and-radio': 'entertainment',
  stage: 'entertainment',
  books: 'entertainment',
  travel: 'travel',
  world: 'world',
  'australia-news': 'australia',
})

// Guardian content IDs look like "technology/2026/dec/09/some-headline".
const CONTENT_ID_PATTERN = /^[a-z0-9-]+(?:\/[a-z0-9-]+){1,8}$/
const MAX_CONTENT_ID_LENGTH = 300

function isContentId(value) {
  return typeof value === 'string' && value.length <= MAX_CONTENT_ID_LENGTH && CONTENT_ID_PATTERN.test(value)
}

class GuardianError extends Error {}
class GuardianNotFoundError extends GuardianError {}
// The key's tier does not cover this content. The free developer key only reaches recent
// articles; older ones answer HTTP 403 "not permitted ... via your current user tier".
class GuardianTierError extends GuardianError {}

// The article body is shown on the portal's own article page. It is sanitised before it is
// stored: only text formatting, links, figures and HTTPS images are kept. Scripts, styles,
// iframes, embeds, forms, event handlers and style attributes are removed, so a bad or
// compromised feed can never run code on the portal. The browser cleans it again on display.
// js-xss is an allow-list sanitiser: every tag and attribute not listed is removed.
const TEXT_TAGS = ['p', 'br', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 's', 'blockquote', 'ul', 'ol', 'li', 'figure', 'figcaption']
const bodyFilter = new FilterXSS({
  whiteList: {
    ...Object.fromEntries(TEXT_TAGS.map((tag) => [tag, []])),
    a: ['href'],
    img: ['src', 'alt', 'width', 'height'],
  },
  // Tags not on the list are removed (their text is kept), and these are removed with their content.
  stripIgnoreTag: true,
  stripIgnoreTagBody: ['script', 'style', 'iframe', 'noscript', 'object', 'embed', 'svg', 'math', 'template'],
  css: false,
  // Links and images must be absolute https URLs; anything else loses the attribute.
  onTagAttr(tag, name, value) {
    if (name === 'href' || name === 'src') {
      try {
        if (new URL(value).protocol !== 'https:') return ''
      } catch {
        return ''
      }
    }
    return undefined
  },
})

// shortcut: this js-xss allow-list is the server's only HTML sanitiser for now. T2.11 adds
// server-side DOMPurify for Editor articles; then move this onto the same sanitiser and drop
// the xss dependency, so there is one allow-list to keep safe.
function sanitizeBody(html) {
  if (typeof html !== 'string' || !html.trim()) return null
  // An image whose src was removed would only show as a broken image, so it is dropped.
  const clean = bodyFilter
    .process(html)
    .replace(/<img(?![^>]*\ssrc=)[^>]*>/g, '')
    .trim()
  return clean || null
}

// Trail text can contain inline HTML (for example <strong>). The portal shows it as plain
// text: tags are removed and the common entities decoded, and the words are not changed.
function toPlainText(value) {
  if (typeof value !== 'string') return null
  // Tags are removed until a pass finds none, so no tag can be left behind (CodeQL
  // js/incomplete-multi-character-sanitization).
  let stripped = value
  let previous
  do {
    previous = stripped
    stripped = stripped.replace(/<[^>]*>/g, '')
  } while (stripped !== previous)

  const text = stripped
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
  if (!isContentId(result.id)) return null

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
    body: sanitizeBody(fields.body),
    url,
    publishedAt,
  }
}

function buildSearchUrl(category) {
  const params = new URLSearchParams({
    ...CATEGORY_QUERIES[category],
    'order-by': 'newest',
    'page-size': String(PAGE_SIZE),
    'show-fields': SHOW_FIELDS,
    'api-key': env.guardianApiKey,
  })
  return `${BASE_URL}?${params}`
}

// Sends one request and returns the parsed JSON. `label` names the request in errors.
// Errors never include the request URL, because it contains the key.
async function requestJson(url, label, fetchImpl) {
  let response
  try {
    response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (err) {
    // The original error can include the request URL, and so the key: report the type only.
    throw new GuardianError(`Request for ${label} failed (${err.name || 'network error'})`)
  }

  if (response.status === 404) {
    throw new GuardianNotFoundError(`${label} was not found`)
  }
  if (response.status === 403) {
    throw new GuardianTierError(`${label} is not available on this key's tier (HTTP 403)`)
  }
  if (!response.ok) {
    throw new GuardianError(`Request for ${label} returned HTTP ${response.status}`)
  }

  try {
    return await response.json()
  } catch {
    throw new GuardianError(`Response for ${label} was not valid JSON`)
  }
}

// Fetches one article by its Guardian content ID, for the portal's article page when the
// article is no longer (or not yet) stored. Returns the mapped item with its category.
async function fetchArticle(id, fetchImpl = fetch) {
  if (!isContentId(id)) {
    throw new GuardianNotFoundError('Invalid content ID')
  }
  if (!env.guardianApiKey) {
    throw new GuardianError('GUARDIAN_API_KEY is not set')
  }

  const params = new URLSearchParams({ 'show-fields': SHOW_FIELDS, 'api-key': env.guardianApiKey })
  const body = await requestJson(`${API_ORIGIN}/${id}?${params}`, 'article', fetchImpl)
  const content = body?.response?.status === 'ok' ? body.response.content : null
  if (!content) {
    throw new GuardianNotFoundError('article was not found')
  }

  const category = SECTION_CATEGORIES[content.sectionId] || 'other'
  const item = mapResult(content, category)
  if (!item || !item.body) {
    // Live blogs, galleries and other formats with no article body are not shown on the portal.
    throw new GuardianNotFoundError('article has no readable body')
  }
  return item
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

  const body = await requestJson(buildSearchUrl(category), category, fetchImpl)
  const results = body?.response?.status === 'ok' ? body.response.results : null
  if (!Array.isArray(results)) {
    throw new GuardianError(`Response for ${category} had no results list`)
  }

  // Only articles that can be read on the portal are listed: live blogs, galleries and
  // other formats with no article body are left out, so no headline leads to "not found".
  return results.map((result) => mapResult(result, category)).filter((item) => item && item.body)
}

module.exports = {
  SOURCE,
  CATEGORIES,
  FEEDS,
  CATEGORY_QUERIES,
  SECTION_CATEGORIES,
  GuardianError,
  GuardianNotFoundError,
  GuardianTierError,
  isContentId,
  sanitizeBody,
  fetchCategory,
  fetchArticle,
  mapResult,
  toPlainText,
  buildSearchUrl,
}
