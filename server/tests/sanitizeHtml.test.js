const {
  sanitizeArticleHtml,
  sanitizeExternalHtml,
} = require('../src/utils/sanitizeHtml')

describe('CMS article HTML sanitisation', () => {
  test('preserves permitted formatting', () => {
    const html = '<h2>Heading</h2><p><strong>Bold</strong></p>'
    expect(sanitizeArticleHtml(html)).toBe(html)
  })

  test('removes script tags and their content', () => {
    expect(
      sanitizeArticleHtml('<p>Hello</p><script>alert(1)</script>')
    ).toBe('<p>Hello</p>')
  })

  test('removes event handlers', () => {
    expect(
      sanitizeArticleHtml('<p onclick="alert(1)">Hello</p>')
    ).toBe('<p>Hello</p>')
  })

  test('removes javascript URLs', () => {
    expect(
      sanitizeArticleHtml('<a href="javascript:alert(1)">Link</a>')
    ).toBe('<a>Link</a>')
  })

  test('preserves safe HTTPS links', () => {
    const html = '<a href="https://example.com">Link</a>'
    expect(sanitizeArticleHtml(html)).toBe(html)
  })

  test('removes embedded frames', () => {
    expect(
      sanitizeArticleHtml('<iframe src="https://example.com"></iframe>')
    ).toBe('')
  })

  test('removes inline styles', () => {
    expect(
      sanitizeArticleHtml('<p style="color:red">Hello</p>')
    ).toBe('<p>Hello</p>')
  })

  test('rejects inline images in CMS content', () => {
    expect(
      sanitizeArticleHtml('<img src="https://example.com/image.jpg">')
    ).toBe('')
  })

  test('handles invalid input', () => {
    expect(sanitizeArticleHtml(null)).toBe('')
    expect(sanitizeArticleHtml(undefined)).toBe('')
    expect(sanitizeArticleHtml(123)).toBe('')
  })
})

describe('Guardian HTML sanitisation', () => {
  test('preserves HTTPS images', () => {
    const html = '<img src="https://example.com/image.jpg" alt="News">'
    expect(sanitizeExternalHtml(html)).toBe(html)
  })

  test('removes HTTP images', () => {
    expect(
      sanitizeExternalHtml('<img src="http://example.com/image.jpg">')
    ).toBeNull()
  })

  test('removes image event handlers', () => {
    const html = '<img src="https://example.com/image.jpg" onerror="alert(1)">'
    expect(sanitizeExternalHtml(html)).not.toContain('onerror')
  })

  test('removes unsafe links', () => {
    expect(
      sanitizeExternalHtml('<a href="javascript:alert(1)">Link</a>')
    ).toBe('<a>Link</a>')
  })

  test('removes scripts', () => {
    expect(
      sanitizeExternalHtml('<script>alert(1)</script>')
    ).toBeNull()
  })

  test('handles empty and invalid input', () => {
    expect(sanitizeExternalHtml('')).toBeNull()
    expect(sanitizeExternalHtml(null)).toBeNull()
  })
})