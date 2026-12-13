import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guardianSrcSet } from './images.js'

const base = 'https://media.guim.co.uk/a5c'

test('offers only 500 when the crop is narrower than 1000', () => {
  assert.equal(
    guardianSrcSet(`${base}/87_0_931_745/500.jpg`),
    `${base}/87_0_931_745/500.jpg 500w`,
  )
  assert.equal(
    guardianSrcSet('https://media.guim.co.uk/abc/1_2_300_200/500.jpg'),
    'https://media.guim.co.uk/abc/1_2_300_200/500.jpg 500w',
  )
})

test('offers 500 and 1000 for a 1500 wide crop', () => {
  assert.equal(
    guardianSrcSet(`${base}/0_0_1500_900/500.jpg`),
    `${base}/0_0_1500_900/500.jpg 500w, ${base}/0_0_1500_900/1000.jpg 1000w`,
  )
})

test('offers 500, 1000 and 2000 for a 3000 wide crop', () => {
  assert.equal(
    guardianSrcSet(`${base}/0_0_3000_1800/500.jpg`),
    `${base}/0_0_3000_1800/500.jpg 500w, ${base}/0_0_3000_1800/1000.jpg 1000w, ${base}/0_0_3000_1800/2000.jpg 2000w`,
  )
})

test('offers only 500 when the parent segment is not a crop', () => {
  assert.equal(guardianSrcSet(`${base}/500.jpg`), `${base}/500.jpg 500w`)
  assert.equal(guardianSrcSet(`${base}/master/500.jpg`), `${base}/master/500.jpg 500w`)
})

test('returns null for anything else', () => {
  for (const url of [null, '', 'https://example.com/500.jpg', 'http://media.guim.co.uk/a/500.jpg', 'https://media.guim.co.uk/a/1000.jpg']) {
    assert.equal(guardianSrcSet(url), null)
  }
})
