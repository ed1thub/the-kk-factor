const { coordinates } = require('../src/routes/weatherRoutes')
test('weather defaults to Melbourne and rounds opt-in coordinates', () => {
  expect(coordinates({})).toEqual([-37.81, 144.96])
  expect(coordinates({lat:'-33.876',lon:'151.234'})).toEqual([-33.9,151.2])
})
test('weather rejects invalid, duplicate and unknown parameters', () => {
  for (const query of [{lat:'91',lon:'0'},{lat:'0',lon:'181'},{lat:'0'},{lat:['1','2'],lon:'0'},{url:'https://example.com'},{lat:'NaN',lon:'0'}]) expect(coordinates(query)).toBeNull()
})

const request = require('supertest')
const app = require('../src/app')
const { resetWeather, takeLookup } = require('../src/routes/weatherRoutes')
const { resetRateLimits } = require('../src/middleware/rateLimit')
const reading = () => ({ok:true,json:async () => ({current:{temperature_2m:21,weather_code:0}})})
beforeEach(() => {
  resetWeather()
  resetRateLimits()
  jest.spyOn(global,'fetch').mockImplementation(async () => reading())
})
afterEach(() => jest.restoreAllMocks())
test('HTTP weather cache hits avoid provider calls', async () => {
  expect((await request(app).get('/api/weather')).status).toBe(200)
  expect((await request(app).get('/api/weather')).body.temperatureC).toBe(21)
  expect(fetch).toHaveBeenCalledTimes(1)
})
test('HTTP weather reports day, night and wind', async () => {
  expect((await request(app).get('/api/weather')).body.isDay).toBe(true)
  fetch.mockResolvedValue({ok:true,json:async () => ({current:{temperature_2m:17,weather_code:0,is_day:0,wind_speed_10m:35}})})
  expect((await request(app).get('/api/weather?lat=1&lon=0')).body).toMatchObject({isDay:false,windKmh:35})
})
test('HTTP weather provider failure is sanitized', async () => {
  fetch.mockRejectedValue(new Error('private upstream detail'))
  const response = await request(app).get('/api/weather')
  expect(response.status).toBe(503)
  expect(response.body).toEqual({error:'Weather unavailable'})
})
test('shared budget rejects the 61st new location in a minute but preserves Melbourne', async () => {
  for(let i=0;i<60;i++) {
    if (i % 30 === 0) resetRateLimits() // a new visitor, so only the shared budget is tested
    expect((await request(app).get('/api/weather').query({lat:i,lon:0})).status).toBe(200)
  }
  resetRateLimits()
  expect((await request(app).get('/api/weather?lat=70&lon=0')).status).toBe(429)
  expect((await request(app).get('/api/weather')).status).toBe(200)
  expect(fetch).toHaveBeenCalledTimes(61)
})
test('daily budget stops new areas, keeps Melbourne and resets after a day', async () => {
  const start = Date.now()
  const clock = jest.spyOn(Date,'now')
  let allowed = 0
  for (let minute = 0; minute < 200; minute++) {
    clock.mockReturnValue(start + minute * 60000)
    for (let i = 0; i < 60; i++) if (takeLookup()) allowed++
  }
  expect(allowed).toBe(9000)
  expect((await request(app).get('/api/weather?lat=1&lon=0')).status).toBe(429)
  expect((await request(app).get('/api/weather')).status).toBe(200)
  clock.mockReturnValue(start + 25 * 60 * 60 * 1000)
  expect(takeLookup()).toBe(true)
})
test('per visitor limit includes cached location requests', async () => {
  for(let i=0;i<30;i++) expect((await request(app).get('/api/weather?lat=1&lon=0')).status).toBe(200)
  expect((await request(app).get('/api/weather?lat=1&lon=0')).status).toBe(429)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect((await request(app).get('/api/weather')).status).toBe(200)
})
test('concurrent requests share one provider call', async () => {
  fetch.mockImplementation(async () => {
    await new Promise(resolve => setTimeout(resolve,50))
    return reading()
  })
  const responses = await Promise.all(Array.from({length:5},() => request(app).get('/api/weather?lat=1&lon=0')))
  expect(responses.every(response => response.status === 200)).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(1)
})
test('expired cached reading is served when refresh fails', async () => {
  expect((await request(app).get('/api/weather')).status).toBe(200)
  const now = Date.now()
  jest.spyOn(Date,'now').mockReturnValue(now + 601000)
  fetch.mockRejectedValue(new Error('unavailable'))
  const response = await request(app).get('/api/weather')
  expect(response.status).toBe(200)
  expect(response.body).toMatchObject({temperatureC:21,stale:true})
})
