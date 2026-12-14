const { Router } = require('express')
const router = Router()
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

async function weather(lat, lon) {
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({latitude: String(lat), longitude: String(lon), current: 'temperature_2m,weather_code', temperature_unit: 'celsius'})
  const response = await fetch(url, {signal: AbortSignal.timeout(5000), redirect: 'error'})
  if (!response.ok) throw new Error('Weather unavailable')
  const {current} = await response.json()
  if (!Number.isFinite(current?.temperature_2m) || !Number.isInteger(current?.weather_code)) throw new Error('Weather unavailable')
  return {temperatureC: current.temperature_2m, weatherCode: current.weather_code, source: 'Open-Meteo'}
}

router.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const coords = coordinates(req.query)
  if (!coords) return res.status(400).json({error: 'Invalid coordinates'})
  const key = coords.join(',')
  const saved = cache.get(key)
  if (saved && saved.until > Date.now()) return res.json(saved.data)
  try {
    if (!pending.has(key)) {
      if (Date.now() - windowStart >= 60000) { windowStart = Date.now(); calls = 0 }
      if (calls >= 6) return res.status(429).json({error: 'Weather temporarily busy'})
      calls++
      pending.set(key, weather(...coords).then(data => {
        if (cache.size >= 256) cache.delete(cache.keys().next().value)
        cache.set(key, {data, until: Date.now() + 600000})
        return data
      }).finally(() => pending.delete(key)))
    }
    return res.json(await pending.get(key))
  } catch {
    return res.status(503).json({error: 'Weather unavailable'})
  }
})
module.exports = router
module.exports.coordinates = coordinates
