const { Router } = require('express')
const { GROUPS, getMarkets } = require('../services/marketSources')
const { rateLimit } = require('../middleware/rateLimit')

const router = Router()
const visitorLimit = rateLimit({ windowMs: 60000, max: 60 })

// Currencies and bond yields for the home page panel (T2.24).
router.get('/', visitorLimit, async (req, res) => {
  const { group } = req.query
  if (Object.keys(req.query).length !== 1 || typeof group !== 'string' || !Object.hasOwn(GROUPS, group)) {
    return res.status(400).json({ error: 'group must be fx or rates' })
  }
  res.set('Cache-Control', 'no-store')
  const rows = await getMarkets(group)
  if (rows.every((row) => row.value === null)) return res.status(503).json({ error: 'Market data unavailable' })
  return res.json({ group, rows })
})

module.exports = router
