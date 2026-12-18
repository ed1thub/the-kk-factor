const request = require('supertest')

const app = require('../src/app')
const Station = require('../src/models/Station')
const radioBrowser = require('../src/services/radioBrowserClient')
const nowPlaying = require('../src/services/nowPlaying')
const { resetRateLimits } = require('../src/middleware/rateLimit')

// Tests for GET /api/radio/stations/:id/now-playing (T2.02). The title reader is replaced
// by a mock; its own behaviour is tested in nowPlaying.test.js.

const UUID = '96062a7b-0601-11e8-ae97-52543be04c81'
const endpoint = `/api/radio/stations/${UUID}/now-playing`

describe('GET /api/radio/stations/:id/now-playing', () => {
  beforeEach(() => {
    resetRateLimits()
    jest.spyOn(radioBrowser, 'wasSeen').mockReturnValue(true)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  test('answers the title of a known station with a short cache header', async () => {
    jest.spyOn(nowPlaying, 'getNowPlaying').mockResolvedValue({ title: 'A - B' })

    const res = await request(app).get(endpoint)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ title: 'A - B' })
    expect(res.headers['cache-control']).toBe('public, max-age=15')
    expect(nowPlaying.getNowPlaying).toHaveBeenCalledWith(UUID)
  })

  test('answers a null title when the station sends none', async () => {
    jest.spyOn(nowPlaying, 'getNowPlaying').mockResolvedValue({ title: null })

    const res = await request(app).get(endpoint)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ title: null })
  })

  test('answers 404 for an unknown station without reading anything', async () => {
    radioBrowser.wasSeen.mockReturnValue(false)
    jest.spyOn(Station, 'exists').mockResolvedValue(null)
    jest.spyOn(nowPlaying, 'getNowPlaying')

    const res = await request(app).get(endpoint)

    expect(res.status).toBe(404)
    expect(nowPlaying.getNowPlaying).not.toHaveBeenCalled()
  })

  test('answers 400 for an invalid station id', async () => {
    jest.spyOn(nowPlaying, 'getNowPlaying')

    const res = await request(app).get('/api/radio/stations/not-a-uuid/now-playing')

    expect(res.status).toBe(400)
    expect(nowPlaying.getNowPlaying).not.toHaveBeenCalled()
  })

  test('answers 503 with Retry-After when too many reads are running', async () => {
    jest.spyOn(nowPlaying, 'getNowPlaying').mockRejectedValue(new nowPlaying.NowPlayingBusyError())

    const res = await request(app).get(endpoint)

    expect(res.status).toBe(503)
    expect(res.headers['retry-after']).toBe('15')
    expect(res.headers['cache-control']).toBeUndefined() // a busy answer must not be cached
    expect(typeof res.body.error).toBe('string')
  })

  test('answers 429 on the 31st request in a minute from one address', async () => {
    jest.spyOn(nowPlaying, 'getNowPlaying').mockResolvedValue({ title: null })

    for (let i = 0; i < 30; i += 1) {
      expect((await request(app).get(endpoint)).status).toBe(200)
    }
    const res = await request(app).get(endpoint)

    expect(res.status).toBe(429)
  })

  test('the body has exactly the keys of the NowPlaying schema', async () => {
    jest.spyOn(nowPlaying, 'getNowPlaying').mockResolvedValue({ title: 'A - B', extra: 'x' })

    const res = await request(app).get(endpoint)

    expect(Object.keys(res.body)).toEqual(['title'])
  })
})
