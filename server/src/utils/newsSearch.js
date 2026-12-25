const MAX_TEXT = 100
const MAX_DAYS = 365
const DAY_MS = 24 * 60 * 60 * 1000

// Reads the search parameters shared by GET /api/articles and GET /api/external-news (T2.14, US-09).
// Returns { error } for bad input, otherwise { filter }: the MongoDB conditions to add.
function readNewsSearch({ q, days }) {
  const filter = {}

  if (q !== undefined) {
    // Only letters and digits are kept, so quotes and minus signs cannot act as search operators.
    const words = typeof q === 'string' && q.length <= MAX_TEXT ? q.match(/[\p{L}\p{M}\p{N}]+/gu) : null
    if (!words) {
      return { error: `q must be text of 1 to ${MAX_TEXT} characters with at least one letter or number` }
    }
    // MongoDB matches any word by default; quoted words must all appear.
    // shortcut: article bodies are indexed with their HTML, so a tag name such as "strong" also
    // matches markup; store a plain-text copy of the body if readers notice.
    filter.$text = { $search: words.map((word) => `"${word}"`).join(' ') }
  }

  if (days !== undefined) {
    if (typeof days !== 'string' || !/^[1-9]\d{0,2}$/.test(days) || Number(days) > MAX_DAYS) {
      return { error: `days must be a whole number from 1 to ${MAX_DAYS}` }
    }
    filter.publishedAt = { $gte: new Date(Date.now() - Number(days) * DAY_MS) }
  }

  return { filter }
}

module.exports = { readNewsSearch }
