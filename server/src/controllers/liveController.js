const LiveStory = require('../models/LiveStory')
const LiveUpdate = require('../models/LiveUpdate')
const { BODY_LENGTH } = require('../middleware/validateLive')
const { ARTICLE_LINK, createStory, updateStory, postUpdate } = require('../services/liveStories')
const { broadcast } = require('../services/realtime')
const httpError = require('../utils/httpError')
const { buildPagination } = require('../utils/listQuery')
const { sanitizeCmsContent } = require('../utils/sanitizeCmsContent')

const { toLiveStoryResponse } = LiveStory
const { toLiveUpdateResponse } = LiveUpdate

// GET /api/live-stories
async function listStories(req, res) {
  const { status, page, limit } = res.locals.liveQuery
  const filter = status ? { status: { $eq: status } } : {}

  const [stories, total] = await Promise.all([
    LiveStory.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(ARTICLE_LINK)
      .lean(),
    LiveStory.countDocuments(filter),
  ])

  res.set('Cache-Control', 'no-store')
  return res.json({ stories: stories.map(toLiveStoryResponse), pagination: buildPagination(page, limit, total) })
}

// GET /api/live-stories/:id
async function getStory(req, res) {
  const story = await LiveStory.findById(req.params.id).populate(ARTICLE_LINK).lean()
  if (!story) throw httpError(404, 'Not found')

  res.set('Cache-Control', 'no-store')
  return res.json(toLiveStoryResponse(story))
}

// GET /api/live-stories/:id/updates
// Newest first, to open the page and to load older updates (before). Oldest first with after, so a
// reader who was away gets the missed updates in order, page by page (replay, T3.03).
async function listUpdates(req, res) {
  const { after, before, limit } = res.locals.liveQuery
  const story = req.params.id

  if (!(await LiveStory.exists({ _id: { $eq: story } }))) throw httpError(404, 'Not found')

  const filter = { story }
  if (after) filter._id = { $gt: after }
  if (before) filter._id = { $lt: before }

  // One more than asked for, to know whether there are others.
  const updates = await LiveUpdate.find(filter)
    .sort({ _id: after ? 1 : -1 })
    .limit(limit + 1)
    .populate('author', 'name')
    .lean()

  res.set('Cache-Control', 'no-store')
  return res.json({ updates: updates.slice(0, limit).map(toLiveUpdateResponse), hasMore: updates.length > limit })
}

// POST /api/admin/live-stories
async function createLiveStory(req, res) {
  const story = toLiveStoryResponse(await createStory(res.locals.liveBody, req.user._id))
  broadcast('live-story', story)

  res.set('Cache-Control', 'no-store')
  return res.status(201).json(story)
}

// PATCH /api/admin/live-stories/:id
async function updateLiveStory(req, res) {
  const story = toLiveStoryResponse(await updateStory(req.params.id, res.locals.liveBody))
  // Closing sends no update, so without this event an open page would keep its LIVE badge (T3.02).
  broadcast('live-story', story)

  res.set('Cache-Control', 'no-store')
  return res.json(story)
}

// POST /api/admin/live-stories/:id/updates
async function createLiveUpdate(req, res) {
  const body = sanitizeCmsContent(res.locals.liveBody.body, { name: 'Update', maximum: BODY_LENGTH })
  // Sent only after postUpdate has returned, so a reader never hears of an update that was not saved.
  const update = toLiveUpdateResponse(await postUpdate(req.params.id, body, req.user))
  broadcast('live-update', update)

  res.set('Cache-Control', 'no-store')
  return res.status(201).json(update)
}

module.exports = { listStories, getStory, listUpdates, createLiveStory, updateLiveStory, createLiveUpdate }
