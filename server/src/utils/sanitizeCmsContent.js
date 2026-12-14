const { JSDOM } = require('jsdom')

const {
  sanitizeArticleHtml,
} = require('./sanitizeHtml')

const {
  articleError,
} = require('../services/articleService')

function sanitizeCmsContent(content) {
  const sanitized = sanitizeArticleHtml(content)

  const text = JSDOM.fragment(sanitized)
    .textContent
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()

  if (!text) {
    throw articleError(
      400,
      'Article content cannot be empty after sanitisation',
    )
  }

  if (sanitized.length > 50000) {
    throw articleError(
      400,
      'Sanitised article content exceeds the maximum length',
    )
  }

  return sanitized
}

module.exports = {
  sanitizeCmsContent,
}
