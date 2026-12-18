const dns = require('node:dns').promises
const net = require('node:net')
const { UUID_PATTERN } = require('../models/Station')

// Server-side client for the Radio Browser API (T2.01), following the T1.16 spike and the
// API's usage rules (https://api.radio-browser.info/):
// - find the servers through the DNS SRV record, pick one at random, and move to the next
//   one if a request fails;
// - send a descriptive User-Agent;
// - send /json/url/<stationuuid> when a listener starts a station, so clicks are counted.
// Radio Browser needs no key.

const USER_AGENT = 'TheKKFactor/0.1.0'
const SRV_RECORD = '_api._tcp.radio-browser.info'
// Round-robin DNS name for all servers, used when the SRV lookup fails.
const FALLBACK_HOST = 'all.api.radio-browser.info'
const HOST_SUFFIX = '.radio-browser.info'

// A healthy server answers a search in about a second; a hung one is given up on after 4 s.
const TIMEOUT_MS = 4_000
const MAX_ATTEMPTS = 3
const SERVER_LIST_TTL_MS = 60 * 60 * 1000
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000
const SEARCH_CACHE_MAX = 200
// Stations returned by recent searches, so clicks are only sent for real stations.
const SEEN_TTL_MS = 24 * 60 * 60 * 1000
const SEEN_MAX = 10_000

const SOURCE = Object.freeze({ name: 'Radio Browser', url: 'https://www.radio-browser.info' })

class RadioBrowserError extends Error {}

function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

// Chooses the stream address the site plays (decision 06/12, T1.16 recommendation 2).
// Returns { streamUrl, streamUpgraded }, or null when the station cannot be played. An http
// address on the default port is rewritten to https, because 12 of 15 such stations served
// HTTPS in the spike. IP address hosts and non-standard ports had no working HTTPS, so they
// get streamUrl null and play only through the HTTPS stream proxy (T2.03). HLS over http is
// left out, because the proxy does not carry HLS.
function playableStream(address, isHls) {
  if (typeof address !== 'string' || !address) return null
  let url
  try {
    url = new URL(address)
  } catch {
    return null
  }
  if (url.username || url.password) return null

  if (url.protocol === 'https:') {
    return { streamUrl: url.toString(), streamUpgraded: false }
  }
  if (url.protocol !== 'http:' || isHls) return null

  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (url.port !== '' || net.isIP(host)) return { streamUrl: null, streamUpgraded: false }

  url.protocol = 'https:'
  return { streamUrl: url.toString(), streamUpgraded: true }
}

function urlOrNull(value, protocols) {
  if (typeof value !== 'string' || !value) return null
  try {
    const url = new URL(value)
    return protocols.includes(url.protocol) && !url.username && !url.password ? url.toString() : null
  } catch {
    return null
  }
}

// Radio Browser tags are one comma-separated string.
function parseTags(value) {
  if (typeof value !== 'string') return []
  const tags = value
    .split(',')
    .map((tag) => tag.trim().toLowerCase())
    .filter((tag) => tag && tag.length <= 50)
  return [...new Set(tags)].slice(0, 10)
}

// Turns one Radio Browser station into the fields the site keeps, or null when it cannot be
// played over HTTPS or a required field is missing.
function mapStation(raw) {
  if (!raw || typeof raw !== 'object' || !isUuid(raw.stationuuid)) return null

  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 200) : ''
  const isHls = raw.hls === 1 || raw.hls === true
  const stream = playableStream(raw.url_resolved || raw.url, isHls)
  if (!name || !stream) return null

  const countryCode = typeof raw.countrycode === 'string' && /^[A-Za-z]{2}$/.test(raw.countrycode)
    ? raw.countrycode.toUpperCase()
    : null
  const codec = typeof raw.codec === 'string' && raw.codec.trim() ? raw.codec.trim().slice(0, 20) : null
  const bitrate = Number.isInteger(raw.bitrate) && raw.bitrate > 0 ? raw.bitrate : null

  return {
    radioBrowserUuid: raw.stationuuid.toLowerCase(),
    name,
    ...stream,
    // A homepage is a link, not a loaded resource, so http is allowed; the logo is loaded
    // by the page, so only https is kept (spike recommendation 7).
    homepage: urlOrNull(raw.homepage, ['https:', 'http:']),
    favicon: urlOrNull(raw.favicon, ['https:']),
    countryCode,
    tags: parseTags(raw.tags),
    codec,
    bitrate,
    hls: isHls,
    lastCheckOk: raw.lastcheckok === 1 || raw.lastcheckok === true,
  }
}

function shuffle(items, random) {
  const list = [...items]
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

// Builds a client. Tests pass their own fetch, DNS lookup and random number source.
function createClient({ fetchImpl = (...args) => fetch(...args), resolveSrv = (name) => dns.resolveSrv(name), random = Math.random, now = Date.now } = {}) {
  let servers = null
  let serversAt = 0
  let lastGoodHost = null // tried first next time, so one slow server is not picked again at random
  const searchCache = new Map()
  const seenStations = new Map()

  function rememberStations(items) {
    for (const item of items) {
      seenStations.delete(item.radioBrowserUuid)
      if (seenStations.size >= SEEN_MAX) {
        seenStations.delete(seenStations.keys().next().value)
      }
      seenStations.set(item.radioBrowserUuid, now())
    }
  }

  // True when a search in the last 24 hours returned this station.
  function wasSeen(uuid) {
    if (!isUuid(uuid)) return false
    const at = seenStations.get(uuid.toLowerCase())
    return at !== undefined && now() - at < SEEN_TTL_MS
  }

  async function getServers() {
    if (servers && now() - serversAt < SERVER_LIST_TTL_MS) return servers
    let names = []
    try {
      const records = await resolveSrv(SRV_RECORD)
      // Only hosts inside radio-browser.info are used, whatever the DNS answer says.
      names = records.map((record) => record?.name).filter((name) => typeof name === 'string' && name.endsWith(HOST_SUFFIX))
    } catch {
      names = []
    }
    servers = names.length ? [...new Set(names)] : [FALLBACK_HOST]
    serversAt = now()
    return servers
  }

  // Sends a GET request, trying up to three servers in random order.
  // Network errors, timeouts and 5xx answers move to the next server; a 4xx answer does not.
  async function requestJson(path, params) {
    const list = shuffle(await getServers(), random)
    const hosts = (list.includes(lastGoodHost) ? [lastGoodHost, ...list.filter((h) => h !== lastGoodHost)] : list).slice(0, MAX_ATTEMPTS)
    const query = params ? `?${new URLSearchParams(params)}` : ''
    let lastProblem = 'no servers'

    for (const host of hosts) {
      let response
      try {
        response = await fetchImpl(`https://${host}${path}${query}`, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
      } catch (err) {
        lastProblem = `${host}: ${err.name || 'network error'}`
        if (lastGoodHost === host) lastGoodHost = null
        continue
      }
      if (response.status >= 500) {
        lastProblem = `${host}: HTTP ${response.status}`
        if (lastGoodHost === host) lastGoodHost = null
        continue
      }
      if (!response.ok) {
        throw new RadioBrowserError(`${path} returned HTTP ${response.status}`)
      }
      let body
      try {
        body = await response.json()
      } catch (err) {
        // The 4 s limit also covers the body: a server that sends headers and then stalls is
        // treated like one that is down, so the next server gets a turn.
        if (err.name === 'AbortError' || err.name === 'TimeoutError') {
          lastProblem = `${host}: slow body`
          if (lastGoodHost === host) lastGoodHost = null
          continue
        }
        throw new RadioBrowserError(`${path} did not return valid JSON`)
      }
      lastGoodHost = host // only a server that sent a whole answer is tried first next time
      return body
    }

    // When every server failed, look the list up again on the next request.
    servers = null
    throw new RadioBrowserError(`Radio Browser is unavailable (${lastProblem})`)
  }

  // Searches the directory. Results are cached for 5 minutes, so popular searches do not
  // call Radio Browser every time.
  async function searchStations({ q, tag, country, limit, offset }) {
    const params = {}
    if (q) params.name = q
    if (tag) params.tag = tag
    if (country) params.countrycode = country
    Object.assign(params, {
      hidebroken: 'true',
      order: 'clickcount',
      reverse: 'true',
      limit: String(limit),
      offset: String(offset),
    })

    const key = JSON.stringify(params)
    const cached = searchCache.get(key)
    if (cached && now() - cached.at < SEARCH_CACHE_TTL_MS) return cached.items

    const body = await requestJson('/json/stations/search', params)
    if (!Array.isArray(body)) throw new RadioBrowserError('Search did not return a list')
    const items = body.map(mapStation).filter(Boolean)
    rememberStations(items)

    if (searchCache.size >= SEARCH_CACHE_MAX) {
      searchCache.delete(searchCache.keys().next().value)
    }
    searchCache.set(key, { at: now(), items })
    return items
  }

  // Looks up one station. Returns { raw } with the Radio Browser record, or null.
  async function getStation(uuid) {
    if (!isUuid(uuid)) return null
    const body = await requestJson('/json/stations/byuuid', { uuids: uuid })
    if (!Array.isArray(body)) throw new RadioBrowserError('Lookup did not return a list')
    const raw = body.find((item) => item?.stationuuid?.toLowerCase() === uuid.toLowerCase())
    return raw ? { raw } : null
  }

  // Tells Radio Browser a listener started the station.
  async function countClick(uuid) {
    if (!isUuid(uuid)) return
    await requestJson(`/json/url/${uuid.toLowerCase()}`)
  }

  function clearCaches() {
    searchCache.clear()
    lastGoodHost = null
    seenStations.clear()
    servers = null
  }

  return { searchStations, getStation, countClick, wasSeen, clearCaches }
}

// One shared client for the app. Controllers call its methods through this object,
// so tests can replace them with jest.spyOn.
const client = createClient()

module.exports = {
  ...client,
  createClient,
  mapStation,
  playableStream,
  isUuid,
  RadioBrowserError,
  SOURCE,
  USER_AGENT,
}
