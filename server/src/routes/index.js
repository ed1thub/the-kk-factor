const { Router } = require('express')
const healthRoutes = require('./healthRoutes')
const authRoutes = require('./authRoutes')
const adminRoutes = require('./adminRoutes')
const { articleRouter, categoryRouter } = require('./newsRoutes')
const externalNewsRoutes = require('./externalNewsRoutes')

// Mounts every API route under /api.
const router = Router()

router.use('/health', healthRoutes)
router.use('/auth', authRoutes)
router.use('/admin', adminRoutes)
router.use('/articles', articleRouter)
router.use('/categories', categoryRouter)
router.use('/external-news', externalNewsRoutes)

module.exports = router
