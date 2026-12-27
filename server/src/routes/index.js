const { Router } = require('express')
const healthRoutes = require('./healthRoutes')
const authRoutes = require('./authRoutes')
const adminRoutes = require('./adminRoutes')
const { articleRouter, categoryRouter } = require('./newsRoutes')
const externalNewsRoutes = require('./externalNewsRoutes')
const mediaRoutes = require('./mediaRoutes')
const { trackRouter, playlistRouter } = require('./musicRoutes')
const radioRoutes = require('./radioRoutes')
const { liveRouter } = require('./liveRoutes')

// Mounts every API route under /api.
const router = Router()
router.use('/weather', require('./weatherRoutes'))
router.use('/markets', require('./marketRoutes'))

router.use('/health', healthRoutes)
router.use('/auth', authRoutes)
router.use('/admin', adminRoutes)
router.use('/articles', articleRouter)
router.use('/categories', categoryRouter)
router.use('/external-news', externalNewsRoutes)
router.use('/media', mediaRoutes)
router.use('/radio', radioRoutes)
router.use('/live-stories', liveRouter)

router.use('/tracks', trackRouter)
router.use('/playlists', playlistRouter)

module.exports = router
