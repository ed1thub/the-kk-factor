const { Router } = require('express')
const healthRoutes = require('./healthRoutes')
const authRoutes = require('./authRoutes')
const adminRoutes = require('./adminRoutes')
const { articleRouter, categoryRouter } = require('./newsRoutes')

// Mounts every API route under /api.
const { trackRouter, playlistRouter } = require('./musicRoutes')
const router = Router()

router.use('/health', healthRoutes)
router.use('/auth', authRoutes)
router.use('/admin', adminRoutes)
router.use('/articles', articleRouter)
router.use('/categories', categoryRouter)

router.use('/tracks', trackRouter)
router.use('/playlists', playlistRouter)

module.exports = router
