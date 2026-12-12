// Run with `npm test -w client`. articleHtml.js is the only guard against harmful article HTML
// until the API sanitises Editor content (T2.11), so these attacks must always come out stripped.
// DOMPurify needs a DOM: jsdom provides one, set up before the module is loaded.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const { window } = new JSDOM('')
globalThis.window = window
globalThis.document = window.document
const { articleBodyHtml, externalArticleBodyHtml } = await import('./articleHtml.js')

const ATTACKS = [
  '<p>Hi</p><img src="https://example.com/a.jpg" onerror="alert(1)">',
  '<p><a href="javascript:alert(1)">link</a></p>',
  '<script>alert(1)</script><p>Hi</p>',
  '<p onclick="alert(1)" style="color:red">Hi</p>',
  '<iframe src="https://example.com"></iframe><p>Hi</p>',
]

function assertHarmless(html) {
  assert.doesNotMatch(html, /onerror|onclick|javascript:|<script|<iframe|style=/i)
}

test('articleBodyHtml removes scripts, event handlers, javascript: links and images', () => {
  for (const attack of ATTACKS) assertHarmless(articleBodyHtml(attack))
  assert.doesNotMatch(articleBodyHtml(ATTACKS[0]), /<img/)
})

test('articleBodyHtml keeps formatting and escapes plain text', () => {
  assert.equal(articleBodyHtml('<p><strong>Bold</strong> <a href="https://example.com">x</a></p>'),
    '<p><strong>Bold</strong> <a href="https://example.com">x</a></p>')
  assert.equal(articleBodyHtml('One <b\n\nTwo'), '<p>One &lt;b</p><p>Two</p>')
})

test('externalArticleBodyHtml removes the same attacks and keeps only https images', () => {
  for (const attack of ATTACKS) assertHarmless(externalArticleBodyHtml(attack))
  assert.equal(externalArticleBodyHtml('<img src="http://example.com/a.jpg">'), '')
  assert.equal(externalArticleBodyHtml('<img src="https://example.com/a.jpg">'), '<img src="https://example.com/a.jpg" alt="">')
})
