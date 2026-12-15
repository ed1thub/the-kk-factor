const env = require('../config/env')

async function weather(lat, lon) {
  const url = new URL(env.weatherProviderUrl)
  url.search = new URLSearchParams({latitude: String(lat), longitude: String(lon), current: 'temperature_2m,weather_code,is_day,wind_speed_10m', wind_speed_unit: 'kmh', temperature_unit: 'celsius'})
  const response = await fetch(url, {signal: AbortSignal.timeout(5000), redirect: 'error'})
  if (!response.ok) throw new Error('Weather unavailable')
  const {current} = await response.json()
  if (!Number.isFinite(current?.temperature_2m) || !Number.isInteger(current?.weather_code)) throw new Error('Weather unavailable')
  return {temperatureC: current.temperature_2m, weatherCode: current.weather_code, isDay: current.is_day !== 0, windKmh: current.wind_speed_10m, source: 'Open-Meteo'}
}

module.exports = { weather }
