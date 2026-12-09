const { Router } = require('express')
const { listExternalNews } = require('../controllers/externalNewsController')
const { validateExternalNewsQuery } = require('../middleware/validateExternalNews')

// Public, read-only external headlines (T2.22).
const router = Router()

router.get('/', validateExternalNewsQuery, listExternalNews)

module.exports = router
