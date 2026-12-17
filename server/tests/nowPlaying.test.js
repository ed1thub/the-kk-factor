const { PassThrough } = require('node:stream')

const radioBrowser = require('../src/services/radioBrowserClient')
const streamProxy = require('../src/services/streamProxy')
const {
  parseStreamTitle, cleanTitle, readIcyTitle, getNowPlaying, resetNowPlaying,
  NowPlayingBusyError, TITLE_TTL_MS, MAX_READS, CACHE_MAX,
} = require('../src/services/nowPlaying')

// Tests for the now-playing reader (T2.02): ICY metadata parsing and the cached, capped lookup.

const ID = '96062a7b-0601-11e8-ae97-52543be04c81'

// A metadata block: one length byte (in 16-byte units) then the text padded with NULs.
function block(text) {
  const bytes = Buffer.from(text, 'utf8')
  const units = Math.ceil(bytes.length / 16)
  return Buffer.concat([Buffer.from([units]), bytes, Buffer.alloc(units * 16 - bytes.length)])
}

describe('parseStreamTitle', () => {
  it('reads the title and ignores other keys', () => {
    expect(parseStreamTitle(Buffer.from("StreamTitle='Fleetwood Mac - Dreams';StreamUrl='';"))).toBe('Fleetwood Mac - Dreams')
  })
  it('keeps quotes and semicolons inside the title and strips NUL padding', () => {
    expect(parseStreamTitle(Buffer.from("StreamTitle='Rock 'n' Roll; Live';\0\0\0\0"))).toBe("Rock 'n' Roll; Live")
  })
  it('decodes invalid UTF-8 as latin1', () => {
    expect(parseStreamTitle(Buffer.concat([Buffer.from("StreamTitle='Caf"), Buffer.from([0xe9]), Buffer.from("';")]))).toBe('Café')
  })
  it('accepts ad metadata keys with underscores and digits', () => {
    expect(parseStreamTitle(Buffer.from("StreamTitle='Song';adw_ad='true';durationMilliseconds='1234';"))).toBe('Song')
  })
  it('returns null without a StreamTitle', () => {
    expect(parseStreamTitle(Buffer.from("StreamUrl='x';"))).toBeNull()
  })
})

describe('cleanTitle', () => {
  it('removes control characters and collapses spaces', () => {
    expect(cleanTitle('  A\u0007  B  ')).toBe('A B')
  })
  it('treats empty and dash-only titles as no title', () => {
    expect(cleanTitle('')).toBeNull()
    expect(cleanTitle('-')).toBeNull()
    expect(cleanTitle(' - ')).toBeNull()
  })
  it('cuts to 200 characters', () => {
    expect(cleanTitle('x'.repeat(300))).toHaveLength(200)
    // 199 letters then an emoji: the emoji is kept whole or dropped, never cut in half.
    expect(cleanTitle('x'.repeat(199) + '\u{1F3B5}abc')).toBe('x'.repeat(199) + '\u{1F3B5}')
  })
})

describe('readIcyTitle', () => {
  const run = (write, options) => {
    const body = new PassThrough()
    const result = readIcyTitle(body, 4, options)
    write(body)
    return result.then((title) => ({ title, body }))
  }

  it('finds the title after the audio bytes', async () => {
    const { title, body } = await run((b) => b.write(Buffer.concat([Buffer.from('abcd'), block("StreamTitle='Song A';")])))
    expect(title).toBe('Song A')
    expect(body.destroyed).toBe(true)
  })
  it('finds a title that arrives one byte per chunk', async () => {
    const data = Buffer.concat([Buffer.from('abcd'), block("StreamTitle='Song A';")])
    const { title, body } = await run((b) => { for (const byte of data) b.write(Buffer.from([byte])) })
    expect(title).toBe('Song A')
    expect(body.destroyed).toBe(true)
  })
  it('reads a stream that was paused first, as openStream leaves it', async () => {
    const body = new PassThrough()
    body.pause()
    const result = readIcyTitle(body, 4)
    body.write(Buffer.concat([Buffer.from('abcd'), block("StreamTitle='Song A';")]))
    expect(await result).toBe('Song A')
  })
  it('returns null for an empty metadata block', async () => {
    const { title, body } = await run((b) => b.write(Buffer.from('abcd\0')))
    expect(title).toBeNull()
    expect(body.destroyed).toBe(true)
  })
  it('returns null after the timeout when the stream stalls', async () => {
    const { title, body } = await run(() => {}, { timeoutMs: 50 })
    expect(title).toBeNull()
    expect(body.destroyed).toBe(true)
  })
  it('returns null when the byte cap is reached first', async () => {
    const body = new PassThrough()
    const result = readIcyTitle(body, 16, { maxBytes: 10 })
    body.write(Buffer.alloc(20))
    expect(await result).toBeNull()
    expect(body.destroyed).toBe(true)
  })
  it('returns null when the stream ends early', async () => {
    const { title, body } = await run((b) => b.end('ab'))
    expect(title).toBeNull()
    expect(body.destroyed).toBe(true)
  })
})

describe('getNowPlaying', () => {
  let now
  let getStation
  let openStream

  const stream = (headers, ...chunks) => {
    const body = new PassThrough()
    body.pause() // openStream hands the body over paused
    for (const chunk of chunks) body.write(chunk)
    return { contentType: 'audio/mpeg', body, headers }
  }
  const titled = (text) => stream({ 'icy-metaint': '4' }, Buffer.concat([Buffer.from('abcd'), block(`StreamTitle='${text}';`)]))

  beforeEach(() => {
    resetNowPlaying()
    now = 1_000_000
    jest.spyOn(Date, 'now').mockImplementation(() => now)
    getStation = jest.spyOn(radioBrowser, 'getStation').mockResolvedValue({ raw: { url_resolved: 'http://radio.example.com:8000/live', url: 'http://other.example.com/' } })
    openStream = jest.spyOn(streamProxy, 'openStream').mockImplementation(async () => titled('Song A'))
  })
  afterEach(() => jest.restoreAllMocks())

  it('reads the title from url_resolved and asks for ICY metadata', async () => {
    expect(await getNowPlaying(ID)).toEqual({ title: 'Song A' })
    expect(openStream).toHaveBeenCalledWith('http://radio.example.com:8000/live', expect.objectContaining({ icyMetadata: true }))
  })
  it('falls back to url', async () => {
    getStation.mockResolvedValue({ raw: { url: 'http://other.example.com/' } })
    await getNowPlaying(ID)
    expect(openStream.mock.calls[0][0]).toBe('http://other.example.com/')
  })
  it.each([[{ hls: 1, url: 'http://a.example.com/' }], [{ hls: true, url: 'http://a.example.com/' }], [{}]])(
    'gives no title without connecting for %j', async (raw) => {
      getStation.mockResolvedValue({ raw })
      expect(await getNowPlaying(ID)).toEqual({ title: null })
      expect(openStream).not.toHaveBeenCalled()
    })
  it('gives null when the station sends no metadata or too large a block interval', async () => {
    openStream.mockImplementationOnce(async () => stream({}))
    expect(await getNowPlaying(ID)).toEqual({ title: null })
    resetNowPlaying()
    openStream.mockImplementationOnce(async () => stream({ 'icy-metaint': '70000' }))
    expect(await getNowPlaying(ID)).toEqual({ title: null })
  })
  it('gives null when the stream cannot be opened', async () => {
    openStream.mockRejectedValueOnce(new streamProxy.StreamError('down'))
    expect(await getNowPlaying(ID)).toEqual({ title: null })
  })
  it('gives null, and does not cache the address, when the station lookup fails', async () => {
    getStation.mockRejectedValueOnce(new radioBrowser.RadioBrowserError('down'))
    expect(await getNowPlaying(ID)).toEqual({ title: null })
    now += TITLE_TTL_MS + 1
    await getNowPlaying(ID)
    expect(getStation).toHaveBeenCalledTimes(2)
  })
  it('caches the title for 30 seconds', async () => {
    await getNowPlaying(ID)
    now += 29_000
    await getNowPlaying(ID)
    expect(openStream).toHaveBeenCalledTimes(1)
    now += 2_000
    await getNowPlaying(ID)
    expect(openStream).toHaveBeenCalledTimes(2)
    expect(getStation).toHaveBeenCalledTimes(1) // the address stays cached for 10 minutes
  })
  it('keeps at most CACHE_MAX titles, dropping the oldest', async () => {
    const id = (n) => `96062a7b-0601-11e8-ae97-${String(n).padStart(12, '0')}`
    for (let n = 0; n <= CACHE_MAX; n += 1) await getNowPlaying(id(n))
    expect(openStream).toHaveBeenCalledTimes(CACHE_MAX + 1)
    await getNowPlaying(id(CACHE_MAX)) // newest: still cached
    expect(openStream).toHaveBeenCalledTimes(CACHE_MAX + 1)
    await getNowPlaying(id(0)) // oldest: was dropped, so read again
    expect(openStream).toHaveBeenCalledTimes(CACHE_MAX + 2)
  })
  it('shares one read between parallel calls', async () => {
    const results = await Promise.all([getNowPlaying(ID), getNowPlaying(ID.toUpperCase())])
    expect(results).toEqual([{ title: 'Song A' }, { title: 'Song A' }])
    expect(openStream).toHaveBeenCalledTimes(1)
  })
  it('gives up after one overall deadline and frees the read slot', async () => {
    jest.useFakeTimers({ doNotFake: ['Date', 'nextTick', 'queueMicrotask', 'setImmediate'] })
    try {
      openStream.mockImplementation((address, { signal }) => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new streamProxy.StreamError('aborted')))
      }))
      const reads = Array.from({ length: MAX_READS }, (_, i) => getNowPlaying(`96062a7b-0601-11e8-ae97-52543be04c8${i}`))
      await jest.advanceTimersByTimeAsync(6000)
      expect(await Promise.all(reads)).toEqual(Array(MAX_READS).fill({ title: null }))
      openStream.mockImplementation(async () => titled('Song B'))
      expect(await getNowPlaying('96062a7b-0601-11e8-ae97-52543be04caa')).toEqual({ title: 'Song B' })
    } finally {
      jest.useRealTimers()
    }
  })
  it('throws when 10 reads are already running', async () => {
    const held = []
    openStream.mockImplementation(() => new Promise((resolve, reject) => held.push(reject)))
    const reads = Array.from({ length: MAX_READS }, (_, i) => getNowPlaying(`96062a7b-0601-11e8-ae97-52543be04c8${i}`))
    await new Promise((resolve) => setImmediate(resolve)) // let every read reach openStream
    expect(held).toHaveLength(MAX_READS)
    await expect(getNowPlaying('96062a7b-0601-11e8-ae97-52543be04caa')).rejects.toBeInstanceOf(NowPlayingBusyError)
    for (const reject of held) reject(new streamProxy.StreamError('stop'))
    await Promise.all(reads)
  })
})
