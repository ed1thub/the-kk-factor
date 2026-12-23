const Station = require('../models/Station')
const radioBrowser = require('../services/radioBrowserClient')
const streamProxy = require('../services/streamProxy')
const nowPlaying = require('../services/nowPlaying')
const { limitKey } = require('../middleware/rateLimit')

const { toStationResponse } = Station
const UNAVAILABLE = { error: 'The radio directory is not available right now' }
const MAX_FEATURED = 100

// GET /api/radio/stations (T2.01)
// Public search of the Radio Browser directory, HTTPS-playable stations only.
async function searchStations(req, res) {
  let items
  try {
    items = await radioBrowser.searchStations(res.locals.stationSearch)
  } catch (err) {
    if (err instanceof radioBrowser.RadioBrowserError) {
      console.warn(`[radio] Station search failed: ${err.message}`)
      return res.status(503).json(UNAVAILABLE)
    }
    throw err
  }
  return res.json({ source: radioBrowser.SOURCE, items: items.map(toStationResponse) })
}

// GET /api/radio/stations/featured (T2.01)
// Public. The Admin featured list from the database, so it works when Radio Browser is down.
async function listFeaturedStations(req, res) {
  const stations = await Station.find().sort({ featuredOrder: 1, name: 1 }).limit(MAX_FEATURED).lean()
  return res.json({ items: stations.map(toStationResponse) })
}

// Stations whose click was already sent today. Radio Browser counts one click per IP
// address per station per day, and every request comes from this server, so more would
// not be counted. Cleared each UTC day; capped so it cannot grow without limit.
// shortcut: per-process; with N instances a station can get N clicks a day. Fine for one instance.
const clickLog = { day: '', sent: new Set() }
const MAX_CLICKS_PER_DAY = 5000

function resetClickLog() {
  clickLog.day = ''
  clickLog.sent.clear()
}

// Only stations the site has shown can be clicked: ones a recent search returned, or the
// featured list. Made-up IDs therefore cause no request to Radio Browser and do not use up
// the daily cap.
async function isKnownStation(id) {
  if (radioBrowser.wasSeen(id)) return true
  return Boolean(await Station.exists({ radioBrowserUuid: id }))
}

// POST /api/radio/stations/:id/click (T2.01)
// Always 204 after validation: a failed or ignored click must never hold up playback, and
// the answer does not reveal whether the station was known.
async function countStationClick(req, res) {
  const id = res.locals.stationId
  const day = new Date().toISOString().slice(0, 10)
  if (clickLog.day !== day) {
    clickLog.day = day
    clickLog.sent.clear()
  }

  if (clickLog.sent.has(id) || clickLog.sent.size >= MAX_CLICKS_PER_DAY) {
    return res.status(204).end()
  }

  // Reserve the slot before the lookup, so two requests arriving together cannot both
  // send a click. An unknown station, or a failed lookup, gives the slot back.
  clickLog.sent.add(id)
  let known = false
  try {
    known = await isKnownStation(id)
  } finally {
    if (!known) clickLog.sent.delete(id)
  }
  if (!known) return res.status(204).end()

  try {
    await radioBrowser.countClick(id)
  } catch (err) {
    console.warn(`[radio] Click count failed: ${err.message}`)
  }
  return res.status(204).end()
}

// Streams being relayed now. Each one holds a connection and the station's bitrate in
// bandwidth (about 16 KB/s at 128 kbps), so the number is capped.
// shortcut: counted per process, and per-IP limits are weaker on the direct App Service route
// (the forwarded address is not the one Express trusts there); the cap keeps the cost bounded.
// One address gets at most five, so one listener with many tabs cannot shut everyone else out.
// Move to a shared count with the per-IP fix if the API is scaled out.
const MAX_ACTIVE_STREAMS = 20
const MAX_STREAMS_PER_ADDRESS = 5
let activeStreams = 0
const streamsByAddress = new Map()

// GET /api/radio/stream/:id (T2.03)
// Relays a station that has no working HTTPS stream. The address comes from Radio Browser,
// never from the request, and only for stations the site has shown.
async function streamStation(req, res) {
  const id = res.locals.stationId
  if (!(await isKnownStation(id))) {
    return res.status(404).json({ error: 'Not found' })
  }
  const address = limitKey(req)
  const own = streamsByAddress.get(address) ?? 0
  if (activeStreams >= MAX_ACTIVE_STREAMS || own >= MAX_STREAMS_PER_ADDRESS) {
    res.set('Retry-After', '30')
    return res.status(503).json({ error: 'Too many stations are playing through the proxy. Please try again shortly.' })
  }

  // Reserve the slot in the same step as the check (no await between them), so parallel
  // requests cannot pass the cap together. release() frees it exactly once: on an early answer,
  // a failure, or when a running stream ends. A listener who leaves while the station is still
  // connecting aborts the connection, and the slot is freed only once that attempt has settled,
  // so quick open-and-close requests cannot pile up outbound connections.
  activeStreams += 1
  streamsByAddress.set(address, own + 1)
  let body = null
  let released = false
  const listenerLeft = new AbortController()
  function release() {
    if (released) return
    released = true
    activeStreams -= 1
    const left = streamsByAddress.get(address) - 1
    if (left > 0) streamsByAddress.set(address, left)
    else streamsByAddress.delete(address)
    body?.destroy()
  }
  res.on('close', () => {
    if (body) release()
    else listenerLeft.abort()
  })

  try {
    let found
    try {
      found = await radioBrowser.getStation(id)
    } catch (err) {
      if (err instanceof radioBrowser.RadioBrowserError) {
        console.warn(`[radio] Station lookup failed: ${err.message}`)
        return res.status(503).json(UNAVAILABLE)
      }
      throw err
    }
    if (!found) {
      return res.status(404).json({ error: 'Not found' })
    }

    const raw = found.raw
    const streamUrl = raw.url_resolved || raw.url
    if (raw.hls === 1 || raw.hls === true) {
      return res.status(400).json({ error: 'HLS stations are not relayed' })
    }
    if (typeof streamUrl !== 'string' || !streamUrl.startsWith('http://')) {
      return res.status(400).json({ error: 'This station plays directly over HTTPS' })
    }

    let stream
    try {
      stream = await streamProxy.openStream(streamUrl, { signal: listenerLeft.signal })
    } catch (err) {
      if (listenerLeft.signal.aborted) return undefined
      if (err instanceof streamProxy.StreamError) {
        console.warn(`[radio] Stream proxy failed for ${id}: ${err.message}`)
        return res.status(502).json({ error: 'The station stream could not be reached' })
      }
      throw err
    }

    body = stream.body
    // The listener left just as the station answered: close the station at once.
    if (listenerLeft.signal.aborted || res.destroyed) {
      release()
      return undefined
    }
    // The station stopping, or an error on either side, ends both.
    body.on('close', () => {
      release()
      res.end()
    })
    res.on('error', release)

    res.set({
      'Content-Type': stream.contentType,
      'Cache-Control': 'no-store',
      // The audio element on the site loads this from the API's own address (another origin
      // on Azure), which Helmet's default same-origin policy would block.
      'Cross-Origin-Resource-Policy': 'cross-origin',
    })
    // Send the headers now, so the player knows the stream started before the first audio arrives.
    res.status(200).flushHeaders()
    body.pipe(res)
    body.resume()
    return undefined
  } finally {
    // Every outcome except a running stream frees the slot here, after the connection attempt
    // has settled; a running stream frees it when it closes.
    if (!body || released || listenerLeft.signal.aborted) release()
  }
}

function resetStreamCount() {
  activeStreams = 0
  streamsByAddress.clear()
}

function activeStreamCount() {
  return activeStreams
}

// POST /api/admin/radio/stations (T2.01), Admin only.
// The station details come from Radio Browser, never from the request body.
async function addFeaturedStation(req, res) {
  const { radioBrowserUuid, featuredOrder } = res.locals.featuredStation

  if (await Station.exists({ radioBrowserUuid })) {
    return res.status(409).json({ error: 'This station is already featured' })
  }

  let found
  try {
    found = await radioBrowser.getStation(radioBrowserUuid)
  } catch (err) {
    if (err instanceof radioBrowser.RadioBrowserError) {
      console.warn(`[radio] Station lookup failed: ${err.message}`)
      return res.status(503).json(UNAVAILABLE)
    }
    throw err
  }
  if (!found) {
    return res.status(404).json({ error: 'Not found' })
  }

  const mapped = radioBrowser.mapStation(found.raw)
  if (!mapped) {
    return res.status(400).json({ error: 'This station has no stream the site can play over HTTPS' })
  }

  let order = featuredOrder
  if (order === undefined) {
    const last = await Station.findOne().sort({ featuredOrder: -1 }).select('featuredOrder').lean()
    order = last ? last.featuredOrder + 1 : 0
  }

  let station
  try {
    station = await Station.create({ ...mapped, featuredOrder: order, addedBy: req.user._id })
  } catch (err) {
    // Two Admins adding the same station at once: the unique index stops the second.
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'This station is already featured' })
    }
    throw err
  }
  return res.status(201).json(toStationResponse(station))
}

// GET /api/radio/stations/:id/now-playing (T2.02)
// The known-station check comes first: nowPlaying caches by station ID and trusts this check.
async function stationNowPlaying(req, res) {
  const id = res.locals.stationId
  if (!(await isKnownStation(id))) {
    return res.status(404).json({ error: 'Not found' })
  }
  try {
    const { title } = await nowPlaying.getNowPlaying(id)
    res.set('Cache-Control', 'public, max-age=15')
    return res.json({ title })
  } catch (err) {
    if (err instanceof nowPlaying.NowPlayingBusyError) {
      res.set('Retry-After', '15')
      return res.status(503).json({ error: 'Too many titles are being read. Please try again shortly.' })
    }
    throw err
  }
}

// DELETE /api/admin/radio/stations/:id (T2.01), Admin only.
async function removeFeaturedStation(req, res) {
  const removed = await Station.findOneAndDelete({ radioBrowserUuid: res.locals.stationId })
  if (!removed) {
    return res.status(404).json({ error: 'Not found' })
  }
  return res.status(204).end()
}

module.exports = {
  searchStations,
  listFeaturedStations,
  countStationClick,
  addFeaturedStation,
  removeFeaturedStation,
  streamStation,
  stationNowPlaying,
  resetClickLog,
  resetStreamCount,
  activeStreamCount,
  MAX_ACTIVE_STREAMS,
  MAX_STREAMS_PER_ADDRESS,
}
