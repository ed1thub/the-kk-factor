const { JSDOM } = require('jsdom')

const {
  sanitizeArticleHtml,
} = require('./sanitizeHtml')

const httpError = require('./httpError')

// name and maximum are for other CMS text cleaned the same way, such as live updates (T3.01).
function sanitizeCmsContent(
  content,
  { name = 'Article content', maximum = 50000 } = {},
) {
  const sanitized = sanitizeArticleHtml(content)

  const text = JSDOM.fragment(sanitized)
    .textContent
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()

  if (!text) {
    throw httpError(
      400,
      `${name} cannot be empty after sanitisation`,
    )
  }

  if (sanitized.length > maximum) {
    throw httpError(
      400,
      `${name} exceeds the maximum length after sanitisation`,
    )
  }

  return sanitized
}

module.exports = {
  sanitizeCmsContent,
}
