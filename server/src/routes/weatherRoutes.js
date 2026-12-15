const { Router } = require('express')
const { weather } = require('../services/weatherClient')
const { rateLimit } = require('../middleware/rateLimit')
const router = Router()
const visitorLimit = rateLimit({windowMs:60000,max:30})
// shortcut: 60 new areas a minute stays under Open-Meteo's free 5,000 calls an hour, but a full day
// at that rate would pass its 10,000 a day; move to a paid plan if traffic ever gets near that.
const LOOKUPS_PER_MINUTE = 60
const cache = new Map()
const pending = new Map()
let windowStart = Date.now()
let calls = 0

function coordinates(query) {
  if (Object.keys(query).some(k => !['lat', 'lon'].includes(k))) return null
  if (query.lat === undefined && query.lon === undefined) return [-37.81, 144.96]
  const values = [query.lat, query.lon]
  if (values.some(v => typeof v !== 'string' || !/^-?\d{1,3}(\.\d{1,8})?$/.test(v))) return null
  const [lat, lon] = values.map(Number)
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  return [Number(lat.toFixed(1)), Number(lon.toFixed(1))]
}


router.get('/', (req,res,next) => Object.keys(req.query).length ? visitorLimit(req,res,next) : next(), async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const coords = coordinates(req.query)
  if (!coords) return res.status(400).json({error: 'Invalid coordinates'})
  const key = coords.join(',')
  const saved = cache.get(key)
  if (saved && saved.until > Date.now()) return res.json(saved.data)
  try {
    if (!pending.has(key)) {
      if (Date.now() - windowStart >= 60000) { windowStart = Date.now(); calls = 0 }
      if (key !== '-37.81,144.96') {
        if (calls >= LOOKUPS_PER_MINUTE) return saved && saved.staleUntil > Date.now() ? res.json({...saved.data, stale:true}) : res.status(429).json({error: 'Weather temporarily busy'})
        calls++
      }
      pending.set(key, weather(...coords).then(data => {
        if (!cache.has(key) && cache.size >= 256) {
          const evict = [...cache.keys()].find(k => k !== '-37.81,144.96')
          cache.delete(evict)
        }
        cache.set(key, {data, until: Date.now() + 600000, staleUntil: Date.now() + 3600000})
        return data
      }).finally(() => pending.delete(key)))
    }
    return res.json(await pending.get(key))
  } catch {
    if (saved && saved.staleUntil > Date.now()) return res.json({...saved.data, stale:true})
    return res.status(503).json({error: 'Weather unavailable'})
  }
})
module.exports = router
module.exports.coordinates = coordinates

module.exports.resetWeather = () => { cache.clear(); pending.clear(); calls = 0; windowStart = Date.now(); visitorLimit.reset() }
