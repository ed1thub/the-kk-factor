const { Router } = require('express')
const validateOrigin = require('../middleware/validateOrigin')
const { radioSearchLimit, streamStartLimit, nowPlayingLimit } = require('../middleware/rateLimit')
const { validateStationSearch, validateStationId } = require('../middleware/validateRadio')
const { searchStations, listFeaturedStations, countStationClick, streamStation, stationNowPlaying } = require('../controllers/radioController')

// Public radio endpoints (T2.01). Visitors can listen without logging in (decision Q4).
const router = Router()

// Directory search through Radio Browser.
// Limited per IP: a search that is not cached calls Radio Browser (T2.15).
router.get('/stations', radioSearchLimit, validateStationSearch, searchStations)

// The Admin featured list.
router.get('/stations/featured', listFeaturedStations)

// A listener started a station. POST from the browser, so the Origin is checked.
router.post('/stations/:id/click', validateOrigin, validateStationId, countStationClick)

// HTTPS stream proxy for stations with no working HTTPS (T2.03). A GET from an audio element,
// so it carries no Origin header to check. Limited per IP: each start looks the station up
// in Radio Browser.
router.get('/stream/:id', streamStartLimit, validateStationId, streamStation)

// The song title a station is playing (T2.02). Limited per IP: a title that is not cached
// opens a connection to the station.
router.get('/stations/:id/now-playing', nowPlayingLimit, validateStationId, stationNowPlaying)

module.exports = router
