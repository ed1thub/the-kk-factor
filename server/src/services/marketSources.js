// Daily exchange rates and 10-year government bond yields from their official publishers (T2.24).
// No key is needed. Each publisher allows reuse with credit; the terms are listed in
// docs/test-evidence/sprint-2/t2.24-markets-panel.md.

const DAY_MS = 24 * 60 * 60 * 1000
const HISTORY_DAYS = 3660 // ten years, plus a few days for holidays and late publication
const DAILY_DAYS = 400 // newer figures stay daily, older ones are thinned to one a week
const TIMEOUT_MS = 20000
const REFRESH_MS = 6 * 60 * 60 * 1000
const FIRST_RETRY_MS = 30 * 1000 // doubles after every failure in a row, up to MAX_RETRY_MS
const MAX_RETRY_MS = 15 * 60 * 1000
const KEEP_MS = 7 * DAY_MS

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const isoDate = (time) => new Date(time).toISOString().slice(0, 10)

// Reads the date forms the publishers use and returns YYYY-MM-DD, or null for anything else.
function toIsoDate(text) {
  const value = text.trim()
  let match = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
  if (match) return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`

  match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/) // US order: month first
  if (match) return `${match[3]}-${match[1]}-${match[2]}`

  match = value.match(/^(\d{1,2})[- ]([A-Za-z]{3})[- ](\d{2}|\d{4})$/)
  const month = match ? MONTHS.indexOf(match[2].toUpperCase()) + 1 : 0
  if (!month) return null
  return `${match[3].padStart(4, '20')}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}`
}

// Pairs of [date text, value text] to points, oldest first. Lines without a date and a number
// (headings, holidays, "ND", "-") are skipped. A page with no figures at all is an error.
function toPoints(pairs) {
  const byDate = new Map()
  for (const [dateText = '', valueText = ''] of pairs) {
    const date = toIsoDate(dateText)
    const value = valueText.trim() === '' ? NaN : Number(valueText)
    if (date && Number.isFinite(value)) byDate.set(date, value)
  }
  if (!byDate.size) throw new Error('No market figures in the answer')
  return [...byDate].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date))
}

const lines = (text) => text.replace(/^\uFEFF/, '').split(/\r?\n/)

function parseCsv(text, column) {
  return toPoints(lines(text).map((line) => {
    const cells = line.split(',')
    return [cells[0], cells[column]]
  }))
}

// US Treasury: the column position is read from the heading, because maturities are added over time.
function parseTreasury(text) {
  const column = lines(text)[0].split(',').findIndex((name) => name.replaceAll('"', '').trim() === '10 Yr')
  if (column < 0) throw new Error('No 10-year column in the answer')
  return parseCsv(text, column)
}

const parseBundesbank = (text) =>
  toPoints(lines(text).map((line) => line.split(';')).map(([date, value = '']) => [date, value.replace(',', '.')]))

const parseFed = (html) =>
  toPoints([...html.matchAll(/<th[^>]*>\s*(\d{1,2}-[A-Z]{3}-\d{2})\s*<\/th>\s*<td[^>]*>([^<]*)<\/td>/g)]
    .map((match) => [match[1], match[2]]))

// ECB reference rates are per euro. The dollar pairs are calculated from the same day's rates.
// Columns are found by the series name in the first line, for example BBEX3.D.USD.EUR.BB.AC.000.
function parseEuroRates(text) {
  const [heading, ...body] = lines(text).map((line) => line.split(';'))
  const column = (currency) => heading.indexOf(`BBEX3.D.${currency}.EUR.BB.AC.000`)
  const columns = Object.fromEntries(['USD', 'JPY', 'GBP', 'CHF'].map((currency) => [currency, column(currency)]))
  const rates = {}
  for (const cells of body) {
    rates[cells[0]] = Object.fromEntries(Object.entries(columns).map(([currency, at]) => [currency, Number((cells[at] || 'NaN').replace(',', '.'))]))
  }
  const series = (calculate) => toPoints(Object.entries(rates).map(([date, day]) => {
    const value = calculate(day)
    return [date, Number.isFinite(value) ? value.toFixed(6) : '']
  }))
  return {
    euro: series((day) => day.USD),
    yen: series((day) => day.JPY / day.USD),
    pound: series((day) => day.USD / day.GBP),
    'swiss-franc': series((day) => day.CHF / day.USD),
  }
}

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' })
  if (!response.ok) throw new Error(`Market source answered ${response.status}`)
  return response.text()
}

const daysAgo = (days) => isoDate(Date.now() - days * DAY_MS)
const since = () => daysAgo(HISTORY_DAYS)

// Keeps every point from a date on, and the first point of each week (Monday to Sunday) before it.
// The chart is about 300 px wide, so ten years of daily figures would only make the answer larger.
function thin(points, dailyFrom) {
  const week = (date) => Math.floor((Date.parse(date) / DAY_MS + 3) / 7)
  return points.filter((point, index) =>
    point.date >= dailyFrom || index === 0 || week(point.date) !== week(points[index - 1].date))
}

const treasuryYear = (year) =>
  get(`https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`)

const treasuryYears = {}

const joined = (...parts) => toPoints(parts.flat().map(({ date, value }) => [date, String(value)]))

// Each load() returns { row id: points }.
const SOURCES = {
  ecb: {
    name: 'ECB reference rates, via Deutsche Bundesbank',
    url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html',
    // Read from the Bundesbank's copy: the ECB's own data service took 19 s to over 30 s on 22/12/2026.
    load: async () => parseEuroRates(await get(`https://api.statistiken.bundesbank.de/rest/data/BBEX3/D.USD+JPY+GBP+CHF.EUR.BB.AC.000?format=csv&startPeriod=${since()}`)),
  },
  fed: {
    name: 'Federal Reserve Board',
    url: 'https://www.federalreserve.gov/releases/h10/summary/jrxwtfb_nb.htm',
    load: async () => ({ 'dollar-index': parseFed(await get('https://www.federalreserve.gov/releases/h10/summary/jrxwtfb_nb.htm')) }),
  },
  treasury: {
    name: 'US Department of the Treasury',
    url: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve',
    // One file per calendar year. Finished years do not change, so they are kept after the first read.
    // In the first days of January the new file has no figures yet.
    load: async () => {
      const year = new Date(Date.now()).getUTCFullYear()
      const past = []
      for (let old = Number(since().slice(0, 4)); old < year; old += 1) past.push(old)
      const [current, ...finished] = await Promise.all([
        treasuryYear(year).then(parseTreasury).catch((error) => {
          if (new Date(Date.now()).getUTCMonth() === 0) return []
          throw error
        }),
        ...past.map(async (old) => (treasuryYears[old] ??= parseTreasury(await treasuryYear(old)))),
      ])
      return { 'us-10-year': joined(...finished, current) }
    },
  },
  bundesbank: {
    name: 'Deutsche Bundesbank',
    url: 'https://www.bundesbank.de/en/statistics/money-and-capital-markets/interest-rates-and-yields',
    load: async () => ({ 'germany-10-year': parseBundesbank(await get(`https://api.statistiken.bundesbank.de/rest/data/BBSIS/D.I.ZST.ZI.EUR.S1311.B.A604.R10XX.R.A.A._Z._Z.A?format=csv&startPeriod=${since()}`)) }),
  },
  boe: {
    name: 'Bank of England',
    url: 'https://www.bankofengland.co.uk/statistics/yield-curves',
    load: async () => {
      const [year, month, day] = since().split('-')
      const from = `${day}/${MONTHS[month - 1]}/${year}`
      return { 'uk-10-year': parseCsv(await get(`https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&Datefrom=${from}&Dateto=now&SeriesCodes=IUDMNPY&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N`), 1) }
    },
  },
  rba: {
    name: 'Reserve Bank of Australia',
    url: 'https://www.rba.gov.au/statistics/tables/',
    load: async () => ({ 'australia-10-year': parseCsv(await get('https://www.rba.gov.au/statistics/tables/csv/f2-data.csv'), 4) }),
  },
  mof: {
    name: 'Japan Ministry of Finance',
    url: 'https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/index.htm',
    // The history file ends last month; the short file has this month.
    load: async () => {
      const base = 'https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/'
      const [history, month] = await Promise.all([get(`${base}historical/jgbcme_all.csv`), get(`${base}jgbcme.csv`)])
      let current = []
      try { current = parseCsv(month, 10) } catch { /* no business day yet this month */ }
      return { 'japan-10-year': joined(parseCsv(history, 10), current) }
    },
  },
}

const GROUPS = {
  fx: [
    { id: 'euro', symbol: 'EURUSD', name: 'EURO', source: 'ecb' },
    { id: 'yen', symbol: 'USDJPY', name: 'YEN', source: 'ecb' },
    { id: 'pound', symbol: 'GBPUSD', name: 'POUND', source: 'ecb' },
    { id: 'swiss-franc', symbol: 'USDCHF', name: 'SWISS FRANC', source: 'ecb' },
    { id: 'dollar-index', symbol: 'USD', name: 'BROAD $ INDEX', source: 'fed' },
  ],
  rates: [
    { id: 'us-10-year', symbol: 'US10Y', name: 'U.S. 10 YR', source: 'treasury' },
    { id: 'germany-10-year', symbol: 'DE10Y', name: 'GERMANY 10 YR', source: 'bundesbank' },
    { id: 'uk-10-year', symbol: 'GB10Y', name: 'U.K. 10 YR', source: 'boe' },
    { id: 'australia-10-year', symbol: 'AU10Y', name: 'AUSTRALIA 10 YR', source: 'rba' },
    { id: 'japan-10-year', symbol: 'JP10Y', name: 'JAPAN 10 YR', source: 'mof' },
  ],
}

// Last good answer per source, kept in memory.
// shortcut: lost on a restart and not shared between instances; use a shared store if the API is scaled out.
const states = {}

// Does not ask a source while its data is under 6 hours old. After a failure it waits 30 seconds, then
// 1, 2, 4 and 8 minutes, then 15, so a short fault clears quickly and a publisher that is down is not
// flooded. The number of visitors never changes how often a publisher is called.
function refresh(key) {
  const state = (states[key] ??= { data: null, loadedAt: 0, triedAt: 0, failures: 0, pending: null })
  const now = Date.now()
  if (state.pending) return state.pending
  const wait = state.failures ? Math.min(FIRST_RETRY_MS * 2 ** (state.failures - 1), MAX_RETRY_MS) : 0
  if (now - state.loadedAt < REFRESH_MS || now - state.triedAt < wait) return null
  state.triedAt = now
  state.pending = SOURCES[key].load()
    .then((data) => {
      const dailyFrom = daysAgo(DAILY_DAYS)
      state.data = Object.fromEntries(Object.entries(data).map(([id, points]) => [id, thin(points, dailyFrom)]))
      state.loadedAt = Date.now()
      state.failures = 0
    })
    .catch((error) => {
      state.failures += 1
      console.warn(`Market source ${key} failed: ${error.message}`)
    })
    .finally(() => { state.pending = null })
  return state.pending
}

const round = (value) => Number(value.toFixed(6))

function toRow({ id, symbol, name, source: key }) {
  const { name: sourceName, url } = SOURCES[key]
  const state = states[key]
  const age = Date.now() - (state?.loadedAt ?? 0)
  const from = since()
  const points = age < KEEP_MS ? (state.data?.[id] ?? []).filter((point) => point.date >= from) : []
  const row = { id, symbol, name, source: { name: sourceName, url }, value: null, change: null, changePercent: null, asOf: null, stale: false, points }
  if (points.length < 2) return { ...row, points: [] }
  const { date, value } = points.at(-1)
  const previous = points.at(-2).value
  const change = value - previous
  return {
    ...row,
    value,
    change: round(change),
    changePercent: previous === 0 ? null : round((change / Math.abs(previous)) * 100),
    asOf: date,
    stale: age >= REFRESH_MS + MAX_RETRY_MS,
  }
}

// Rows of one group. Waits for sources without data, but no longer than waitMs: one slow
// publisher must not hold back the others. Old data is shown at once while it refreshes.
async function getMarkets(group, waitMs = 8000) {
  const keys = [...new Set(GROUPS[group].map((row) => row.source))]
  const waiting = keys.map((key) => {
    const pending = refresh(key)
    return states[key].data ? null : pending
  })
  let timer
  await Promise.race([Promise.all(waiting), new Promise((resolve) => { timer = setTimeout(resolve, waitMs) })])
  clearTimeout(timer)
  return GROUPS[group].map(toRow)
}

// Loads everything after a start, so the first reader does not wait.
function warmUpMarkets() {
  for (const key of Object.keys(SOURCES)) refresh(key)
}

function resetMarkets() {
  for (const key of Object.keys(states)) delete states[key]
  for (const year of Object.keys(treasuryYears)) delete treasuryYears[year]
}

module.exports = {
  GROUPS, getMarkets, warmUpMarkets, resetMarkets,
  toIsoDate, parseCsv, parseTreasury, parseBundesbank, parseFed, parseEuroRates, thin,
}
