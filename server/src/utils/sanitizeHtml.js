
const { JSDOM } = require('jsdom')
const createDOMPurify = require('dompurify')

const window = new JSDOM('').window
const DOMPurify = createDOMPurify(window)

const ALLOWED_TAGS = [
  'p', 'br', 'h2', 'h3', 'h4',
  'strong', 'b', 'em', 'i', 'u', 's',
  'blockquote', 'ul', 'ol', 'li', 'a',
]

const FORBID_TAGS = [
  'script', 'style', 'iframe', 'object',
  'embed', 'form', 'svg', 'math', 'template',
]

function sanitizeArticleHtml(html) {
  if (typeof html !== 'string') return ''

  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ['href', 'title'],
    FORBID_TAGS,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  }).trim()
}

function sanitizeExternalHtml(html) {
  if (typeof html !== 'string') return null

  const fragment = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [...ALLOWED_TAGS, 'figure', 'figcaption', 'img'],
    ALLOWED_ATTR: ['href', 'src', 'alt', 'width', 'height'],
    FORBID_TAGS,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  })

  fragment.querySelectorAll('[href], [src]').forEach((element) => {
    for (const attribute of ['href', 'src']) {
      if (!element.hasAttribute(attribute)) continue

      try {
        const url = new URL(element.getAttribute(attribute))
        if (url.protocol !== 'https:') {
          element.removeAttribute(attribute)
        }
      } catch {
        element.removeAttribute(attribute)
      }
    }
  })

  fragment.querySelectorAll('img').forEach((img) => {
    if (!img.getAttribute('src')) img.remove()
    else if (!img.hasAttribute('alt')) img.setAttribute('alt', '')
  })

  const container = window.document.createElement('div')
  container.appendChild(fragment)

  return container.innerHTML.trim() || null
}

module.exports = {
  sanitizeArticleHtml,
  sanitizeExternalHtml,
}
