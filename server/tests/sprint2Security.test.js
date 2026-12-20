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

const mongoose = require('mongoose')
const references = require('../src/services/mediaReferences')
function guardWrites() {
  return [
    jest.spyOn(Track, 'create'),
    jest.spyOn(Track, 'findByIdAndUpdate'),
    jest.spyOn(Track, 'findByIdAndDelete'),
    jest.spyOn(Playlist, 'create'),
    jest.spyOn(Playlist, 'findOneAndUpdate'),
    jest.spyOn(Playlist, 'findOneAndDelete'),
    jest.spyOn(mongoose.connection, 'transaction'),
    jest.spyOn(references, 'withMediaReference'),
    jest.spyOn(storage, 'generateReadUrl'),
  ].map(spy => spy.mockImplementation(() => {throw new Error('Unexpected operation')}))
}
test.each([
  ['reader','post','/api/tracks'],
  ['editor','post','/api/tracks'],
  ['reader','delete','/api/tracks/' + otherPlaylist],
  ['editor','delete','/api/tracks/' + otherPlaylist],
])('T2.19 %s denied track %s %s', async (role, method, path) => {
  User.findById.mockResolvedValue({_id:userId, role})
  const guards = guardWrites()
  const response = await request(app)[method](path).set('Cookie',cookie()).set('Origin',origin)
  expect(response.status).toBe(403)
  guards.forEach(spy => expect(spy).not.toHaveBeenCalled())
})
test.each([
  ['post','/api/tracks'],
  ['patch','/api/tracks/' + otherPlaylist],
  ['delete','/api/tracks/' + otherPlaylist],
  ['post','/api/playlists'],
  ['patch','/api/playlists/' + otherPlaylist],
  ['delete','/api/playlists/' + otherPlaylist],
  ['post','/api/media'],
])('T2.19 missing and untrusted Origin denied %s %s', async (method,path) => {
  User.findById.mockResolvedValue({_id:userId,role:path.includes('/playlists')?'reader':'admin'})
  const guards = guardWrites()
  const missing = await request(app)[method](path).set('Cookie',cookie())
  const untrusted = await request(app)[method](path).set('Cookie',cookie()).set('Origin','https://untrusted.invalid')
  expect(missing.status).toBe(403)
  expect(untrusted.status).toBe(403)
  guards.forEach(spy => expect(spy).not.toHaveBeenCalled())
})

const Article = require('../src/models/Article')
const cms = '/api/admin/articles'
const cmsDetail = cms + '/' + otherPlaylist
test.each([
  ['post',cms],
  ['patch',cmsDetail],
  ['post',cmsDetail + '/publish'],
  ['post',cmsDetail + '/unpublish'],
  ['delete',cmsDetail],
])('T2.19 CMS mutation denies anonymous and Reader %s %s', async (method,path) => {
  const write = jest.spyOn(Article,'create').mockImplementation(() => {throw new Error('Unexpected write')})
  const lookup = jest.spyOn(Article,'findOne').mockImplementation(() => {throw new Error('Unexpected lookup')})
  const anonymous = await request(app)[method](path).set('Origin',origin)
  const reader = await request(app)[method](path).set('Origin',origin).set('Cookie',cookie())
  expect(anonymous.status).toBe(401)
  expect(reader.status).toBe(403)
  expect(write).not.toHaveBeenCalled()
  expect(lookup).not.toHaveBeenCalled()
})
test.each([
  ['post',cms],
  ['patch',cmsDetail],
  ['post',cmsDetail + '/publish'],
  ['post',cmsDetail + '/unpublish'],
  ['delete',cmsDetail],
])('T2.19 CMS mutation rejects missing and untrusted Origin %s %s', async (method,path) => {
  User.findById.mockResolvedValue({_id:userId,role:'admin'})
  const missing = await request(app)[method](path).set('Cookie',cookie())
  const untrusted = await request(app)[method](path).set('Cookie',cookie()).set('Origin','https://untrusted.invalid')
  expect(missing.status).toBe(403)
  expect(untrusted.status).toBe(403)
})
test.each([
  ['post',cmsDetail + '/unpublish'],
  ['delete',cmsDetail],
])('T2.19 Editor denied Admin-only CMS mutation %s %s', async (method,path) => {
  User.findById.mockResolvedValue({_id:userId,role:'editor'})
  const response = await request(app)[method](path).set('Cookie',cookie()).set('Origin',origin)
  expect(response.status).toBe(403)
})

const { sanitizeCmsContent } = require('../src/utils/sanitizeCmsContent')
test.each([
  ['<p>Safe <strong>text</strong></p><script>testMarker()</script>', /<script/i],
  ['<p onclick="testMarker()">Safe <strong>text</strong></p>', /onclick/i],
  ['<p>Safe <strong>text</strong><a href="javascript:testMarker()">link</a></p>', /javascript:/i],
  ['<p>Safe <strong>text</strong></p><svg onload="testMarker()"></svg>', /onload/i],
])('T2.19 CMS sanitizer removes unsafe markup %s', (html, forbidden) => {
  const cleaned = sanitizeCmsContent(html)
  expect(cleaned).not.toMatch(forbidden)
  expect(cleaned).toContain('<strong>text</strong>')
  expect(cleaned).toContain('Safe')
})
test('T2.19 rejects script-only CMS content', () => {
  expect(() => sanitizeCmsContent('<script>testMarker()</script>')).toThrow(/empty after sanitisation/i)
})

const Station = require('../src/models/Station')
const radio = require('../src/services/radioBrowserClient')
const stationUuid = '123e4567-e89b-12d3-a456-426614174000'

function guardResourceOperations() {
  return [
    ...guardWrites(),
    jest.spyOn(Article, 'find'),
    jest.spyOn(Article, 'findOne'),
    jest.spyOn(Article, 'findById'),
    jest.spyOn(Article, 'create'),
    jest.spyOn(Article, 'findOneAndUpdate'),
    jest.spyOn(Article, 'deleteOne'),
    jest.spyOn(Media, 'findOne'),
    jest.spyOn(Media, 'create'),
    jest.spyOn(storage, 'uploadBlob'),
    jest.spyOn(Playlist, 'findOne'),
    jest.spyOn(Track, 'findById'),
    jest.spyOn(Station, 'exists'),
    jest.spyOn(Station, 'create'),
    jest.spyOn(Station, 'findOneAndDelete'),
    jest.spyOn(radio, 'getStation'),
  ].map(spy => spy.mockImplementation(() => { throw new Error('Unexpected resource operation') }))
}

// Complements the media and CMS mutation cases above; covers the remaining
// protected CMS/administration operations listed in merged OpenAPI.
test.each([
  ['get', '/api/admin/access'],
  ['get', cms],
  ['get', cmsDetail],
  ['get', cmsDetail + '/preview'],
  ['post', '/api/admin/radio/stations'],
  ['delete', '/api/admin/radio/stations/' + stationUuid],
])('T2.19 protected admin route denies visitor and Reader %s %s', async (method, path) => {
  const guards = guardResourceOperations()
  const visitor = await request(app)[method](path).set('Origin', origin)
  const reader = await request(app)[method](path).set('Origin', origin).set('Cookie', cookie())
  expect(visitor.status).toBe(401)
  expect(reader.status).toBe(403)
  guards.forEach(spy => expect(spy).not.toHaveBeenCalled())
})

test.each([
  ['admin', '/api/media/not-an-id'],
  ['admin', '/api/media?limit=51'],
  ['admin', '/api/media?page=0'],
  ['admin', '/api/media?limit=1&limit=2'],
  ['admin', cms + '/not-an-id/preview'],
  ['admin', cms + '?limit=101'],
  ['admin', cms + '?page=1001'],
  ['admin', cms + '?status=invalid'],
  ['admin', '/api/tracks/not-an-id'],
  ['reader', '/api/playlists/not-an-id'],
])('T2.19 invalid path or paging is rejected without resource access %s %s', async (role, path) => {
  User.findById.mockResolvedValue({ _id: userId, role })
  const guards = guardResourceOperations()
  const response = await request(app).get(path).set('Cookie', cookie())
  expect(response.status).toBe(400)
  guards.forEach(spy => expect(spy).not.toHaveBeenCalled())
})

test.each([
  ['admin', 'post', '/api/tracks'],
  ['admin', 'patch', '/api/tracks/' + otherPlaylist],
  ['reader', 'post', '/api/playlists'],
  ['reader', 'patch', '/api/playlists/' + otherPlaylist],
  ['admin', 'post', cms],
  ['admin', 'patch', cmsDetail],
  ['admin', 'post', '/api/media'],
  ['admin', 'post', '/api/admin/radio/stations'],
])('T2.19 malformed JSON returns 400 without a stack or write %s %s %s', async (role, method, path) => {
  User.findById.mockResolvedValue({ _id: userId, role })
  const guards = guardResourceOperations()
  const previousProduction = env.isProduction
  try {
    env.isProduction = true
    const response = await request(app)[method](path).set('Origin', origin).set('Cookie', cookie())
      .set('Content-Type', 'application/json').send('{"invalid":')
    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: expect.any(String) })
    guards.forEach(spy => expect(spy).not.toHaveBeenCalled())
  } finally {
    env.isProduction = previousProduction
  }
})
