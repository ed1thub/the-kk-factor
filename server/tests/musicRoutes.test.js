const request = require('supertest')
const crypto = require('node:crypto')
const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const Track = require('../src/models/Track')
const Playlist = require('../src/models/Playlist')
const { generateAccessToken } = require('../src/utils/tokens')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')
const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'
const itemId = '507f1f77bcf86cd799439013'
const origin = 'https://music.example.com'
env.clientOrigins.push(origin)

function login(role) {
  jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, role })
  return 'accessToken=' + generateAccessToken(userId, sessionId)
}
beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists').mockResolvedValue({ _id: sessionId })
  jest.spyOn(Playlist, 'countDocuments').mockResolvedValue(0)
})
afterEach(() => jest.restoreAllMocks())

test('public track catalogue is accessible', async () => {
  jest.spyOn(Track, 'find').mockReturnValue({
    sort: () => ({ limit: () => ({ lean: async () => [] }) }),
  })
  expect((await request(app).get('/api/tracks')).status).toBe(200)
})
test('the track list reads its media in one query and keeps the order (T1.20)', async () => {
  const Media = require('../src/models/Media')
  const storage = require('../src/services/blobStorage')
  const id = n => String(n).padStart(24, '0')
  const tracks = Array.from({ length: 7 }, (_, n) => ({ _id: id(n), title: 'T' + n, audio: id(n + 50), licence: {} }))
  jest.spyOn(Track, 'find').mockReturnValue({ sort: () => ({ limit: () => ({ lean: async () => tracks }) }) })
  // The media of track 3 is gone.
  const lookup = jest.spyOn(Media, 'find').mockReturnValue({
    lean: async () => tracks.filter((_, n) => n !== 3).reverse().map(track => ({ _id: track.audio, blobName: 'blob-' + track.title })),
  })
  jest.spyOn(storage, 'generateReadUrl').mockImplementation(async name => 'https://example.com/' + name)
  const res = await request(app).get('/api/tracks')
  expect(lookup).toHaveBeenCalledTimes(1)
  expect(res.body.map(track => track.audioUrl)).toEqual(tracks.map((track, n) => n === 3 ? null : 'https://example.com/blob-' + track.title))
})
test('anonymous playlist access is denied', async () => {
  expect((await request(app).get('/api/playlists')).status).toBe(401)
})
test.each(['reader', 'editor'])('track writes deny %s', async role => {
  const cookie = login(role)
  expect((await request(app).post('/api/tracks').set('Cookie', cookie).set('Origin', origin).send({})).status).toBe(403)
})
test('playlist owner cannot be supplied by client', async () => {
  const cookie = login('reader')
  expect((await request(app).post('/api/playlists').set('Cookie', cookie).set('Origin', origin).send({ name: 'Test', owner: itemId })).status).toBe(400)
})
test('playlist write rejects untrusted origin', async () => {
  const cookie = login('reader')
  expect((await request(app).post('/api/playlists').set('Cookie', cookie).set('Origin', 'https://untrusted.example.com').send({ name: 'Test' })).status).toBe(403)
})
test('playlist read filters by authenticated owner', async () => {
  const cookie = login('reader')
  const lookup = jest.spyOn(Playlist, 'findOne').mockReturnValue({ lean: async () => null })
  expect((await request(app).get('/api/playlists/' + itemId).set('Cookie', cookie)).status).toBe(404)
  expect(lookup).toHaveBeenCalledWith({ _id: itemId, owner: userId })
})
test('playlist update filters by authenticated owner', async () => {
  const cookie = login('reader')
  const lookup = jest.spyOn(Playlist, 'findOneAndUpdate').mockResolvedValue(null)
  expect((await request(app).patch('/api/playlists/' + itemId).set('Cookie', cookie).set('Origin', origin).send({ name: 'Test' })).status).toBe(404)
  expect(lookup).toHaveBeenCalledWith({ _id: itemId, owner: userId }, { $set: { name: 'Test' } }, { new: true, runValidators: true })
})
test('playlist deletion filters by authenticated owner', async () => {
  const cookie = login('reader')
  const lookup = jest.spyOn(Playlist, 'findOneAndDelete').mockResolvedValue(null)
  expect((await request(app).delete('/api/playlists/' + itemId).set('Cookie', cookie).set('Origin', origin)).status).toBe(404)
  expect(lookup).toHaveBeenCalledWith({ _id: itemId, owner: userId })
})
test('playlist rejects missing track references', async () => {
  const cookie = login('reader')
  jest.spyOn(require('mongoose').connection, 'transaction').mockImplementation(fn => fn({}))
  jest.spyOn(Track, 'updateMany').mockResolvedValue({ matchedCount: 0 })
  expect((await request(app).post('/api/playlists').set('Cookie', cookie).set('Origin', origin).send({ name: 'Test', tracks: [itemId] })).status).toBe(400)
})
test('track creation rejects missing licence', async () => {
  const cookie = login('admin')
  expect((await request(app).post('/api/tracks').set('Cookie', cookie).set('Origin', origin).send({ title: 'Test', artist: 'Test', audio: itemId })).status).toBe(400)
})
test('playlist creation assigns owner on server', async () => {
  const cookie = login('reader')
  const create = jest.spyOn(Playlist, 'create').mockResolvedValue({ _id: itemId, name: 'Test', tracks: [] })
  const res = await request(app).post('/api/playlists').set('Cookie', cookie).set('Origin', origin).send({ name: 'Test' })
  expect(res.status).toBe(201)
  expect(create).toHaveBeenCalledWith({ name: 'Test', owner: userId })
  expect(res.body).toEqual({ id: itemId, name: 'Test', tracks: [] })
})

test.each([[99, 201], [100, 409]])('a reader with %i playlists gets %i for a new one', async (count, status) => {
  const cookie = login('reader')
  Playlist.countDocuments.mockResolvedValue(count)
  const create = jest.spyOn(Playlist, 'create').mockResolvedValue({ _id: itemId, name: 'Test', tracks: [] })
  const res = await request(app).post('/api/playlists').set('Cookie', cookie).set('Origin', origin).send({ name: 'Test' })
  expect(res.status).toBe(status)
  expect(Playlist.countDocuments).toHaveBeenCalledWith({ owner: userId })
  expect(create).toHaveBeenCalledTimes(status === 201 ? 1 : 0)
})
test('playlist reference lock and insert share a transaction session', async () => {
  const cookie = login('reader')
  const session = {}
  jest.spyOn(require('mongoose').connection, 'transaction').mockImplementation(fn => fn(session))
  const lock = jest.spyOn(Track, 'updateMany').mockResolvedValue({ matchedCount: 1 })
  const create = jest.spyOn(Playlist, 'create').mockResolvedValue([{ _id: itemId, name: 'Test', tracks: [itemId, itemId] }])
  const res = await request(app).post('/api/playlists').set('Cookie', cookie).set('Origin', origin).send({ name: 'Test', tracks: [itemId, itemId] })
  expect(res.status).toBe(201)
  expect(lock).toHaveBeenCalledWith({ _id: { $in: [itemId] } }, { $inc: { referenceVersion: 1 } }, { session, timestamps: false })
  expect(create).toHaveBeenCalledWith([{ name: 'Test', tracks: [itemId, itemId], owner: userId }], { session })
  expect(res.body.tracks).toEqual([itemId, itemId])
})
test('track deletion and playlist cleanup share a transaction session', async () => {
  const cookie = login('admin')
  const session = {}
  jest.spyOn(require('mongoose').connection, 'transaction').mockImplementation(fn => fn(session))
  const remove = jest.spyOn(Track, 'findByIdAndDelete').mockResolvedValue({ _id: itemId })
  const cleanup = jest.spyOn(Playlist, 'updateMany').mockResolvedValue({ matchedCount: 1 })
  const res = await request(app).delete('/api/tracks/' + itemId).set('Cookie', cookie).set('Origin', origin)
  expect(res.status).toBe(204)
  expect(remove).toHaveBeenCalledWith(itemId, { session })
  expect(cleanup).toHaveBeenCalledWith({ tracks: itemId }, { $pull: { tracks: itemId } }, { session })
})
test('missing track deletion does not modify playlists', async () => {
  const cookie = login('admin')
  jest.spyOn(require('mongoose').connection, 'transaction').mockImplementation(fn => fn({}))
  jest.spyOn(Track, 'findByIdAndDelete').mockResolvedValue(null)
  const cleanup = jest.spyOn(Playlist, 'updateMany').mockResolvedValue({ matchedCount: 0 })
  const res = await request(app).delete('/api/tracks/' + itemId).set('Cookie', cookie).set('Origin', origin)
  expect(res.status).toBe(404)
  expect(cleanup).not.toHaveBeenCalled()
})

test('track creation uses shared media transaction and returns a signed URL', async () => {
  const cookie = login('admin')
  const Media = require('../src/models/Media')
  const references = require('../src/services/mediaReferences')
  const storage = require('../src/services/blobStorage')
  const session = {}
  const data = { title: 'Test', artist: 'Test', audio: itemId, licence: { name: 'CC BY', sourceUrl: 'https://example.com/licence', attribution: 'Test' } }
  const guard = jest.spyOn(references, 'withMediaReference').mockImplementation((id, kind, fn) => fn(session))
  const create = jest.spyOn(Track, 'create').mockResolvedValue([{ ...data, _id: itemId }])
  jest.spyOn(Media, 'find').mockReturnValue({ lean: async () => [{ _id: itemId, blobName: 'test-blob' }] })
  jest.spyOn(storage, 'generateReadUrl').mockResolvedValue('https://example.com/audio?test=1')
  const res = await request(app).post('/api/tracks').set('Cookie', cookie).set('Origin', origin).send(data)
  expect(res.status).toBe(201)
  expect(guard).toHaveBeenCalledWith(itemId, 'audio', expect.any(Function))
  expect(create).toHaveBeenCalledWith([{ ...data, addedBy: userId }], { session })
  expect(res.body.audioUrl).toBe('https://example.com/audio?test=1')
  expect(res.headers['cache-control']).toBe('no-store')
})

test('track audio update uses the same transaction session', async () => {
  const cookie = login('admin')
  const references = require('../src/services/mediaReferences')
  const Media = require('../src/models/Media')
  const session = {}
  const guard = jest.spyOn(references, 'withMediaReference').mockImplementation((id, kind, fn) => fn(session))
  const update = jest.spyOn(Track, 'findByIdAndUpdate').mockResolvedValue({ _id: itemId, audio: itemId, licence: {} })
  jest.spyOn(Media, 'find').mockReturnValue({ lean: async () => [] })
  const res = await request(app).patch('/api/tracks/' + itemId).set('Cookie', cookie).set('Origin', origin).send({ audio: itemId })
  expect(res.status).toBe(200)
  expect(guard).toHaveBeenCalledWith(itemId, 'audio', expect.any(Function))
  expect(update).toHaveBeenCalledWith(itemId, { $set: { audio: itemId } }, { new: true, runValidators: true, session })
  expect(res.body.audioUrl).toBeNull()
})
test('unavailable media reference rejects track update without writing', async () => {
  const cookie = login('admin')
  const references = require('../src/services/mediaReferences')
  jest.spyOn(references, 'withMediaReference').mockRejectedValue(Object.assign(new Error('Invalid media reference'), { status: 400 }))
  const update = jest.spyOn(Track, 'findByIdAndUpdate').mockResolvedValue(null)
  const res = await request(app).patch('/api/tracks/' + itemId).set('Cookie', cookie).set('Origin', origin).send({ audio: itemId })
  expect(res.status).toBe(400)
  expect(update).not.toHaveBeenCalled()
})
test('track response does not expose storage metadata when signing fails', async () => {
  const Media = require('../src/models/Media')
  const storage = require('../src/services/blobStorage')
  jest.spyOn(Track, 'findById').mockReturnValue({ lean: async () => ({ _id: itemId, audio: itemId, licence: {}, title: 'Test' }) })
  jest.spyOn(Media, 'find').mockReturnValue({ lean: async () => [{ _id: itemId, blobName: 'private-blob' }] })
  jest.spyOn(storage, 'generateReadUrl').mockRejectedValue(Object.assign(new Error('Unavailable'), { status: 503 }))
  const res = await request(app).get('/api/tracks/' + itemId)
  expect(res.status).toBe(200)
  expect(res.body.audioUrl).toBeNull()
  expect(res.body).not.toHaveProperty('blobName')
  expect(res.headers['cache-control']).toBe('no-store')
})

test.each([
  { name: { $ne: null } },
  { tracks: [{ $ne: null }] },
  { $set: { owner: itemId } },
  { owner: itemId },
])('playlist patch rejects injected fields or operators: %j', async body => {
  const cookie = login('reader')
  const update = jest.spyOn(Playlist, 'findOneAndUpdate').mockResolvedValue(null)
  const res = await request(app).patch('/api/playlists/' + itemId).set('Cookie', cookie).set('Origin', origin).send(body)
  expect(res.status).toBe(400)
  expect(update).not.toHaveBeenCalled()
})
