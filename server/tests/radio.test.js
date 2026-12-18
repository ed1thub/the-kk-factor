const request = require('supertest')
const crypto = require('node:crypto')

const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const Station = require('../src/models/Station')
const radioBrowser = require('../src/services/radioBrowserClient')
const { resetClickLog } = require('../src/controllers/radioController')
const { generateAccessToken } = require('../src/utils/tokens')

// Tests for the radio station API (T2.01): the Radio Browser client, the public station
// endpoints and the Admin featured list. Radio Browser, DNS and MongoDB are replaced by
// Jest mocks, so no test calls the real directory or needs a database.

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const ORIGIN = env.clientOrigins[0]
const UUID = '96062a7b-0601-11e8-ae97-52543be04c81'
const OTHER_UUID = '9617a958-0601-11e8-ae97-52543be04c81'
const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'

// One station as Radio Browser returns it (field names from the Radio Browser API docs).
function rawStation(overrides = {}) {
  return {
    stationuuid: UUID,
    name: '  Example FM  ',
    url: 'https://stream.example.com/live.pls',
    url_resolved: 'https://stream.example.com/live',
    homepage: 'https://example.com/',
    favicon: 'https://example.com/logo.png',
    tags: 'Jazz,smooth jazz, ,jazz',
    countrycode: 'AU',
    codec: 'MP3',
    bitrate: 128,
    hls: 0,
    lastcheckok: 1,
    ...overrides,
  }
}

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function signIn(role) {
  jest.spyOn(RefreshSession, 'exists').mockResolvedValue({ _id: sessionId })
  jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, role })
  return `accessToken=${generateAccessToken(userId, sessionId)}`
}

beforeEach(() => {
  radioBrowser.clearCaches()
  resetClickLog()
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('Radio Browser client: stream address (HTTPS only)', () => {
  test('keeps an https stream as it is', () => {
    expect(radioBrowser.playableStream('https://stream.example.com:8443/live', false)).toEqual({
      streamUrl: 'https://stream.example.com:8443/live',
      streamUpgraded: false,
    })
  })

  test('rewrites an http stream on the default port to https and marks it upgraded', () => {
    expect(radioBrowser.playableStream('http://stream.example.com/live', false)).toEqual({
      streamUrl: 'https://stream.example.com/live',
      streamUpgraded: true,
    })
  })

  test.each([
    ['an IP address host', 'http://203.0.113.7/live'],
    ['an IPv6 host', 'http://[2001:db8::1]/live'],
    ['a non-standard port', 'http://stream.example.com:3690/live'],
  ])('gives %s no https address, so it plays only through the proxy (T2.03)', (_label, url) => {
    expect(radioBrowser.playableStream(url, false)).toEqual({ streamUrl: null, streamUpgraded: false })
  })

  test.each([
    ['an http HLS stream', 'http://stream.example.com/live.m3u8', true],
    ['another scheme', 'ftp://stream.example.com/live'],
    ['credentials in the address', 'https://user:pass@stream.example.com/live'],
    ['an invalid address', 'not a url'],
    ['a missing address', undefined],
  ])('leaves out %s', (_label, url, hls = false) => {
    expect(radioBrowser.playableStream(url, hls)).toBeNull()
  })
})

describe('Radio Browser client: mapping', () => {
  test('keeps only the fields the site needs, cleaned', () => {
    expect(radioBrowser.mapStation(rawStation())).toEqual({
      radioBrowserUuid: UUID,
      name: 'Example FM',
      streamUrl: 'https://stream.example.com/live',
      streamUpgraded: false,
      homepage: 'https://example.com/',
      favicon: 'https://example.com/logo.png',
      countryCode: 'AU',
      tags: ['jazz', 'smooth jazz'],
      codec: 'MP3',
      bitrate: 128,
      hls: false,
      lastCheckOk: true,
    })
  })

  test('drops an http logo, an unsafe homepage and a bad country code', () => {
    const station = radioBrowser.mapStation(
      rawStation({ favicon: 'http://example.com/logo.png', homepage: 'javascript:alert(1)', countrycode: 'Australia' }),
    )
    expect(station.favicon).toBeNull()
    expect(station.homepage).toBeNull()
    expect(station.countryCode).toBeNull()
  })

  test('falls back to url when url_resolved is empty', () => {
    const station = radioBrowser.mapStation(rawStation({ url_resolved: '', url: 'https://stream.example.com/fallback' }))
    expect(station.streamUrl).toBe('https://stream.example.com/fallback')
  })

  test.each([
    ['no stream the site can play', { url_resolved: 'http://203.0.113.7/live.m3u8', url: '', hls: 1 }],
    ['an invalid UUID', { stationuuid: '123' }],
    ['no name', { name: '   ' }],
  ])('returns null for %s', (_label, overrides) => {
    expect(radioBrowser.mapStation(rawStation(overrides))).toBeNull()
  })
})

describe('Radio Browser client: servers and requests', () => {
  function makeClient(fetchImpl, srv = async () => [{ name: 'de1.api.radio-browser.info' }, { name: 'nl1.api.radio-browser.info' }]) {
    return radioBrowser.createClient({ fetchImpl, resolveSrv: srv, random: () => 0 })
  }

  test('searches with the KK Factor User-Agent, hidebroken and click order (T1.16 recommendation)', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse([rawStation()]))
    const client = makeClient(fetchImpl)

    const items = await client.searchStations({ q: 'jazz', tag: 'smooth jazz', country: 'AU', limit: 20, offset: 0 })

    expect(items).toHaveLength(1)
    const [url, options] = fetchImpl.mock.calls[0]
    const parsed = new URL(url)
    expect(parsed.protocol).toBe('https:')
    expect(parsed.hostname).toMatch(/\.api\.radio-browser\.info$/)
    expect(parsed.pathname).toBe('/json/stations/search')
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      name: 'jazz',
      tag: 'smooth jazz',
      countrycode: 'AU',
      hidebroken: 'true',
      order: 'clickcount',
      reverse: 'true',
      limit: '20',
      offset: '0',
    })
    expect(options.headers['User-Agent']).toBe(radioBrowser.USER_AGENT)
  })

  test('leaves out stations the site cannot play over HTTPS', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(
      jsonResponse([rawStation(), rawStation({ stationuuid: OTHER_UUID, url_resolved: 'http://203.0.113.7/live.m3u8', url: '', hls: 1 })]),
    )
    const items = await makeClient(fetchImpl).searchStations({ limit: 20, offset: 0 })
    expect(items.map((item) => item.radioBrowserUuid)).toEqual([UUID])
  })

  test('moves to the next server when one fails', async () => {
    const fetchImpl = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(jsonResponse([], 502))
      .mockResolvedValueOnce(jsonResponse([rawStation()]))
    const srv = async () => [
      { name: 'de1.api.radio-browser.info' },
      { name: 'nl1.api.radio-browser.info' },
      { name: 'at1.api.radio-browser.info' },
    ]

    const items = await makeClient(fetchImpl, srv).searchStations({ limit: 20, offset: 0 })

    expect(items).toHaveLength(1)
    const hosts = fetchImpl.mock.calls.map(([url]) => new URL(url).hostname)
    expect(new Set(hosts).size).toBe(3)
  })

  test('tries the server that answered last first, and drops it once it fails', async () => {
    const srv = async () => [
      { name: 'de1.api.radio-browser.info' },
      { name: 'nl1.api.radio-browser.info' },
      { name: 'at1.api.radio-browser.info' },
    ]
    const fetchImpl = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed')) // first search: first host down
      .mockResolvedValueOnce(jsonResponse([rawStation()])) // second host answers
      .mockResolvedValueOnce(jsonResponse([rawStation()])) // next search goes straight to it
      .mockRejectedValueOnce(new TypeError('fetch failed')) // then it fails
      .mockResolvedValueOnce(jsonResponse([rawStation()]))
      .mockResolvedValueOnce(jsonResponse([rawStation()]))
    const client = makeClient(fetchImpl, srv)
    const host = (i) => new URL(fetchImpl.mock.calls[i][0]).hostname

    await client.searchStations({ q: 'a', limit: 20, offset: 0 })
    await client.searchStations({ q: 'b', limit: 20, offset: 0 })
    expect(host(2)).toBe(host(1))

    await client.searchStations({ q: 'c', limit: 20, offset: 0 })
    expect(host(3)).toBe(host(1))
    await client.searchStations({ q: 'd', limit: 20, offset: 0 })
    expect(host(5)).toBe(host(4)) // the host that rescued search c is now the one tried first
  })

  test('moves on when a server sends headers but its body times out, and does not prefer it', async () => {
    const stalled = { ok: true, status: 200, json: async () => { throw Object.assign(new Error('aborted'), { name: 'TimeoutError' }) } }
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(stalled)
      .mockResolvedValueOnce(jsonResponse([rawStation()]))
      .mockResolvedValueOnce(jsonResponse([rawStation()]))
    const client = makeClient(fetchImpl)
    const host = (i) => new URL(fetchImpl.mock.calls[i][0]).hostname

    expect(await client.searchStations({ q: 'a', limit: 20, offset: 0 })).toHaveLength(1)
    expect(host(1)).not.toBe(host(0))
    await client.searchStations({ q: 'b', limit: 20, offset: 0 })
    expect(host(2)).toBe(host(1)) // the server that answered in full, not the stalled one
  })

  test('throws RadioBrowserError when every server fails', async () => {
    const fetchImpl = jest.fn().mockRejectedValue(new TypeError('fetch failed'))
    await expect(makeClient(fetchImpl).searchStations({ limit: 20, offset: 0 })).rejects.toBeInstanceOf(
      radioBrowser.RadioBrowserError,
    )
  })

  test('uses all.api.radio-browser.info when the DNS lookup fails', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse([]))
    const srv = async () => {
      throw new Error('ENOTFOUND')
    }
    await makeClient(fetchImpl, srv).searchStations({ limit: 20, offset: 0 })
    expect(new URL(fetchImpl.mock.calls[0][0]).hostname).toBe('all.api.radio-browser.info')
  })

  test('ignores DNS answers outside radio-browser.info', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse([]))
    const srv = async () => [{ name: 'evil.example.com' }]
    await makeClient(fetchImpl, srv).searchStations({ limit: 20, offset: 0 })
    expect(new URL(fetchImpl.mock.calls[0][0]).hostname).toBe('all.api.radio-browser.info')
  })

  test('caches a search briefly, so a repeat does not call Radio Browser again', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse([rawStation()]))
    const client = makeClient(fetchImpl)
    await client.searchStations({ q: 'jazz', limit: 20, offset: 0 })
    await client.searchStations({ q: 'jazz', limit: 20, offset: 0 })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  test('looks up one station by UUID', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse([rawStation()]))
    const station = await makeClient(fetchImpl).getStation(UUID)
    const parsed = new URL(fetchImpl.mock.calls[0][0])
    expect(parsed.pathname).toBe('/json/stations/byuuid')
    expect(parsed.searchParams.get('uuids')).toBe(UUID)
    expect(station.raw.stationuuid).toBe(UUID)
  })

  test('returns null for an unknown UUID', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse([]))
    await expect(makeClient(fetchImpl).getStation(UUID)).resolves.toBeNull()
  })

  test('remembers the stations a search returned, for click checks', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse([rawStation()]))
    const client = makeClient(fetchImpl)
    expect(client.wasSeen(UUID)).toBe(false)
    await client.searchStations({ limit: 20, offset: 0 })
    expect(client.wasSeen(UUID)).toBe(true)
    expect(client.wasSeen(OTHER_UUID)).toBe(false)
    expect(client.wasSeen('not-a-uuid')).toBe(false)
  })

  test('sends the click to /json/url/<uuid>', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(jsonResponse({ ok: true }))
    await makeClient(fetchImpl).countClick(UUID)
    expect(new URL(fetchImpl.mock.calls[0][0]).pathname).toBe(`/json/url/${UUID}`)
  })
})

describe('GET /api/radio/stations', () => {
  test('returns stations from the directory with the source credit', async () => {
    jest.spyOn(radioBrowser, 'searchStations').mockResolvedValue([radioBrowser.mapStation(rawStation())])

    const res = await request(app).get('/api/radio/stations?q=jazz&country=au&limit=5')

    expect(res.status).toBe(200)
    expect(radioBrowser.searchStations).toHaveBeenCalledWith({ q: 'jazz', tag: undefined, country: 'AU', limit: 5, offset: 0 })
    expect(res.body.source).toEqual({ name: 'Radio Browser', url: 'https://www.radio-browser.info' })
    expect(res.body.items).toEqual([
      {
        id: UUID,
        name: 'Example FM',
        streamUrl: 'https://stream.example.com/live',
        streamUpgraded: false,
        proxyStreamUrl: null,
        homepage: 'https://example.com/',
        favicon: 'https://example.com/logo.png',
        countryCode: 'AU',
        tags: ['jazz', 'smooth jazz'],
        codec: 'MP3',
        bitrate: 128,
        hls: false,
        lastCheckOk: true,
      },
    ])
  })

  test('uses the defaults: limit 20, offset 0', async () => {
    jest.spyOn(radioBrowser, 'searchStations').mockResolvedValue([])
    const res = await request(app).get('/api/radio/stations')
    expect(res.status).toBe(200)
    expect(radioBrowser.searchStations).toHaveBeenCalledWith({ q: undefined, tag: undefined, country: undefined, limit: 20, offset: 0 })
  })

  test.each([
    ['limit 0', 'limit=0'],
    ['limit above 50', 'limit=51'],
    ['a negative offset', 'offset=-1'],
    ['offset above 1000', 'offset=1001'],
    ['a three-letter country', 'country=AUS'],
    ['a repeated q', 'q=a&q=b'],
    ['a q over 100 characters', `q=${'a'.repeat(101)}`],
    ['a tag over 50 characters', `tag=${'a'.repeat(51)}`],
    ['a control character in q', 'q=a%00b'],
  ])('rejects %s with 400', async (_label, query) => {
    jest.spyOn(radioBrowser, 'searchStations')
    const res = await request(app).get(`/api/radio/stations?${query}`)
    expect(res.status).toBe(400)
    expect(radioBrowser.searchStations).not.toHaveBeenCalled()
  })

  test('answers 503 when Radio Browser is unavailable', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    jest.spyOn(radioBrowser, 'searchStations').mockRejectedValue(new radioBrowser.RadioBrowserError('all servers failed'))
    const res = await request(app).get('/api/radio/stations')
    expect(res.status).toBe(503)
    expect(res.body.error).toBe('The radio directory is not available right now')
  })
})

describe('GET /api/radio/stations/featured', () => {
  test('returns the Admin featured list in order, with no login', async () => {
    const sort = jest.fn().mockReturnThis()
    const limit = jest.fn().mockReturnThis()
    const lean = jest.fn().mockResolvedValue([
      {
        _id: 'x',
        ...radioBrowser.mapStation(rawStation()),
        featuredOrder: 1,
        addedBy: userId,
      },
    ])
    jest.spyOn(Station, 'find').mockReturnValue({ sort, limit, lean })

    const res = await request(app).get('/api/radio/stations/featured')

    expect(res.status).toBe(200)
    expect(sort).toHaveBeenCalledWith({ featuredOrder: 1, name: 1 })
    expect(res.body.items[0]).toMatchObject({ id: UUID, name: 'Example FM', featuredOrder: 1 })
    expect(res.body.items[0]).not.toHaveProperty('addedBy')
    expect(res.body.items[0]).not.toHaveProperty('_id')
  })
})

describe('POST /api/radio/stations/:id/click', () => {
  // Most tests use a station a recent search returned.
  beforeEach(() => {
    jest.spyOn(radioBrowser, 'wasSeen').mockReturnValue(true)
  })

  test('counts the click with Radio Browser and answers 204', async () => {
    jest.spyOn(radioBrowser, 'countClick').mockResolvedValue()
    const res = await request(app).post(`/api/radio/stations/${UUID}/click`).set('Origin', ORIGIN)
    expect(res.status).toBe(204)
    expect(radioBrowser.countClick).toHaveBeenCalledWith(UUID)
  })

  test('sends one click per station per day, because Radio Browser counts one per IP per day', async () => {
    jest.spyOn(radioBrowser, 'countClick').mockResolvedValue()
    await request(app).post(`/api/radio/stations/${UUID}/click`).set('Origin', ORIGIN)
    await request(app).post(`/api/radio/stations/${UUID}/click`).set('Origin', ORIGIN)
    expect(radioBrowser.countClick).toHaveBeenCalledTimes(1)
  })

  test('still answers 204 when Radio Browser fails, so playback is never held up', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    jest.spyOn(radioBrowser, 'countClick').mockRejectedValue(new radioBrowser.RadioBrowserError('down'))
    const res = await request(app).post(`/api/radio/stations/${UUID}/click`).set('Origin', ORIGIN)
    expect(res.status).toBe(204)
  })

  test('counts a featured station that no search has returned', async () => {
    radioBrowser.wasSeen.mockReturnValue(false)
    jest.spyOn(Station, 'exists').mockResolvedValue({ _id: 'x' })
    jest.spyOn(radioBrowser, 'countClick').mockResolvedValue()
    const res = await request(app).post(`/api/radio/stations/${UUID}/click`).set('Origin', ORIGIN)
    expect(res.status).toBe(204)
    expect(radioBrowser.countClick).toHaveBeenCalledWith(UUID)
  })

  test('sends nothing for a station the site never showed, so made-up IDs cost no requests', async () => {
    radioBrowser.wasSeen.mockReturnValue(false)
    jest.spyOn(Station, 'exists').mockResolvedValue(null)
    jest.spyOn(radioBrowser, 'countClick')
    const res = await request(app).post(`/api/radio/stations/${UUID}/click`).set('Origin', ORIGIN)
    expect(res.status).toBe(204)
    expect(radioBrowser.countClick).not.toHaveBeenCalled()
  })

  test('two clicks arriving together send one click (slot reserved before the lookup)', async () => {
    radioBrowser.wasSeen.mockReturnValue(false)
    // A slow database lookup, so both requests are in flight at once.
    jest.spyOn(Station, 'exists').mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve({ _id: 'x' }), 50)))
    jest.spyOn(radioBrowser, 'countClick').mockResolvedValue()
    const [first, second] = await Promise.all([
      request(app).post(`/api/radio/stations/${UUID}/click`).set('Origin', ORIGIN),
      request(app).post(`/api/radio/stations/${UUID}/click`).set('Origin', ORIGIN),
    ])
    expect([first.status, second.status]).toEqual([204, 204])
    expect(radioBrowser.countClick).toHaveBeenCalledTimes(1)
  })

  test('a failed lookup gives the slot back, so a later click is still sent', async () => {
    radioBrowser.wasSeen.mockReturnValue(false)
    jest.spyOn(console, 'error').mockImplementation(() => {})
    jest.spyOn(Station, 'exists').mockRejectedValueOnce(new Error('db down')).mockResolvedValue({ _id: 'x' })
    jest.spyOn(radioBrowser, 'countClick').mockResolvedValue()
    const failed = await request(app).post(`/api/radio/stations/${UUID}/click`).set('Origin', ORIGIN)
    expect(failed.status).toBe(500)
    const res = await request(app).post(`/api/radio/stations/${UUID}/click`).set('Origin', ORIGIN)
    expect(res.status).toBe(204)
    expect(radioBrowser.countClick).toHaveBeenCalledTimes(1)
  })

  test('an ignored unknown station does not block a later real click', async () => {
    radioBrowser.wasSeen.mockReturnValueOnce(false).mockReturnValue(true)
    jest.spyOn(Station, 'exists').mockResolvedValue(null)
    jest.spyOn(radioBrowser, 'countClick').mockResolvedValue()
    await request(app).post(`/api/radio/stations/${UUID}/click`).set('Origin', ORIGIN)
    await request(app).post(`/api/radio/stations/${UUID}/click`).set('Origin', ORIGIN)
    expect(radioBrowser.countClick).toHaveBeenCalledTimes(1)
  })

  test('rejects an invalid station ID with 400', async () => {
    jest.spyOn(radioBrowser, 'countClick')
    const res = await request(app).post('/api/radio/stations/not-a-uuid/click').set('Origin', ORIGIN)
    expect(res.status).toBe(400)
    expect(radioBrowser.countClick).not.toHaveBeenCalled()
  })

  test('rejects a request with no trusted Origin with 403', async () => {
    const res = await request(app).post(`/api/radio/stations/${UUID}/click`)
    expect(res.status).toBe(403)
  })
})

describe('POST /api/admin/radio/stations (featured list)', () => {
  const endpoint = '/api/admin/radio/stations'

  test('lets an Admin add a station by its Radio Browser UUID', async () => {
    const cookie = signIn('admin')
    jest.spyOn(Station, 'exists').mockResolvedValue(null)
    jest.spyOn(radioBrowser, 'getStation').mockResolvedValue({ raw: rawStation() })
    jest.spyOn(Station, 'create').mockImplementation(async (doc) => ({ _id: 'x', ...doc }))

    const res = await request(app)
      .post(endpoint)
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .send({ radioBrowserUuid: UUID, featuredOrder: 3 })

    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ id: UUID, name: 'Example FM', featuredOrder: 3, streamUrl: 'https://stream.example.com/live' })
    expect(Station.create).toHaveBeenCalledWith(expect.objectContaining({ radioBrowserUuid: UUID, addedBy: userId, featuredOrder: 3 }))
  })

  test('puts a station with no featuredOrder at the end of the list', async () => {
    const cookie = signIn('admin')
    jest.spyOn(Station, 'exists').mockResolvedValue(null)
    jest.spyOn(radioBrowser, 'getStation').mockResolvedValue({ raw: rawStation() })
    const lean = jest.fn().mockResolvedValue({ featuredOrder: 4 })
    const select = jest.fn().mockReturnValue({ lean })
    const sort = jest.fn().mockReturnValue({ select })
    jest.spyOn(Station, 'findOne').mockReturnValue({ sort })
    jest.spyOn(Station, 'create').mockImplementation(async (doc) => ({ _id: 'x', ...doc }))

    const res = await request(app).post(endpoint).set('Origin', ORIGIN).set('Cookie', cookie).send({ radioBrowserUuid: UUID })

    expect(res.status).toBe(201)
    expect(res.body.featuredOrder).toBe(5)
  })

  test('answers 409 when the station is already featured', async () => {
    const cookie = signIn('admin')
    jest.spyOn(Station, 'exists').mockResolvedValue({ _id: 'x' })
    jest.spyOn(radioBrowser, 'getStation')
    const res = await request(app).post(endpoint).set('Origin', ORIGIN).set('Cookie', cookie).send({ radioBrowserUuid: UUID })
    expect(res.status).toBe(409)
    expect(radioBrowser.getStation).not.toHaveBeenCalled()
  })

  test('answers 404 when Radio Browser has no such station', async () => {
    const cookie = signIn('admin')
    jest.spyOn(Station, 'exists').mockResolvedValue(null)
    jest.spyOn(radioBrowser, 'getStation').mockResolvedValue(null)
    const res = await request(app).post(endpoint).set('Origin', ORIGIN).set('Cookie', cookie).send({ radioBrowserUuid: UUID })
    expect(res.status).toBe(404)
  })

  test('answers 400 when the station has no stream the site can play over HTTPS', async () => {
    const cookie = signIn('admin')
    jest.spyOn(Station, 'exists').mockResolvedValue(null)
    jest.spyOn(radioBrowser, 'getStation').mockResolvedValue({ raw: rawStation({ url_resolved: 'http://203.0.113.7/live.m3u8', url: '', hls: 1 }) })
    jest.spyOn(Station, 'create')
    const res = await request(app).post(endpoint).set('Origin', ORIGIN).set('Cookie', cookie).send({ radioBrowserUuid: UUID })
    expect(res.status).toBe(400)
    expect(Station.create).not.toHaveBeenCalled()
  })

  test('answers 503 when Radio Browser is unavailable', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    const cookie = signIn('admin')
    jest.spyOn(Station, 'exists').mockResolvedValue(null)
    jest.spyOn(radioBrowser, 'getStation').mockRejectedValue(new radioBrowser.RadioBrowserError('down'))
    const res = await request(app).post(endpoint).set('Origin', ORIGIN).set('Cookie', cookie).send({ radioBrowserUuid: UUID })
    expect(res.status).toBe(503)
  })

  test.each([
    ['a missing UUID', {}],
    ['an invalid UUID', { radioBrowserUuid: 'abc' }],
    ['a negative featuredOrder', { radioBrowserUuid: UUID, featuredOrder: -1 }],
    ['a fractional featuredOrder', { radioBrowserUuid: UUID, featuredOrder: 1.5 }],
    ['an unknown field', { radioBrowserUuid: UUID, addedBy: userId }],
  ])('rejects %s with 400', async (_label, body) => {
    const cookie = signIn('admin')
    const res = await request(app).post(endpoint).set('Origin', ORIGIN).set('Cookie', cookie).send(body)
    expect(res.status).toBe(400)
  })

  test.each(['editor', 'reader'])('refuses an %s with 403', async (role) => {
    const cookie = signIn(role)
    const res = await request(app).post(endpoint).set('Origin', ORIGIN).set('Cookie', cookie).send({ radioBrowserUuid: UUID })
    expect(res.status).toBe(403)
  })

  test('refuses a visitor with no login with 401', async () => {
    const res = await request(app).post(endpoint).set('Origin', ORIGIN).send({ radioBrowserUuid: UUID })
    expect(res.status).toBe(401)
  })

  test('refuses a request with no trusted Origin with 403', async () => {
    const cookie = signIn('admin')
    const res = await request(app).post(endpoint).set('Cookie', cookie).send({ radioBrowserUuid: UUID })
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('Forbidden origin')
  })
})

describe('DELETE /api/admin/radio/stations/:id', () => {
  const endpoint = `/api/admin/radio/stations/${UUID}`

  test('lets an Admin remove a featured station', async () => {
    const cookie = signIn('admin')
    jest.spyOn(Station, 'findOneAndDelete').mockResolvedValue({ _id: 'x' })
    const res = await request(app).delete(endpoint).set('Origin', ORIGIN).set('Cookie', cookie)
    expect(res.status).toBe(204)
    expect(Station.findOneAndDelete).toHaveBeenCalledWith({ radioBrowserUuid: UUID })
  })

  test('answers 404 when the station is not featured', async () => {
    const cookie = signIn('admin')
    jest.spyOn(Station, 'findOneAndDelete').mockResolvedValue(null)
    const res = await request(app).delete(endpoint).set('Origin', ORIGIN).set('Cookie', cookie)
    expect(res.status).toBe(404)
  })

  test('rejects an invalid station ID with 400', async () => {
    const cookie = signIn('admin')
    const res = await request(app).delete('/api/admin/radio/stations/abc').set('Origin', ORIGIN).set('Cookie', cookie)
    expect(res.status).toBe(400)
  })

  test.each(['editor', 'reader'])('refuses an %s with 403', async (role) => {
    const cookie = signIn(role)
    const res = await request(app).delete(endpoint).set('Origin', ORIGIN).set('Cookie', cookie)
    expect(res.status).toBe(403)
  })

  test('refuses a visitor with no login with 401', async () => {
    const res = await request(app).delete(endpoint).set('Origin', ORIGIN)
    expect(res.status).toBe(401)
  })
})

describe('Station model', () => {
  test('requires the fields in the data model', async () => {
    const err = await new Station({}).validate().catch((e) => e)
    for (const field of ['radioBrowserUuid', 'name', 'addedBy']) {
      expect(err.errors[field]).toBeDefined()
    }
  })

  test('accepts only an https stream address', async () => {
    const station = new Station({ ...radioBrowser.mapStation(rawStation()), streamUrl: 'http://stream.example.com/live', addedBy: userId })
    const err = await station.validate().catch((e) => e)
    expect(err.errors.streamUrl).toBeDefined()
  })

  test('a mapped station with an Admin is valid', async () => {
    const station = new Station({ ...radioBrowser.mapStation(rawStation()), featuredOrder: 1, addedBy: userId })
    await expect(station.validate()).resolves.toBeUndefined()
  })
})
