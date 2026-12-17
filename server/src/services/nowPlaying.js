const radioBrowser = require('./radioBrowserClient')
const streamProxy = require('./streamProxy')

// Reads the current song title of a radio station from its ICY metadata (T2.02).
// The station is asked to mix a metadata block into the audio every `icy-metaint` bytes;
// this reads just far enough to get one block, then drops the connection.

const TITLE_TTL_MS = 30_000
const ADDRESS_TTL_MS = 600_000
const MAX_READS = 10
const READ_DEADLINE_MS = 6000
const MAX_METAINT = 65_536
const MAX_TITLE_LENGTH = 200

class NowPlayingBusyError extends Error {}

const CACHE_MAX = 1000 // entries per cache; the oldest goes first when full
const titles = new Map() // id -> { at, title }; a null title is cached too
const addresses = new Map() // id -> { at, address }

// Map keeps insertion order, so deleting and re-adding keeps the newest entry last.
function remember(cache, id, value) {
  cache.delete(id)
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value)
  cache.set(id, { at: Date.now(), ...value })
}
const inFlight = new Map() // id -> pending promise, so parallel callers share one read
let activeReads = 0

function cleanTitle(text) {
  const spaced = String(text).replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim()
  // Cut by code point, so an emoji or other two-unit character is never split in half.
  const title = Array.from(spaced).slice(0, MAX_TITLE_LENGTH).join('')
  return /^[-\s]*$/.test(title) ? null : title
}

// Station software is not consistent about encoding: use UTF-8 when valid, otherwise latin1.
function decode(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return buffer.toString('latin1')
  }
}

function parseStreamTitle(buffer) {
  const text = decode(buffer).replace(/\0+/g, '')
  // The value ends at the first "';" that is followed by another Key=' or by the end, so a title
  // may itself contain quotes and semicolons.
  const match = /StreamTitle='([\s\S]*?)'(?:;\s*(?=[A-Za-z_][\w-]*=')|;?\s*$)/.exec(text)
  return match ? cleanTitle(match[1]) : null
}

// Skips `metaint` audio bytes, reads one length byte L, then L*16 bytes of metadata.
// Counts every byte against maxBytes; resolves null on timeout, end, error or cap.
// Always destroys the body.
function readIcyTitle(body, metaint, { timeoutMs = 6000, maxBytes = 131072 } = {}) {
  return new Promise((resolve) => {
    let skip = metaint
    let need = -1
    let metaLen = 0
    let total = 0
    const meta = []
    const timer = setTimeout(() => done(null), timeoutMs)

    function done(title) {
      clearTimeout(timer)
      body.destroy()
      resolve(title)
    }

    body.on('data', (chunk) => {
      total += chunk.length
      if (total > maxBytes) return done(null)
      let i = 0
      while (i < chunk.length) {
        if (skip > 0) {
          const n = Math.min(skip, chunk.length - i)
          skip -= n
          i += n
        } else if (need === -1) {
          need = chunk[i++] * 16
          if (need === 0) return done(null)
        } else {
          const n = Math.min(need - metaLen, chunk.length - i)
          meta.push(chunk.subarray(i, i + n))
          metaLen += n
          i += n
          if (metaLen === need) return done(parseStreamTitle(Buffer.concat(meta)))
        }
      }
    })
    body.on('end', () => done(null))
    body.on('close', () => done(null))
    body.on('error', () => done(null))
    // openStream leaves the socket paused, and a 'data' listener alone does not resume that.
    body.resume()
  })
}

async function stationAddress(id) {
  const cached = addresses.get(id)
  if (cached && Date.now() - cached.at < ADDRESS_TTL_MS) return cached.address
  const station = await radioBrowser.getStation(id)
  const raw = station?.raw
  // HLS streams carry no ICY blocks.
  const address = raw && !(raw.hls === 1 || raw.hls === true) ? raw.url_resolved || raw.url || null : null
  if (raw) remember(addresses, id, { address })
  return address
}

// One deadline covers connect, headers and metadata. openStream's own timer only fires on an idle
// socket, so a station dripping bytes would otherwise hold a slot. A cold address lookup (Radio
// Browser, DNS) is not cut short by it and can run longer; the address is cached for 10 minutes.
async function readTitle(id) {
  const startedAt = Date.now()
  const controller = new AbortController()
  const deadline = setTimeout(() => controller.abort(), READ_DEADLINE_MS)
  try {
    return await readTitleBefore(id, controller.signal, startedAt)
  } finally {
    clearTimeout(deadline)
  }
}

async function readTitleBefore(id, signal, startedAt) {
  let address
  try {
    address = await stationAddress(id)
  } catch (err) {
    if (err instanceof radioBrowser.RadioBrowserError) return null
    throw err
  }
  if (!address) return null

  let stream
  try {
    stream = await streamProxy.openStream(address, { icyMetadata: true, signal })
  } catch (err) {
    if (err instanceof streamProxy.StreamError) return null
    throw err
  }
  const metaint = Number(stream.headers['icy-metaint'])
  if (!(metaint > 0) || metaint > MAX_METAINT) {
    stream.body.destroy()
    return null
  }
  return readIcyTitle(stream.body, metaint, { timeoutMs: Math.max(0, READ_DEADLINE_MS - (Date.now() - startedAt)) })
}

// Callers must check the station is one this server serves before calling this.
async function getNowPlaying(rawId) {
  const id = rawId.toLowerCase()
  const cached = titles.get(id)
  if (cached && Date.now() - cached.at < TITLE_TTL_MS) return { title: cached.title }
  if (inFlight.has(id)) return inFlight.get(id)
  if (activeReads >= MAX_READS) throw new NowPlayingBusyError('Too many now-playing reads are running')

  activeReads += 1
  const pending = readTitle(id)
    .then((title) => {
      remember(titles, id, { title })
      return { title }
    })
    .finally(() => {
      activeReads -= 1
      inFlight.delete(id)
    })
  inFlight.set(id, pending)
  return pending
}

function resetNowPlaying() {
  titles.clear()
  addresses.clear()
  inFlight.clear()
  activeReads = 0
}

module.exports = {
  parseStreamTitle, cleanTitle, CACHE_MAX, readIcyTitle, getNowPlaying, resetNowPlaying, NowPlayingBusyError,
  TITLE_TTL_MS, ADDRESS_TTL_MS, MAX_READS, MAX_METAINT,
}
