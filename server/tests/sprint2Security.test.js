const request = require('supertest')
const crypto = require('node:crypto')
const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const Media = require('../src/models/Media')
const storage = require('../src/services/blobStorage')
const { generateAccessToken } = require('../src/utils/tokens')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')
const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'
beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists').mockResolvedValue({_id: sessionId})
  jest.spyOn(User, 'findById').mockResolvedValue({_id: userId, role: 'reader'})
  jest.spyOn(Media, 'find').mockImplementation(() => { throw new Error('Unexpected media lookup') })
  jest.spyOn(storage, 'generateReadUrl').mockImplementation(() => { throw new Error('Unexpected signing') })
})
afterEach(() => jest.restoreAllMocks())
test.each([
  ['get', '/api/media'],
  ['get', '/api/media/507f1f77bcf86cd799439013'],
  ['post', '/api/media'],
])('T2.19 anonymous and Reader denied %s %s', async (method, path) => {
  const anonymous = await request(app)[method](path).set('Origin', 'http://localhost:5173')
  expect(anonymous.status).toBe(401)
  const reader = await request(app)[method](path)
    .set('Origin', 'http://localhost:5173')
    .set('Cookie', 'accessToken=' + generateAccessToken(userId, sessionId))
  expect(reader.status).toBe(403)
  expect(Media.find).not.toHaveBeenCalled()
  expect(storage.generateReadUrl).not.toHaveBeenCalled()
})
