const { Router } = require('express')
const validateOrigin = require('../middleware/validateOrigin')
const { validateStationSearch, validateStationId } = require('../middleware/validateRadio')
const { searchStations, listFeaturedStations, countStationClick } = require('../controllers/radioController')

// Public radio endpoints (T2.01). Visitors can listen without logging in (decision Q4).
const router = Router()

// Directory search through Radio Browser.
router.get('/stations', validateStationSearch, searchStations)

// The Admin featured list.
router.get('/stations/featured', listFeaturedStations)

// A listener started a station. POST from the browser, so the Origin is checked.
router.post('/stations/:id/click', validateOrigin, validateStationId, countStationClick)

module.exports = router
