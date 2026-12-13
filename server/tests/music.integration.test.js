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
      if (created.value.status === 201) {
        expect(deletion.status).toBe('rejected')
        expect(deletion.reason.status).toBe(409)
        expect(stored.deletionState).toBe('active')
        expect(count).toBe(1)
      } else {
        expect(created.value.status).toBe(400)
        expect(deletion.status).toBe('fulfilled')
        expect(stored.deletionState).toBe('deleting')
        expect(count).toBe(0)
      }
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
})
