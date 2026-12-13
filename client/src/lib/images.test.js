import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guardianSrcSet } from './images.js'

test('builds 500, 1000 and 2000 widths for a Guardian thumbnail', () => {
  assert.equal(
    guardianSrcSet('https://media.guim.co.uk/abc/1_2_300_200/500.jpg'),
    'https://media.guim.co.uk/abc/1_2_300_200/500.jpg 500w, https://media.guim.co.uk/abc/1_2_300_200/1000.jpg 1000w, https://media.guim.co.uk/abc/1_2_300_200/2000.jpg 2000w',
  )
})

test('returns null for anything else', () => {
  for (const url of [null, '', 'https://example.com/500.jpg', 'http://media.guim.co.uk/a/500.jpg', 'https://media.guim.co.uk/a/1000.jpg']) {
    assert.equal(guardianSrcSet(url), null)
  }
})
