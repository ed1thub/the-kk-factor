// Run with `npm test -w client`.
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createPlaylist, deletePlaylist, swapped, tracksOf, updatePlaylist } from './playlists.js'

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

test('tracksOf gives the tracks in playlist order, once each, and skips unknown ones', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id }))
  assert.deepEqual(tracksOf({ tracks: ['c', 'gone', 'a', 'c'] }, [a, b, c]), [c, a])
  assert.deepEqual(tracksOf({ tracks: [] }, [a, b, c]), [])
})

test('swapped changes two places, keeps every other ID and leaves the input alone', () => {
  const ids = ['a', 'gone', 'b', 'c']
  assert.deepEqual(swapped(ids, 'a', 'b'), ['b', 'gone', 'a', 'c'])
  assert.deepEqual(ids, ['a', 'gone', 'b', 'c'])
})

test('requests follow the API contract', async () => {
  const sent = []
  globalThis.fetch = async (path, { method, body }) => {
    sent.push([method, path, body])
    return method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ id: '1' })
  }
  assert.deepEqual(await createPlaylist('Mix', ['a']), { id: '1' })
  await updatePlaylist('1', { name: 'New' })
  await deletePlaylist('1')
  assert.deepEqual(sent, [
    ['POST', '/api/playlists', '{"name":"Mix","tracks":["a"]}'],
    ['PATCH', '/api/playlists/1', '{"name":"New"}'],
    ['DELETE', '/api/playlists/1', undefined],
  ])
})

test('a refusal becomes a message for the reader; deleting a deleted playlist is fine', async () => {
  globalThis.fetch = async () => new Response(null, { status: 404 })
  await assert.rejects(updatePlaylist('1', { name: 'New' }), /no longer exists/)
  await deletePlaylist('1')
  globalThis.fetch = async () => { throw new TypeError('offline') }
  await assert.rejects(deletePlaylist('1'), /could not be reached/)
})
