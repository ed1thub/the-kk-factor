const request = require('supertest')
const crypto = require('node:crypto')

const app = require('../src/app')
const env = require('../src/config/env')
const RefreshSession = require('../src/models/RefreshSession')
const User = require('../src/models/User')
const summary = require('../src/services/cmsSummary')
const { generateAccessToken } = require('../src/utils/tokens')

// Dashboard figures (T3.29): who may read them, and input checks. The figures themselves are
// checked on a real database in integration/cmsSummary.integration.cjs.
env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'
const PATH = '/api/admin/summary'

let count
beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists').mockResolvedValue({ _id: sessionId })
  count = jest.spyOn(User, 'countDocuments').mockRejectedValue(new Error('must not run'))
})
afterEach(() => jest.restoreAllMocks())

function get(path, role) {
  const req = request(app).get(path)
  if (!role) return req
  jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, role, name: 'Eve' })
  return req.set('Cookie', `accessToken=${generateAccessToken(userId, sessionId)}`)
}

test('the summary is refused without a login', async () => {
  expect((await get(PATH)).status).toBe(401)
})

test('the summary is refused for a Reader', async () => {
  expect((await get(PATH, 'reader')).status).toBe(403)
  expect(count).not.toHaveBeenCalled()
})

test.each([
  'timeZone=Mars/Base',
  'timeZone=',
  'timeZone=UTC&timeZone=UTC',
  'timeZone[$ne]=UTC',
  'limit=5',
])('the summary refuses ?%s', async (query) => {
  expect((await get(`${PATH}?${query}`, 'admin')).status).toBe(400)
  expect(count).not.toHaveBeenCalled()
})

test('the chart has 30 days that end today in the time zone', () => {
  const now = new Date('2026-12-28T20:00:00Z')
  const utc = summary.lastDays('UTC', now)
  expect(utc).toHaveLength(30)
  expect(utc[0]).toBe('2026-11-29')
  expect(utc.at(-1)).toBe('2026-12-28')
  expect(summary.lastDays('Australia/Melbourne', now).at(-1)).toBe('2026-12-29')
  // The clocks change in Melbourne on 04/10/2026: no day is missing or doubled.
  const spring = summary.lastDays('Australia/Melbourne', new Date('2026-10-10T00:00:00Z'))
  expect(new Set(spring).size).toBe(30)
  expect(spring).toContain('2026-10-04')
})
