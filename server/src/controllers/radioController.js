const Station = require('../models/Station')
const radioBrowser = require('../services/radioBrowserClient')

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
  resetClickLog,
}
