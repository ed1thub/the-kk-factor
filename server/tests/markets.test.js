const request = require('supertest')
const app = require('../src/app')
const {
  getMarkets, resetMarkets, toIsoDate, parseCsv, parseTreasury, parseBundesbank, parseFed, parseEuroRates, thin,
} = require('../src/services/marketSources')
const { resetRateLimits } = require('../src/middleware/rateLimit')

const SECOND = 1000
const HOUR = 60 * 60 * SECOND

// Shortened files in the exact format each publisher used on 22/12/2026. Some figures are made up for the test.
const FILES = {
  ecb: [
    '\uFEFF"";BBEX3.D.CHF.EUR.BB.AC.000;BBEX3.D.CHF.EUR.BB.AC.000_FLAGS;BBEX3.D.GBP.EUR.BB.AC.000;BBEX3.D.GBP.EUR.BB.AC.000_FLAGS;BBEX3.D.JPY.EUR.BB.AC.000;BBEX3.D.JPY.EUR.BB.AC.000_FLAGS;BBEX3.D.USD.EUR.BB.AC.000;BBEX3.D.USD.EUR.BB.AC.000_FLAGS',
    'Dezimalstellen;4;;5;;2;;4;',
    '2026-12-18;0,9262;;0,83800;;172,90;;1,0711;',
    '2026-12-19;.;Kein Wert vorhanden;.;Kein Wert vorhanden;.;Kein Wert vorhanden;.;Kein Wert vorhanden',
    '2026-12-21;0,9277;;0,83743;;173,05;;1,0707;',
  ].join('\n'),
  fed: '<tr>\n<th id="r1" headers="a1"> 1-DEC-26 </th>\n<td headers="a2 a1 r1">     ND     </td>\n</tr><tr>\n<th id="r1" headers="a1">17-DEC-26 </th>\n<td headers="a2 a1 r1">  125.7824  </td>\n</tr><tr>\n<th id="r1" headers="a1">18-DEC-26 </th>\n<td headers="a2 a1 r1">  125.8799  </td>\n</tr>',
  treasury2026: 'Date,"1 Mo","1.5 Month","10 Yr","20 Yr"\n12/21/2026,4.31,4.38,5.02,5.44\n12/18/2026,4.31,4.35,4.98,5.41\n',
  treasury2025: 'Date,"1 Mo","10 Yr","20 Yr"\n12/31/2025,3.74,4.18,4.79\n',
  bundesbank: '\uFEFF"";BBSIS.D;BBSIS.D_FLAGS\nStand vom;21.12.2026 12:41:01 Uhr;\n2026-12-18;3,25;\n2026-12-19;.;Kein Wert vorhanden\n2026-12-21;3,28;\n',
  boe: 'DATE,IUDMNPY\r\n16 Dec 2026,4.9287\r\n17 Dec 2026,5\r\n',
  rba: '\uFEFFF2 CAPITAL MARKET YIELDS\r\nPublication date,18-Dec-2026,18-Dec-2026,18-Dec-2026,18-Dec-2026\r\n20-May-2013,,,,3.229\r\n15-Dec-2026,4.461,4.331,4.344,4.668,2.561\r\n16-Dec-2026,4.465,4.326,4.340,4.668,2.541\r\n17-Dec-2026,,,,,\r\n',
  mofHistory: 'Interest Rate\nDate,1Y,2Y,3Y,4Y,5Y,6Y,7Y,8Y,9Y,10Y\n1974/9/24,1,1,1,1,1,1,1,1,1,-\n2026/11/30,1,1,1,1,1,1,1,1,1,2.71\n',
  mof: 'Interest Rate (December 2026)\nDate,1Y,2Y,3Y,4Y,5Y,6Y,7Y,8Y,9Y,10Y\n2026/12/18,1,1,1,1,1,1,1,1,1,2.72\n2026/12/21,1,1,1,1,1,1,1,1,1,2.744\n',
}

function fileFor(address) {
  const { hostname, href } = new URL(address)
  switch (hostname) {
    case 'api.statistiken.bundesbank.de': return href.includes('BBEX3') ? 'ecb' : 'bundesbank'
    case 'www.federalreserve.gov': return 'fed'
    case 'home.treasury.gov': return href.includes('.csv/2026/') ? 'treasury2026' : 'treasury2025'
    case 'www.bankofengland.co.uk': return 'boe'
    case 'www.rba.gov.au': return 'rba'
    case 'www.mof.go.jp': return href.includes('historical') ? 'mofHistory' : 'mof'
    default: throw new Error(`Unexpected host: ${hostname}`)
  }
}

let down
let clock
beforeEach(() => {
  resetMarkets()
  resetRateLimits()
  down = []
  clock = Date.parse('2026-12-22T10:00:00Z')
  jest.spyOn(Date, 'now').mockImplementation(() => clock)
  jest.spyOn(console, 'warn').mockImplementation(() => {})
  jest.spyOn(global, 'fetch').mockImplementation(async (url) => {
    const file = fileFor(String(url))
    if (down.includes(file)) return { ok: false, status: 503 }
    return { ok: true, text: async () => FILES[file] }
  })
})
afterEach(() => jest.restoreAllMocks())

const callsTo = (file) => fetch.mock.calls.filter(([url]) => fileFor(String(url)) === file).length
const byId = (rows) => Object.fromEntries(rows.map((row) => [row.id, row]))

test('every date form the publishers use is read, anything else is refused', () => {
  expect(['2026-12-21', '2026/12/1', '12/21/2026', '16-Dec-2026', '17 Dec 2026', '1-DEC-26'].map(toIsoDate))
    .toEqual(['2026-12-21', '2026-12-01', '2026-12-21', '2026-12-16', '2026-12-17', '2026-12-01'])
  expect(['Date', '', '16-Foo-2026', 'Publication date'].map(toIsoDate)).toEqual([null, null, null, null])
})

test('blank cells, holidays and headings are skipped, never read as zero', () => {
  expect(parseCsv(FILES.rba, 4).at(-1)).toEqual({ date: '2026-12-16', value: 4.668 })
  expect(parseCsv(FILES.mofHistory, 10)).toEqual([{ date: '2026-11-30', value: 2.71 }])
  expect(parseBundesbank(FILES.bundesbank)).toEqual([{ date: '2026-12-18', value: 3.25 }, { date: '2026-12-21', value: 3.28 }])
  expect(parseFed(FILES.fed)).toEqual([{ date: '2026-12-17', value: 125.7824 }, { date: '2026-12-18', value: 125.8799 }])
})

test('the Treasury 10-year column is found by name and sorted oldest first', () => {
  expect(parseTreasury(FILES.treasury2026)).toEqual([{ date: '2026-12-18', value: 4.98 }, { date: '2026-12-21', value: 5.02 }])
  expect(parseTreasury(FILES.treasury2025)).toEqual([{ date: '2025-12-31', value: 4.18 }])
})

test('dollar pairs are calculated from euro rates of the same day', () => {
  const rates = parseEuroRates(FILES.ecb)
  expect(rates.euro.at(-1)).toEqual({ date: '2026-12-21', value: 1.0707 })
  expect(rates.yen.at(-1).value).toBeCloseTo(173.05 / 1.0707, 5)
  expect(rates.pound.at(-1).value).toBeCloseTo(1.0707 / 0.83743, 5)
  expect(rates['swiss-franc'].at(-1).value).toBeCloseTo(0.9277 / 1.0707, 5)
})

test('an error page instead of figures is an error', () => {
  for (const parse of [parseTreasury, parseBundesbank, parseFed, parseEuroRates, (text) => parseCsv(text, 4)]) {
    expect(() => parse('<!DOCTYPE html><html><body>Access denied</body></html>')).toThrow(/^No /)
  }
})

test('GET /api/markets returns five rows with value, change, date and source', async () => {
  const response = await request(app).get('/api/markets?group=rates')
  expect(response.status).toBe(200)
  expect(response.body.rows.map((row) => row.name))
    .toEqual(['U.S. 10 YR', 'GERMANY 10 YR', 'U.K. 10 YR', 'AUSTRALIA 10 YR', 'JAPAN 10 YR'])
  const rows = byId(response.body.rows)
  expect(rows['us-10-year']).toMatchObject({ value: 5.02, change: 0.04, asOf: '2026-12-21', stale: false })
  expect(rows['us-10-year'].changePercent).toBeCloseTo(0.803213, 5)
  expect(rows['us-10-year'].points[0].date).toBe('2025-12-31')
  expect(rows['japan-10-year'].points.map((point) => point.date)).toEqual(['2026-11-30', '2026-12-18', '2026-12-21'])
  expect(rows['australia-10-year']).toMatchObject({ change: 0, source: { name: 'Reserve Bank of Australia' } })
  expect(rows['australia-10-year'].points).toHaveLength(2) // 2013 is older than the kept 10 years
})

test('GET /api/markets refuses a missing, unknown, repeated or extra parameter', async () => {
  for (const query of ['', '?group=us', '?group=constructor', '?group=fx&group=rates', '?group=fx&x=1']) {
    expect((await request(app).get(`/api/markets${query}`)).status).toBe(400)
  }
  expect(fetch).not.toHaveBeenCalled()
})

test('one failed source leaves its row empty and the others working', async () => {
  down = ['boe']
  const response = await request(app).get('/api/markets?group=rates')
  expect(response.status).toBe(200)
  expect(byId(response.body.rows)['uk-10-year']).toMatchObject({ value: null, change: null, asOf: null, points: [] })
  expect(response.body.rows.filter((row) => row.value !== null)).toHaveLength(4)
})

test('all sources failing gives 503', async () => {
  down = ['ecb', 'fed']
  expect((await request(app).get('/api/markets?group=fx')).status).toBe(503)
})

test('visitors share one call, and a source is asked again only after 6 hours', async () => {
  await Promise.all([getMarkets('fx'), getMarkets('fx')])
  clock += 5 * HOUR
  await getMarkets('fx')
  expect(callsTo('ecb')).toBe(1)
  clock += 2 * HOUR
  await getMarkets('fx')
  expect(callsTo('ecb')).toBe(2)
})

test('a failed source is asked again after 30 seconds, and its figures are back at once', async () => {
  down = ['ecb']
  await getMarkets('fx')
  clock += 29 * SECOND
  await getMarkets('fx')
  expect(callsTo('ecb')).toBe(1)
  down = []
  clock += SECOND
  expect((await getMarkets('fx'))[0].value).toBe(1.0707)
  expect(callsTo('ecb')).toBe(2)
})

test('a source that stays down is asked less and less often, down to every 15 minutes', async () => {
  down = ['ecb']
  await getMarkets('fx')
  for (const wait of [30, 60, 120, 240, 480, 900, 900]) {
    const calls = callsTo('ecb')
    clock += (wait - 1) * SECOND
    await getMarkets('fx')
    expect(callsTo('ecb')).toBe(calls)
    clock += SECOND
    await getMarkets('fx')
    expect(callsTo('ecb')).toBe(calls + 1)
  }
})

test('after a good answer the next failure starts at 30 seconds again', async () => {
  down = ['ecb']
  await getMarkets('fx')
  clock += 30 * SECOND
  await getMarkets('fx')
  down = []
  clock += 60 * SECOND
  await getMarkets('fx')
  down = ['ecb']
  clock += 6 * HOUR
  await getMarkets('fx')
  await new Promise(setImmediate) // old figures are answered at once, so let the failed refresh finish
  const calls = callsTo('ecb')
  clock += 30 * SECOND
  await getMarkets('fx')
  expect(callsTo('ecb')).toBe(calls + 1)
})

test('the last good figures stay, marked as stale, and are dropped after 7 days', async () => {
  await getMarkets('fx')
  down = ['ecb', 'fed']
  clock += 24 * HOUR
  expect((await getMarkets('fx'))[0]).toMatchObject({ value: 1.0707, stale: true })
  clock += 7 * 24 * HOUR
  expect((await getMarkets('fx'))[0].value).toBeNull()
})

test('a slow source does not hold back the others', async () => {
  const answer = fetch.getMockImplementation()
  let finish
  fetch.mockImplementation((url) => (fileFor(String(url)) === 'ecb' ? new Promise((resolve) => { finish = resolve }) : answer(url)))
  const rows = byId(await getMarkets('fx', 20))
  expect(rows.euro.value).toBeNull()
  expect(rows['dollar-index'].value).toBe(125.8799)
  finish({ ok: false, status: 503 })
})

test('each row has a short symbol for the first line of the panel', async () => {
  const [fx, rates] = await Promise.all([getMarkets('fx'), getMarkets('rates')])
  expect(fx.map((row) => row.symbol)).toEqual(['EURUSD', 'USDJPY', 'GBPUSD', 'USDCHF', 'USD'])
  expect(rates.map((row) => row.symbol)).toEqual(['US10Y', 'DE10Y', 'GB10Y', 'AU10Y', 'JP10Y'])
})

test('history goes back 10 years', async () => {
  await Promise.all([getMarkets('fx'), getMarkets('rates')])
  const urls = fetch.mock.calls.map(([url]) => String(url))
  expect(urls.filter((url) => url.includes('startPeriod=2016-12-'))).toHaveLength(2)
  expect(urls.some((url) => url.includes('/DEC/2016&'))).toBe(true)
  const years = urls.map((url) => url.match(/treasury-rates\.csv\/(\d{4})/)?.[1]).filter(Boolean)
  expect(years.sort()).toEqual(['2016', '2017', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'])
})

test('finished Treasury years are read once, only the current year is read again', async () => {
  await getMarkets('rates')
  fetch.mockClear()
  clock += 7 * HOUR
  await getMarkets('rates')
  const years = fetch.mock.calls.map(([url]) => String(url).match(/treasury-rates\.csv\/(\d{4})/)?.[1]).filter(Boolean)
  expect(years).toEqual(['2026'])
})

test('figures older than 13 months are thinned to one a week, newer ones stay daily', () => {
  const day = (index) => new Date(Date.UTC(2025, 9, 6) + index * 24 * HOUR).toISOString().slice(0, 10) // a Monday
  const points = Array.from({ length: 77 }, (_, index) => ({ date: day(index), value: index }))
  const kept = thin(points, '2025-11-17').map((point) => point.date)
  expect(kept.filter((date) => date < '2025-11-17')).toEqual(['2025-10-06', '2025-10-13', '2025-10-20', '2025-10-27', '2025-11-03', '2025-11-10'])
  expect(kept.filter((date) => date >= '2025-11-17')).toHaveLength(35)
})
