// Run with `npm test -w client`.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  stationQuery,
  streamSources,
  stationMeta,
  searchStations,
  countClick,
  REGIONS,
  GENRES,
  loadRegion,
  getNowPlaying,
  pickHero,
  tileColour,
  tagLine,
} from './radio.js'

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
  assert.equal(stationQuery({ q: 'jazz', tag: 'news', country: 'AU', limit: 30 }), '?q=jazz&tag=news&country=AU&limit=30')
  assert.equal(stationQuery({ country: 'AU', limit: undefined }), '?country=AU')
  assert.equal(stationQuery({ tag: ' news ' }), '?tag=news')
  assert.equal(stationQuery({ tag: '   ' }), '')
})

test('getNowPlaying accepts only a non-empty text title', async () => {
  for (const title of [null, 42, '', '   ']) {
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ title }) })
    assert.equal(await getNowPlaying(station.id), null, `title ${JSON.stringify(title)}`)
  }
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ title: ' A - B ' }) })
  assert.equal(await getNowPlaying(station.id), 'A - B')
})

test('loadRegion treats a response without items as no stations', async () => {
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) })
  assert.deepEqual(await loadRegion(REGIONS[0], {}), [])
  assert.deepEqual(await loadRegion(REGIONS[2], {}), [])
})

test('pickHero handles an empty list and a single station', () => {
  assert.deepEqual(pickHero([]), { hero: undefined, side: [], rest: [] })
  const only = pickHero([station])
  assert.equal(only.hero, station)
  assert.deepEqual(only.side, [])
  assert.deepEqual(only.rest, [])
})

test('REGIONS and GENRES list the radio page choices', () => {
  assert.deepEqual(REGIONS, [
    { key: 'au', label: 'Australia', country: 'AU' },
    { key: 'us', label: 'US', country: 'US' },
    { key: 'world', label: 'World', country: null },
  ])
  assert.deepEqual(GENRES, ['Pop', 'News', 'Jazz', 'Rock', 'Talk', 'Classical'])
})

test('loadRegion asks for the country with a limit of 30', async () => {
  let asked
  globalThis.fetch = async (url) => {
    asked = url
    return { ok: true, status: 200, json: async () => ({ items: [station] }) }
  }
  assert.deepEqual(await loadRegion(REGIONS[0], { tag: 'jazz' }), [station])
  assert.equal(asked, '/api/radio/stations?tag=jazz&country=AU&limit=30')
})

test('loadRegion for World drops AU and US stations and keeps 30', async () => {
  const items = [
    ...Array.from({ length: 15 }, (_, i) => ({ ...station, id: `au-${i}`, countryCode: i % 2 ? 'AU' : 'US' })),
    ...Array.from({ length: 25 }, (_, i) => ({ ...station, id: `w-${i}`, countryCode: 'DE' })),
  ]
  let asked
  globalThis.fetch = async (url) => {
    asked = url
    return { ok: true, status: 200, json: async () => ({ items }) }
  }
  const result = await loadRegion(REGIONS[2], {})
  assert.equal(asked, '/api/radio/stations?limit=50')
  assert.equal(result.length, 25)
  assert.ok(result.every((s) => s.countryCode !== 'AU' && s.countryCode !== 'US'))

  const many = Array.from({ length: 40 }, (_, i) => ({ ...station, id: `m-${i}`, countryCode: 'DE' }))
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ items: many }) })
  assert.equal((await loadRegion(REGIONS[2], { q: 'rock' })).length, 30)
})

test('getNowPlaying returns the title, null for no title, and undefined when the check fails', async () => {
  let asked
  globalThis.fetch = async (url) => {
    asked = url
    return { ok: true, status: 200, json: async () => ({ title: 'A - B' }) }
  }
  assert.equal(await getNowPlaying(station.id), 'A - B')
  assert.equal(asked, `/api/radio/stations/${station.id}/now-playing`)

  for (const status of [404, 429, 503]) {
    globalThis.fetch = async () => ({ ok: false, status, json: async () => ({}) })
    assert.equal(await getNowPlaying(station.id), undefined)
  }
  globalThis.fetch = async () => {
    throw new Error('offline')
  }
  assert.equal(await getNowPlaying(station.id), undefined)
})

test('pickHero takes the first non-HLS station as hero, then two for the side', () => {
  const st = (id, hls = false) => ({ ...station, id, hls })
  const picked = pickHero([st('A', true), st('B'), st('C', true), st('D'), st('E')])
  assert.equal(picked.hero.id, 'B')
  assert.deepEqual(picked.side.map((s) => s.id), ['A', 'C'])
  assert.deepEqual(picked.rest.map((s) => s.id), ['D', 'E'])

  const allHls = pickHero([st('1', true), st('2', true), st('3', true)])
  assert.equal(allHls.hero.id, '1')
  assert.deepEqual(allHls.side.map((s) => s.id), ['2', '3'])
  assert.deepEqual(allHls.rest, [])
})

test('tileColour is stable, comes from 8 colours and passes AA with white text', () => {
  assert.equal(tileColour('Gold 104.3'), tileColour('Gold 104.3'))

  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  }
  const colours = new Set()
  for (let i = 0; i < 500; i++) {
    const colour = tileColour(`Station ${i}`)
    assert.match(colour, /^#[0-9a-f]{6}$/)
    assert.ok((1.05) / (luminance(colour) + 0.05) >= 4.5, `${colour} fails AA`)
    colours.add(colour)
  }
  assert.equal(colours.size, 8)
})

test('streamSources tries the https stream first, then the proxy', () => {
  assert.deepEqual(streamSources(station), ['https://stream.example.com/live'])
  assert.deepEqual(
    streamSources({ ...station, streamUpgraded: true, proxyStreamUrl: '/api/radio/stream/x' }),
    ['https://stream.example.com/live', '/api/radio/stream/x'],
  )
  assert.deepEqual(streamSources({ ...station, streamUrl: null, proxyStreamUrl: '/api/radio/stream/x' }), ['/api/radio/stream/x'])
})

test('tagLine shows the first tag capitalised, or the country', () => {
  assert.equal(tagLine(station), 'Jazz')
  assert.equal(tagLine({ ...station, tags: [] }), 'AU')
  assert.equal(tagLine({ ...station, tags: [], countryCode: null }), '')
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

test("warmUp ignores stations without a usable address", async () => {
  const { warmUp } = await import("./radio.js");
  assert.doesNotThrow(() => warmUp({}));
  assert.doesNotThrow(() => warmUp({ streamUrl: "not a url" }));
});
