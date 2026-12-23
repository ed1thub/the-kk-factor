const net = require('node:net')
const tls = require('node:tls')
const { PassThrough } = require('node:stream')
const request = require('supertest')

const app = require('../src/app')
const env = require('../src/config/env')
const Station = require('../src/models/Station')
const radioBrowser = require('../src/services/radioBrowserClient')
const streamProxy = require('../src/services/streamProxy')
const { resetStreamCount, MAX_ACTIVE_STREAMS, MAX_STREAMS_PER_ADDRESS } = require('../src/controllers/radioController')
const { resetRateLimits } = require('../src/middleware/rateLimit')

// Tests for the HTTPS stream proxy (T2.03). The stream client is tested against a local
// fake radio server; the endpoint tests replace Radio Browser and the stream client with mocks.

const UUID = '96062a7b-0601-11e8-ae97-52543be04c81'

// A one-connection radio server on 127.0.0.1 that answers with the given head and audio bytes.
function fakeStation(head, audio = '') {
  const server = net.createServer((socket) => {
    socket.once('data', (data) => {
      server.lastRequest = data.toString('latin1')
      socket.write(head + audio)
      setTimeout(() => socket.end(), 20)
    })
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}

// The local server is on a loopback address, which the real check refuses.
const allowLocal = { isAllowedAddress: () => true, lookup: async () => [{ address: '127.0.0.1' }] }

function readAll(stream) {
  return new Promise((resolve, reject) => {
    const chunks = []
    stream.on('data', (chunk) => chunks.push(chunk))
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('latin1')))
    stream.on('error', reject)
    stream.resume()
  })
}

describe('Stream client (T2.03)', () => {
  let server
  afterEach(() => server?.close())

  test('relays an Icecast stream (HTTP/1.0 200) without the headers', async () => {
    server = await fakeStation('HTTP/1.0 200 OK\r\nContent-Type: audio/mpeg\r\nicy-name: Test\r\n\r\n', 'AUDIO-BYTES')
    const { port } = server.address()

    const { contentType, body } = await streamProxy.openStream(`http://radio.example.com:${port}/live?x=1`, allowLocal)

    expect(contentType).toBe('audio/mpeg')
    expect(await readAll(body)).toBe('AUDIO-BYTES')
    // Asks for the original path and host, with no song titles mixed into the audio.
    expect(server.lastRequest).toMatch(/^GET \/live\?x=1 HTTP\/1\.0\r\n/)
    expect(server.lastRequest).toContain(`Host: radio.example.com:${port}\r\n`)
    expect(server.lastRequest).toContain('Icy-MetaData: 0\r\n')
    expect(server.lastRequest).toContain(`User-Agent: ${radioBrowser.USER_AGENT}\r\n`)
  })

  test('relays a SHOUTcast stream that answers "ICY 200 OK"', async () => {
    server = await fakeStation('ICY 200 OK\r\ncontent-type: audio/aacp\r\n\r\n', 'AAC')
    const { port } = server.address()
    const { contentType, body } = await streamProxy.openStream(`http://radio.example.com:${port}/`, allowLocal)
    expect(contentType).toBe('audio/aacp')
    expect(await readAll(body)).toBe('AAC')
  })

  test.each([
    ['a redirect, which is not followed', 'HTTP/1.1 302 Found\r\nLocation: http://169.254.169.254/\r\n\r\n', /status 302/],
    ['a web page', 'HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n', /supported audio/],
    ['a playlist', 'HTTP/1.1 200 OK\r\nContent-Type: audio/x-mpegurl\r\n\r\n', /supported audio/],
    ['an answer that is not HTTP', 'SSH-2.0-OpenSSH\r\n\r\n', /did not answer with HTTP/],
  ])('refuses %s', async (_label, head, message) => {
    server = await fakeStation(head)
    const { port } = server.address()
    await expect(streamProxy.openStream(`http://radio.example.com:${port}/`, allowLocal)).rejects.toThrow(message)
  })

  test('closes the connection when the listener leaves while connecting', async () => {
    // A station that accepts the connection but never answers.
    server = net.createServer(() => {})
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    const controller = new AbortController()
    const opening = streamProxy.openStream(`http://radio.example.com:${port}/`, { ...allowLocal, signal: controller.signal })
    setTimeout(() => controller.abort(), 50)
    await expect(opening).rejects.toThrow(/listener left/)
  })

  test('fails when the station closes before sending headers', async () => {
    server = net.createServer((socket) => socket.end())
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    await expect(streamProxy.openStream(`http://radio.example.com:${port}/`, allowLocal)).rejects.toThrow(streamProxy.StreamError)
  })

  test('accepts https addresses and connects with TLS to the checked IP', async () => {
    server = await fakeStation('HTTP/1.0 200 OK\r\nContent-Type: audio/mpeg\r\n\r\n', 'A')
    const { port } = server.address()
    const seen = []
    const connect = (options) => {
      seen.push(options)
      // A plain socket standing in for TLS: announce the handshake as done once connected.
      const socket = net.connect({ host: '127.0.0.1', port })
      socket.once('connect', () => socket.emit('secureConnect'))
      return socket
    }
    const { contentType, body } = await streamProxy.openStream(`https://radio.example.com:${port}/live`, { ...allowLocal, connect })
    expect(contentType).toBe('audio/mpeg')
    expect(seen).toEqual([{ host: '127.0.0.1', port, servername: 'radio.example.com', tls: true }])
    body.destroy()
  })

  test('turns a DNS failure into a StreamError, so callers answer 502 or no title, not 500', async () => {
    const lookup = async () => { throw Object.assign(new Error('getaddrinfo ENOTFOUND radio.example.com'), { code: 'ENOTFOUND' }) }
    await expect(streamProxy.openStream('http://radio.example.com/live', { lookup })).rejects.toThrow(streamProxy.StreamError)
    await expect(streamProxy.openStream('http://radio.example.com/live', { lookup })).rejects.toThrow(/could not be resolved/)
  })

  test('the default https connect uses the real TLS client with certificate checks on', async () => {
    const connectSpy = jest.spyOn(tls, 'connect').mockImplementation(() => {
      const socket = new net.Socket()
      process.nextTick(() => socket.destroy(new Error('x')))
      return socket
    })
    try {
      await expect(streamProxy.openStream('https://radio.example.com:8443/live', allowLocal)).rejects.toThrow(streamProxy.StreamError)
      const options = connectSpy.mock.calls[0][0]
      expect(options).toMatchObject({ host: '127.0.0.1', port: 8443, servername: 'radio.example.com' })
      expect(options).not.toHaveProperty('rejectUnauthorized')
    } finally {
      connectSpy.mockRestore() // also when an assertion fails, so later tests get the real TLS client
    }
  })

  test('uses port 443 for https with no port', async () => {
    const seen = []
    const connect = (options) => {
      seen.push(options)
      const socket = new net.Socket()
      process.nextTick(() => socket.destroy(new Error('refused')))
      return socket
    }
    // The socket fails at once, so opening fails; only the connect options matter.
    await expect(streamProxy.openStream('https://radio.example.com/live', { ...allowLocal, connect })).rejects.toThrow(streamProxy.StreamError)
    expect(seen[0].port).toBe(443)
  })

  test('asks for ICY metadata only when told to', async () => {
    server = await fakeStation('HTTP/1.0 200 OK\r\nContent-Type: audio/mpeg\r\n\r\n')
    const { port } = server.address()
    const first = await streamProxy.openStream(`http://radio.example.com:${port}/`, allowLocal)
    first.body.destroy()
    expect(server.lastRequest).toContain('Icy-MetaData: 0\r\n')

    const second = await streamProxy.openStream(`http://radio.example.com:${port}/`, { ...allowLocal, icyMetadata: true })
    second.body.destroy()
    expect(server.lastRequest).toContain('Icy-MetaData: 1\r\n')
  })

  test('returns the parsed headers', async () => {
    server = await fakeStation('ICY 200 OK\r\ncontent-type: audio/mpeg\r\nicy-metaint: 16000\r\n\r\n')
    const { port } = server.address()
    const { headers, body } = await streamProxy.openStream(`http://radio.example.com:${port}/`, allowLocal)
    body.destroy()
    expect(headers['icy-metaint']).toBe('16000')
  })

  test.each([
    ['credentials in the address', 'http://user:pass@radio.example.com/live'],
    ['another scheme', 'ftp://radio.example.com/live'],
    ['an invalid address', 'not a url'],
    ['a system port other than 80 (here SMTP)', 'http://radio.example.com:25/live'],
  ])('refuses %s before connecting', async (_label, address) => {
    const lookup = jest.fn()
    await expect(streamProxy.openStream(address, { lookup })).rejects.toThrow(streamProxy.StreamError)
    expect(lookup).not.toHaveBeenCalled()
  })

  test.each([
    ['loopback', 'http://127.0.0.1/live'],
    ['the cloud metadata address', 'http://169.254.169.254/latest/meta-data/'],
    ['a private network', 'http://10.1.2.3:8000/live'],
    ['IPv6 loopback', 'http://[::1]/live'],
    ['an IPv4-mapped IPv6 address', 'http://[::ffff:127.0.0.1]/live'],
  ])('refuses %s (no server-side request forgery)', async (_label, address) => {
    await expect(streamProxy.openStream(address)).rejects.toThrow(/not a public internet address/)
  })

  test('refuses a name whose DNS answer includes a private address', async () => {
    const lookup = async () => [{ address: '198.51.100.20' }, { address: '10.0.0.5' }]
    await expect(streamProxy.openStream('http://radio.example.com/live', { lookup })).rejects.toThrow(/not a public internet address/)
  })

  test('isPublicAddress accepts public addresses only', () => {
    expect(streamProxy.isPublicAddress('8.8.8.8')).toBe(true)
    expect(streamProxy.isPublicAddress('2606:4700:4700::1111')).toBe(true)
    for (const address of [
      '127.0.0.1', '10.0.0.1', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '192.88.99.1',
      '::1', '::', 'fe80::1', 'fd00::1', 'ff02::1', '::127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1',
      '2002:7f00:1::1', '2001:0:4136:e378::1', '2001:db8::1', 'not-an-ip',
    ]) {
      expect(streamProxy.isPublicAddress(address)).toBe(false)
    }
  })
})

describe('GET /api/radio/stream/:id (T2.03)', () => {
  const endpoint = `/api/radio/stream/${UUID}`

  function rawStation(overrides = {}) {
    return { stationuuid: UUID, name: 'Example FM', url: '', url_resolved: 'http://203.0.113.7:8000/live', hls: 0, ...overrides }
  }

  beforeEach(() => {
    resetStreamCount()
    resetRateLimits()
    jest.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  function knownStation(raw = rawStation()) {
    jest.spyOn(radioBrowser, 'wasSeen').mockReturnValue(true)
    jest.spyOn(radioBrowser, 'getStation').mockResolvedValue({ raw })
  }

  test('relays the audio of a known station with its content type', async () => {
    knownStation()
    const body = new PassThrough()
    jest.spyOn(streamProxy, 'openStream').mockResolvedValue({ contentType: 'audio/mpeg', body })
    setImmediate(() => body.end('AUDIO'))

    const res = await request(app).get(endpoint).buffer(true).parse((r, cb) => {
      let data = ''
      r.setEncoding('latin1')
      r.on('data', (chunk) => { data += chunk })
      r.on('end', () => cb(null, data))
    })

    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('audio/mpeg')
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin')
    expect(res.body).toBe('AUDIO')
    // The address comes from Radio Browser, never from the request.
    expect(streamProxy.openStream).toHaveBeenCalledWith('http://203.0.113.7:8000/live', { signal: expect.any(AbortSignal) })
  })

  test('answers 404 for a station the site has not shown, without calling Radio Browser', async () => {
    jest.spyOn(radioBrowser, 'wasSeen').mockReturnValue(false)
    jest.spyOn(Station, 'exists').mockResolvedValue(null)
    jest.spyOn(radioBrowser, 'getStation')
    const res = await request(app).get(endpoint)
    expect(res.status).toBe(404)
    expect(radioBrowser.getStation).not.toHaveBeenCalled()
  })

  test('plays a station on the featured list', async () => {
    jest.spyOn(radioBrowser, 'wasSeen').mockReturnValue(false)
    jest.spyOn(Station, 'exists').mockResolvedValue({ _id: 'x' })
    jest.spyOn(radioBrowser, 'getStation').mockResolvedValue({ raw: rawStation() })
    const body = new PassThrough()
    jest.spyOn(streamProxy, 'openStream').mockResolvedValue({ contentType: 'audio/aac', body })
    setImmediate(() => body.end('A'))
    const res = await request(app).get(endpoint)
    expect(res.status).toBe(200)
  })

  test('answers 400 for an invalid station ID', async () => {
    const res = await request(app).get('/api/radio/stream/not-a-uuid')
    expect(res.status).toBe(400)
  })

  test.each([
    ['a station that already plays over HTTPS', { url_resolved: 'https://stream.example.com/live' }],
    ['an HLS station', { url_resolved: 'http://stream.example.com/live.m3u8', hls: 1 }],
  ])('answers 400 for %s and does not connect', async (_label, overrides) => {
    knownStation(rawStation(overrides))
    jest.spyOn(streamProxy, 'openStream')
    const res = await request(app).get(endpoint)
    expect(res.status).toBe(400)
    expect(streamProxy.openStream).not.toHaveBeenCalled()
  })

  test('answers 502 when the station cannot be reached', async () => {
    knownStation()
    jest.spyOn(streamProxy, 'openStream').mockRejectedValue(new streamProxy.StreamError('Connection failed'))
    const res = await request(app).get(endpoint)
    expect(res.status).toBe(502)
    expect(res.body.error).toBe('The station stream could not be reached')
  })

  test('answers 503 when Radio Browser is unavailable', async () => {
    jest.spyOn(radioBrowser, 'wasSeen').mockReturnValue(true)
    jest.spyOn(radioBrowser, 'getStation').mockRejectedValue(new radioBrowser.RadioBrowserError('down'))
    const res = await request(app).get(endpoint)
    expect(res.status).toBe(503)
  })

  test('a listener leaving while the station connects aborts it, and the slot is freed only once it settles', async () => {
    const { activeStreamCount } = require('../src/controllers/radioController')
    knownStation()
    let finishConnecting
    let signal
    const body = new PassThrough()
    jest.spyOn(streamProxy, 'openStream').mockImplementation((_address, options) => new Promise((resolve) => {
      signal = options.signal
      finishConnecting = () => resolve({ contentType: 'audio/mpeg', body })
    }))
    const server = app.listen(0)
    const { port } = server.address()
    const http = require('node:http')
    const req = http.get(`http://127.0.0.1:${port}${endpoint}`, { agent: false })
    req.on('error', () => {})
    await new Promise((resolve) => setTimeout(resolve, 100))
    req.destroy()
    await new Promise((resolve) => setTimeout(resolve, 50))
    // The connection attempt is told to stop, but its slot stays counted until it settles.
    expect(signal.aborted).toBe(true)
    expect(activeStreamCount()).toBe(1)

    finishConnecting()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(body.destroyed).toBe(true)
    expect(activeStreamCount()).toBe(0)
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  })

  test('frees the slot on every early answer', async () => {
    const { activeStreamCount } = require('../src/controllers/radioController')
    knownStation(rawStation({ url_resolved: 'https://stream.example.com/live' }))
    expect((await request(app).get(endpoint)).status).toBe(400)
    jest.spyOn(streamProxy, 'openStream').mockRejectedValue(new streamProxy.StreamError('down'))
    knownStation()
    expect((await request(app).get(endpoint)).status).toBe(502)
    expect(activeStreamCount()).toBe(0)
  })

  test(`one address gets ${MAX_STREAMS_PER_ADDRESS} streams at most, others can still listen, and a finished one frees its place (T1.20)`, async () => {
    knownStation()
    app.set('trust proxy', 1)
    const bodies = []
    jest.spyOn(streamProxy, 'openStream').mockImplementation(async () => {
      const body = new PassThrough()
      bodies.push(body)
      return { contentType: 'audio/mpeg', body }
    })
    const server = app.listen(0)
    const { port } = server.address()
    const listen = (ip) => new Promise((resolve) => require('node:http').get(
      `http://127.0.0.1:${port}${endpoint}`, { agent: false, headers: { 'X-Forwarded-For': ip } }, resolve))
    try {
      for (let i = 0; i < MAX_STREAMS_PER_ADDRESS; i += 1) expect((await listen('203.0.113.1')).statusCode).toBe(200)
      expect((await listen('203.0.113.1')).statusCode).toBe(503)
      expect((await listen('203.0.113.2')).statusCode).toBe(200)

      bodies[0].destroy()
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect((await listen('203.0.113.1')).statusCode).toBe(200)
      expect((await listen('203.0.113.1')).statusCode).toBe(503)
    } finally {
      app.set('trust proxy', false)
      for (const body of bodies) body.destroy()
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  })

  test(`answers 503 with Retry-After once ${MAX_ACTIVE_STREAMS} streams are playing, and frees a slot when one ends`, async () => {
    knownStation()
    const bodies = []
    jest.spyOn(streamProxy, 'openStream').mockImplementation(async () => {
      const body = new PassThrough()
      bodies.push(body)
      return { contentType: 'audio/mpeg', body }
    })

    // Open MAX_ACTIVE_STREAMS streams, each from its own address, and keep them playing.
    app.set('trust proxy', 1)
    const server = app.listen(0)
    const { port } = server.address()
    const http = require('node:http')
    const open = []
    for (let i = 0; i < MAX_ACTIVE_STREAMS; i += 1) {
      open.push(await new Promise((resolve) => http.get(`http://127.0.0.1:${port}${endpoint}`, { agent: false, headers: { 'X-Forwarded-For': `203.0.113.${i + 1}` } }, resolve)))
    }
    app.set('trust proxy', false)

    const refused = await request(server).get(endpoint)
    expect(refused.status).toBe(503)
    expect(refused.headers['retry-after']).toBe('30')

    // One station stops: its slot is free again.
    bodies[0].destroy()
    await new Promise((resolve) => setTimeout(resolve, 50))
    const next = new Promise((resolve) => http.get(`http://127.0.0.1:${port}${endpoint}`, { agent: false }, resolve))
    expect((await next).statusCode).toBe(200)

    for (const body of bodies) body.destroy()
    for (const res of open) res.destroy()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }, 15_000)
})

describe('Station responses carry the proxy address (T2.03)', () => {
  const original = env.streamProxyOrigin
  afterEach(() => {
    env.streamProxyOrigin = original
  })

  test('only stations listed with an http address get a proxy address', () => {
    env.streamProxyOrigin = ''
    const direct = Station.toStationResponse(radioBrowser.mapStation({ stationuuid: UUID, name: 'A', url_resolved: 'https://s.example.com/live' }))
    const upgraded = Station.toStationResponse(radioBrowser.mapStation({ stationuuid: UUID, name: 'B', url_resolved: 'http://s.example.com/live' }))
    const proxyOnly = Station.toStationResponse(radioBrowser.mapStation({ stationuuid: UUID, name: 'C', url_resolved: 'http://203.0.113.7:8000/live' }))

    expect(direct.proxyStreamUrl).toBeNull()
    expect(upgraded).toMatchObject({ streamUrl: 'https://s.example.com/live', streamUpgraded: true, proxyStreamUrl: `/api/radio/stream/${UUID}` })
    expect(proxyOnly).toMatchObject({ streamUrl: null, streamUpgraded: false, proxyStreamUrl: `/api/radio/stream/${UUID}` })
  })

  test('uses STREAM_PROXY_ORIGIN when set, so Azure bypasses the 45-second Static Web Apps limit', () => {
    env.streamProxyOrigin = 'https://api.example.net'
    const station = Station.toStationResponse(radioBrowser.mapStation({ stationuuid: UUID, name: 'C', url_resolved: 'http://203.0.113.7:8000/live' }))
    expect(station.proxyStreamUrl).toBe(`https://api.example.net/api/radio/stream/${UUID}`)
  })
})
