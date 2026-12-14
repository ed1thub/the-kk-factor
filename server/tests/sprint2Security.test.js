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

const Playlist = require('../src/models/Playlist')
const Track = require('../src/models/Track')
const otherPlaylist = '507f1f77bcf86cd799439099'
const origin = 'http://localhost:5173'
const cookie = () => 'accessToken=' + generateAccessToken(userId, sessionId)

test('T2.19 playlist detail is scoped to authenticated owner', async () => {
  const lookup = jest.spyOn(Playlist, 'findOne').mockReturnValue({lean: async () => null})
  const response = await request(app).get('/api/playlists/' + otherPlaylist).set('Cookie', cookie())
  expect(response.status).toBe(404)
  expect(lookup).toHaveBeenCalledWith({_id: otherPlaylist, owner: userId})
})
test('T2.19 playlist update cannot target another owner', async () => {
  const update = jest.spyOn(Playlist, 'findOneAndUpdate').mockResolvedValue(null)
  const response = await request(app).patch('/api/playlists/' + otherPlaylist)
    .set('Cookie', cookie()).set('Origin', origin).send({name:'Test'})
  expect(response.status).toBe(404)
  expect(update).toHaveBeenCalledWith({_id: otherPlaylist, owner: userId}, {$set:{name:'Test'}}, expect.any(Object))
})
test('T2.19 playlist deletion is owner scoped', async () => {
  const remove = jest.spyOn(Playlist, 'findOneAndDelete').mockResolvedValue(null)
  const response = await request(app).delete('/api/playlists/' + otherPlaylist)
    .set('Cookie', cookie()).set('Origin', origin)
  expect(response.status).toBe(404)
  expect(remove).toHaveBeenCalledWith({_id: otherPlaylist, owner: userId})
})
test.each(['reader','editor'])('T2.19 %s cannot modify tracks', async role => {
  User.findById.mockResolvedValue({_id:userId, role})
  const update = jest.spyOn(Track, 'findByIdAndUpdate').mockImplementation(() => {throw new Error('Unexpected write')})
  const response = await request(app).patch('/api/tracks/' + otherPlaylist)
    .set('Cookie', cookie()).set('Origin', origin).send({title:'Test'})
  expect(response.status).toBe(403)
  expect(update).not.toHaveBeenCalled()
})

const ExternalArticle = require('../src/models/ExternalArticle')
const guardian = require('../src/services/guardianClient')

test.each([
  '/api/external-news?limit=51',
  '/api/external-news?limit=1&limit=2',
  '/api/external-news?category=invalid-category',
  '/api/external-news/article?id=https%3A%2F%2Fexample.invalid',
])('T2.19 rejects invalid external news input %s', async path => {
  const lookup = jest.spyOn(ExternalArticle, 'find').mockImplementation(() => {throw new Error('Unexpected lookup')})
  const detail = jest.spyOn(ExternalArticle, 'findOne').mockImplementation(() => {throw new Error('Unexpected lookup')})
  const upstream = jest.spyOn(guardian, 'fetchArticle').mockImplementation(() => {throw new Error('Unexpected provider call')})
  const response = await request(app).get(path)
  expect(response.status).toBe(400)
  expect(lookup).not.toHaveBeenCalled()
  expect(detail).not.toHaveBeenCalled()
  expect(upstream).not.toHaveBeenCalled()
})
test('T2.19 unavailable external article does not expose provider credentials', async () => {
  const previousKey = env.guardianApiKey
  const previousLimit = env.externalNewsOnDemandDailyLimit
  const controller = require('../src/controllers/externalNewsController')
  const marker = 'synthetic-provider-marker'
  try {
    env.guardianApiKey = marker
    env.externalNewsOnDemandDailyLimit = 1
    controller.resetOnDemandBudget()
    jest.spyOn(ExternalArticle, 'findOne').mockReturnValue({sort: () => ({lean: async () => null})})
    jest.spyOn(guardian, 'fetchArticle').mockRejectedValue(new guardian.GuardianError('Provider unavailable'))
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const response = await request(app).get('/api/external-news/article').query({id:'technology/2026/dec/09/headline'})
    expect(response.status).toBe(503)
    expect(response.text).not.toContain(marker)
    expect(response.body).toEqual({error:'This article is not available right now'})
  } finally {
    env.guardianApiKey = previousKey
    env.externalNewsOnDemandDailyLimit = previousLimit
    controller.resetOnDemandBudget()
  }
})
