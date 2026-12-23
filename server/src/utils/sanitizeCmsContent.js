const { JSDOM } = require('jsdom')

const {
  sanitizeArticleHtml,
} = require('./sanitizeHtml')

const httpError = require('./httpError')

function sanitizeCmsContent(content) {
  const sanitized = sanitizeArticleHtml(content)

  const text = JSDOM.fragment(sanitized)
    .textContent
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()

  if (!text) {
    throw httpError(
      400,
      'Article content cannot be empty after sanitisation',
    )
  }

  if (sanitized.length > 50000) {
    throw httpError(
      400,
      'Sanitised article content exceeds the maximum length',
    )
  }

  return sanitized
}

module.exports = {
  sanitizeCmsContent,
}
