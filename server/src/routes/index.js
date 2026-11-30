const { Router } = require('express')
const healthRoutes = require('./healthRoutes')
const authRoutes = require('./authRoutes')
const { articleRouter, categoryRouter } = require('./newsRoutes')

// Mounts every API route under /api.
const router = Router()

router.use('/health', healthRoutes)
router.use('/auth', authRoutes)
router.use('/articles', articleRouter)
router.use('/categories', categoryRouter)

module.exports = router
