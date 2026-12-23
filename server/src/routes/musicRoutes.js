const { Router } = require('express')
const mongoose = require('mongoose')
const Track = require('../models/Track')
const Playlist = require('../models/Playlist')
const Media = require('../models/Media')
const storage = require('../services/blobStorage')
const references = require('../services/mediaReferences')
const authenticate = require('../middleware/authenticate')
const authorize = require('../middleware/authorize')
const { isObjectId } = require('../utils/listQuery')

const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const str = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max
const httpsUrl = value => {
  if (!str(value, 2048)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}
const validLicence = value => plain(value) &&
  Object.keys(value).length === 3 && str(value.name, 200) &&
  httpsUrl(value.sourceUrl) && typeof value.attribution === 'string' &&
  value.attribution.length <= 1000

function validateBody(rules, required) {
  return (req, res, next) => {
    const body = req.body
    if (!plain(body) || !Object.keys(body).length ||
        Object.keys(body).some(key => !Object.hasOwn(rules, key) || !rules[key](body[key])) ||
        (req.method === 'POST' && required.some(key => !Object.hasOwn(body, key)))) {
      return res.status(400).json({ error: 'Invalid request' })
    }
    return next()
  }
}

const trackBody = validateBody({
  title: value => str(value, 200),
  artist: value => str(value, 200),
  durationSeconds: value => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0),
  audio: isObjectId,
  licence: validLicence,
}, ['title', 'artist', 'audio', 'licence'])
const playlistBody = validateBody({
  name: value => str(value, 100),
  tracks: value => Array.isArray(value) && value.length <= 100 && value.every(isObjectId),
}, ['name'])

function checkId(req, res, next) {
  if (!isObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid ID' })
  return next()
}
function missing(res) {
  return res.status(404).json({ error: 'Not found' })
}
async function trackResponse(doc, blobName) {
  let audioUrl = null
  if (blobName) {
    try {
      audioUrl = await storage.generateReadUrl(blobName)
    } catch (error) {
      if (error.status !== 503) throw error
    }
  }
  return {
    id: String(doc._id), title: doc.title, artist: doc.artist,
    durationSeconds: doc.durationSeconds, audio: String(doc.audio),
    licence: { name: doc.licence.name, sourceUrl: doc.licence.sourceUrl, attribution: doc.licence.attribution },
    audioUrl,
  }
}
// One media query for the whole list; links are signed five at a time.
async function trackResponses(docs) {
  if (!docs.length) return []
  const media = await Media.find({
    _id: { $in: docs.map(doc => doc.audio) }, kind: 'audio', ...references.activeMediaFilter(),
  }).lean()
  const blobNames = new Map(media.map(item => [String(item._id), item.blobName]))
  const items = []
  for (let i = 0; i < docs.length; i += 5) {
    items.push(...await Promise.all(docs.slice(i, i + 5)
      .map(doc => trackResponse(doc, blobNames.get(String(doc.audio))))))
  }
  return items
}
const oneTrack = async doc => (await trackResponses([doc]))[0]
function playlistResponse(doc) {
  return { id: String(doc._id), name: doc.name, tracks: doc.tracks.map(String) }
}
async function lockTracks(body, session) {
  if (!Object.hasOwn(body, 'tracks')) return true
  const ids = [...new Set(body.tracks.map(id => id.toLowerCase()))].sort()
  if (!ids.length) return true
  // A real write conflicts with concurrent deletion of the same track.
  const result = await Track.updateMany({ _id: { $in: ids } },
    { $inc: { referenceVersion: 1 } }, { session, timestamps: false })
  return result.matchedCount === ids.length
}
class InvalidTrackReference extends Error {}
async function playlistTransaction(res, operation) {
  try {
    return await mongoose.connection.transaction(operation)
  } catch (error) {
    if (error instanceof InvalidTrackReference) {
      res.status(400).json({ error: 'Invalid track reference' })
      return null
    }
    throw error
  }
}
const MAX_PLAYLISTS = 100 // for each reader; the list below returns no more than this
const trackRouter = Router()
const playlistRouter = Router()
const adminWrite = [authenticate, authorize('admin')]
trackRouter.get('/', async (req, res) => {
  const docs = await Track.find().sort({ _id: 1 }).limit(100).lean()
  res.set('Cache-Control', 'no-store')
  return res.json(await trackResponses(docs))
})
trackRouter.get('/:id', checkId, async (req, res) => {
  const doc = await Track.findById(req.params.id).lean()
  res.set('Cache-Control', 'no-store')
  return doc ? res.json(await oneTrack(doc)) : missing(res)
})
trackRouter.post('/', ...adminWrite, trackBody, async (req, res) => {
  const doc = await references.withMediaReference(req.body.audio, 'audio', async session =>
    (await Track.create([{ ...req.body, addedBy: req.user._id }], { session }))[0])
  res.set('Cache-Control', 'no-store')
  return res.status(201).json(await oneTrack(doc))
})
trackRouter.patch('/:id', ...adminWrite, checkId, trackBody, async (req, res) => {
  const options = { new: true, runValidators: true }
  const doc = Object.hasOwn(req.body, 'audio')
    ? await references.withMediaReference(req.body.audio, 'audio', session =>
      Track.findByIdAndUpdate(req.params.id, { $set: req.body }, { ...options, session }))
    : await Track.findByIdAndUpdate(req.params.id, { $set: req.body }, options)
  res.set('Cache-Control', 'no-store')
  return doc ? res.json(await oneTrack(doc)) : missing(res)
})
trackRouter.delete('/:id', ...adminWrite, checkId, async (req, res) => {
  const doc = await mongoose.connection.transaction(async session => {
    const deleted = await Track.findByIdAndDelete(req.params.id, { session })
    if (deleted) await Playlist.updateMany({ tracks: deleted._id }, { $pull: { tracks: deleted._id } }, { session })
    return deleted
  })
  if (!doc) return missing(res)
  return res.status(204).end()
})
playlistRouter.use(authenticate, authorize('reader'))
const owned = req => ({ _id: req.params.id, owner: req.user._id })
playlistRouter.get('/', async (req, res) => {
  const docs = await Playlist.find({ owner: req.user._id }).sort({ _id: 1 }).limit(MAX_PLAYLISTS).lean()
  return res.json(docs.map(playlistResponse))
})
playlistRouter.get('/:id', checkId, async (req, res) => {
  const doc = await Playlist.findOne(owned(req)).lean()
  return doc ? res.json(playlistResponse(doc)) : missing(res)
})
playlistRouter.post('/', playlistBody, async (req, res) => {
  // shortcut: requests sent at the same moment can pass this together and go a few over; count inside the transaction if that matters.
  if (await Playlist.countDocuments({ owner: req.user._id }) >= MAX_PLAYLISTS) {
    return res.status(409).json({ error: `A reader can have ${MAX_PLAYLISTS} playlists` })
  }
  const data = { ...req.body, owner: req.user._id }
  const doc = Object.hasOwn(req.body, 'tracks') && req.body.tracks.length
    ? await playlistTransaction(res, async session => {
      if (!await lockTracks(req.body, session)) throw new InvalidTrackReference()
      return (await Playlist.create([data], { session }))[0]
    })
    : await Playlist.create(data)
  if (res.headersSent) return
  return res.status(201).json(playlistResponse(doc))
})
playlistRouter.patch('/:id', checkId, playlistBody, async (req, res) => {
  const options = { new: true, runValidators: true }
  const fields = {}
  if (typeof req.body.name === 'string') fields.name = String(req.body.name)
  if (Array.isArray(req.body.tracks)) {
    fields.tracks = req.body.tracks.map(id => new mongoose.Types.ObjectId(id))
  }
  const doc = Object.hasOwn(req.body, 'tracks') && req.body.tracks.length
    ? await playlistTransaction(res, async session => {
      if (!await Playlist.exists(owned(req)).session(session)) return null
      if (!await lockTracks(req.body, session)) throw new InvalidTrackReference()
      return Playlist.findOneAndUpdate(owned(req), { $set: fields }, { ...options, session })
    })
    : await Playlist.findOneAndUpdate(owned(req), { $set: fields }, options)
  if (res.headersSent) return
  return doc ? res.json(playlistResponse(doc)) : missing(res)
})
playlistRouter.delete('/:id', checkId, async (req, res) => {
  const doc = await Playlist.findOneAndDelete(owned(req))
  return doc ? res.status(204).end() : missing(res)
})
module.exports = { trackRouter, playlistRouter }
