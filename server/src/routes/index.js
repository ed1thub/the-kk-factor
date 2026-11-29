
const { Router } = require('express')
const healthRoutes = require('./healthRoutes')
const authRoutes = require('./authRoutes')

// Mounts every API route under /api.
// Planned: articleRoutes (T1.13).
const router = Router()

router.use('/health', healthRoutes)
router.use('/auth', authRoutes)

module.exports = router
