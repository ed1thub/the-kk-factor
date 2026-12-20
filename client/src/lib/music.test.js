// Run with `npm test -w client`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatTime, shuffled } from './music.js'

test('formatTime shows minutes and seconds, and 0:00 for an unknown length', () => {
  assert.equal(formatTime(0), '0:00')
  assert.equal(formatTime(42.9), '0:42')
  assert.equal(formatTime(205), '3:25')
  assert.equal(formatTime(NaN), '0:00')
  assert.equal(formatTime(Infinity), '0:00')
})

test('shuffled keeps the current track first, loses nothing and leaves the input alone', () => {
  const tracks = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
  const ids = (list) => list.map((track) => track.id)
  for (let i = 0; i < 50; i += 1) {
    const mixed = shuffled(tracks, tracks[1])
    assert.equal(mixed[0], tracks[1])
    assert.deepEqual(ids(mixed).sort(), ['a', 'b', 'c', 'd'])
  }
  assert.deepEqual(ids(tracks), ['a', 'b', 'c', 'd'])
})
