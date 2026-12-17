// Run with `npm test -w client`.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { stationQuery, streamSources, stationMeta, searchStations, countClick } from './radio.js'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

const station = {
  id: '9617a958-0601-11e8-ae97-52543be04c81',
  name: 'Example FM',
  streamUrl: 'https://stream.example.com/live',
  streamUpgraded: false,
  proxyStreamUrl: null,
  countryCode: 'AU',
  tags: ['jazz', 'smooth jazz'],
  codec: 'MP3',
  bitrate: 128,
  hls: false,
}

test('stationQuery sends only the filters that are set, trimmed', () => {
  assert.equal(stationQuery({}), '')
  assert.equal(stationQuery({ q: '  ', tag: '' }), '')
  assert.equal(stationQuery({ q: ' abc jazz ', tag: 'news' }), '?q=abc+jazz&tag=news')
})

test('streamSources tries the https stream first, then the proxy', () => {
  assert.deepEqual(streamSources(station), ['https://stream.example.com/live'])
  assert.deepEqual(
    streamSources({ ...station, streamUpgraded: true, proxyStreamUrl: '/api/radio/stream/x' }),
    ['https://stream.example.com/live', '/api/radio/stream/x'],
  )
  assert.deepEqual(streamSources({ ...station, streamUrl: null, proxyStreamUrl: '/api/radio/stream/x' }), ['/api/radio/stream/x'])
})

test('stationMeta joins the details the station has', () => {
  assert.equal(stationMeta(station), 'AU | jazz, smooth jazz | MP3, 128 kbps')
  assert.equal(stationMeta({ ...station, countryCode: null, tags: [], bitrate: null }), 'MP3')
  assert.equal(stationMeta({ ...station, countryCode: null, tags: [], codec: null, bitrate: null }), '')
})

test('searchStations returns the items and throws with the status on failure', async () => {
  let asked
  globalThis.fetch = async (url) => {
    asked = url
    return { ok: true, status: 200, json: async () => ({ source: {}, items: [station] }) }
  }
  assert.deepEqual(await searchStations({ tag: 'jazz' }), [station])
  assert.equal(asked, '/api/radio/stations?tag=jazz')

  globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) })
  await assert.rejects(searchStations({}), /HTTP 503/)
})

test('countClick posts once and never throws', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push([url, options.method])
    throw new Error('offline')
  }
  await countClick(station.id)
  assert.deepEqual(calls, [[`/api/radio/stations/${station.id}/click`, 'POST']])
})
