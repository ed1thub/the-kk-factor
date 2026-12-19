const mongoose = require('mongoose')
const os = require('node:os')
const { randomUUID } = require('node:crypto')
const request = require('supertest')
const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const Media = require('../src/models/Media')
const Article = require('../src/models/Article')
const Track = require('../src/models/Track')
const Playlist = require('../src/models/Playlist')
const { prepareMediaDeletion } = require('../src/services/mediaDeletion')
const { generateAccessToken } = require('../src/utils/tokens')

const integration = process.env.RUN_MUSIC_INTEGRATION === '1' ? describe : describe.skip
const databaseName = 'kkfactor_music_test_' + randomUUID().replaceAll('-', '')
const owner = new mongoose.Types.ObjectId()
const sid = new mongoose.Types.ObjectId()
const origin = 'https://music-integration.example.com'
const licence = { name: 'Test licence', sourceUrl: 'https://example.com/licence', attribution: 'Synthetic fixture' }

integration('Music reference concurrency (T2.05)', () => {
  beforeAll(async () => {
    await mongoose.connect('mongodb://127.0.0.1:27018/' + databaseName + '?replicaSet=kkfactor-rs&directConnection=true', {
      serverSelectionTimeoutMS: 5000, runtimeAdapters: { os },
    })
    await Promise.all([Media.init(), Article.init(), Track.init(), Playlist.init()])
    env.jwtAccessSecret = randomUUID() + randomUUID()
    env.jwtRefreshSecret = randomUUID() + randomUUID()
    env.clientOrigins.push(origin)
    env.azureStorageMode = 'disabled'
  }, 15000)
  afterEach(() => jest.restoreAllMocks())
  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName) {
        await mongoose.connection.dropDatabase()
      }
    } finally {
      await mongoose.disconnect()
    }
  }, 15000)

  function auth() {
    jest.spyOn(RefreshSession, 'exists').mockResolvedValue({ _id: sid })
    jest.spyOn(User, 'findById').mockResolvedValue({ _id: owner, role: 'admin' })
    return 'accessToken=' + generateAccessToken(String(owner), String(sid))
  }
  async function media(kind = 'audio') {
    return Media.create({ blobName: randomUUID(), originalName: kind === 'audio' ? 'test.mp3' : 'test.png', kind, contentType: kind === 'audio' ? 'audio/mpeg' : 'image/png', sizeBytes: 1024, uploadedBy: owner })
  }
  function createTrack(cookie, audio) {
    return request(app).post('/api/tracks').set('Cookie', cookie).set('Origin', origin).send({ title: 'Test', artist: 'Test', audio: String(audio), licence })
  }

  test('rejects image media as audio through the actual API', async () => {
    const cookie = auth()
    const image = await media('image')
    expect((await createTrack(cookie, image._id)).status).toBe(400)
    expect(await Track.countDocuments({ audio: image._id })).toBe(0)
  })

  test('track creation and media deletion cannot leave a dangling reference', async () => {
    const cookie = auth()
    for (let i = 0; i < 5; i += 1) {
      const audio = await media()
      const [created, deletion] = await Promise.allSettled([createTrack(cookie, audio._id), prepareMediaDeletion(audio._id)])
      expect(created.status).toBe('fulfilled')
      const stored = await Media.findById(audio._id).select('+deletionState').lean()
      const count = await Track.countDocuments({ audio: audio._id })
      const outcome = [created.value.status, deletion.status, deletion.reason?.status ?? null, stored.deletionState, count]
      expect([[201, 'rejected', 409, 'active', 1], [400, 'fulfilled', null, 'deleting', 0]]).toContainEqual(outcome)
    }
  }, 60000)

  test('playlist creation racing track deletion leaves no dangling track', async () => {
    const cookie = auth()
    for (let i = 0; i < 5; i += 1) {
      const audio = await media()
      const track = await Track.create({ title: 'Test', artist: 'Test', audio: audio._id, licence, addedBy: owner })
      const remove = request(app).delete('/api/tracks/' + track.id).set('Cookie', cookie).set('Origin', origin)
      // Use a reader for playlist requests and admin for track deletion.
      // Distinguish roles by authenticated user ID, not request timing.
      const reader = new mongoose.Types.ObjectId()
      const readerSid = new mongoose.Types.ObjectId()
      User.findById.mockImplementation(async id => String(id) === String(reader) ? { _id: reader, role: 'reader' } : { _id: owner, role: 'admin' })
      const readerCookie = 'accessToken=' + generateAccessToken(String(reader), String(readerSid))
      const create = request(app).post('/api/playlists').set('Cookie', readerCookie).set('Origin', origin).send({ name: 'Race', tracks: [track.id] })
      const [deleted, playlist] = await Promise.all([remove, create])
      expect(deleted.status).toBe(204)
      expect([201, 400]).toContain(playlist.status)
      expect(await Track.exists({ _id: track._id })).toBeNull()
      expect(await Playlist.countDocuments({ tracks: track._id })).toBe(0)
    }
  }, 60000)

  test('T2.19 track audio update racing media deletion preserves a valid reference', async () => {
    const cookie = auth()
    for (let i = 0; i < 5; i += 1) {
      const original = await media()
      const replacement = await media()
      const track = await Track.create({ title: 'Test', artist: 'Test', audio: original._id, licence, addedBy: owner })
      const update = request(app).patch('/api/tracks/' + track.id).set('Cookie', cookie).set('Origin', origin).send({ audio: String(replacement._id) })
      const [updated, deletion] = await Promise.allSettled([update, prepareMediaDeletion(replacement._id)])
      expect(updated.status).toBe('fulfilled')
      const stored = await Track.findById(track._id).lean()
      const target = await Media.findById(replacement._id).select('+deletionState').lean()
      const outcome = [updated.value.status, deletion.status, deletion.reason?.status ?? null, target.deletionState, String(stored.audio)]
      expect([
        [200, 'rejected', 409, 'active', String(replacement._id)],
        [400, 'fulfilled', null, 'deleting', String(original._id)],
      ]).toContainEqual(outcome)
      expect(await Media.exists({ _id: stored.audio, deletionState: 'active' })).not.toBeNull()
    }
  }, 60000)

  test('T2.19 playlist update racing track deletion leaves no dangling track', async () => {
    const adminCookie = auth()
    for (let i = 0; i < 5; i += 1) {
      const audio = await media()
      const track = await Track.create({ title: 'Test', artist: 'Test', audio: audio._id, licence, addedBy: owner })
      const reader = new mongoose.Types.ObjectId()
      const readerSid = new mongoose.Types.ObjectId()
      const playlist = await Playlist.create({ name: 'Race update', owner: reader, tracks: [] })
      User.findById.mockImplementation(async id => String(id) === String(reader) ? { _id: reader, role: 'reader' } : { _id: owner, role: 'admin' })
      const readerCookie = 'accessToken=' + generateAccessToken(String(reader), String(readerSid))
      const update = request(app).patch('/api/playlists/' + playlist.id).set('Cookie', readerCookie).set('Origin', origin).send({ tracks: [track.id] })
      const remove = request(app).delete('/api/tracks/' + track.id).set('Cookie', adminCookie).set('Origin', origin)
      const [updated, deleted] = await Promise.all([update, remove])
      expect([200, 400]).toContain(updated.status)
      expect(deleted.status).toBe(204)
      expect(await Track.exists({ _id: track._id })).toBeNull()
      const stored = await Playlist.findById(playlist._id).lean()
      expect(String(stored.owner)).toBe(String(reader))
      expect(stored.tracks).toHaveLength(0)
      expect(await Playlist.countDocuments({ tracks: track._id })).toBe(0)
    }
  }, 60000)
})
