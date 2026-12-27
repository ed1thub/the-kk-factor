const Article = require('../models/Article')
const LiveStory = require('../models/LiveStory')
const LiveUpdate = require('../models/LiveUpdate')
const httpError = require('../utils/httpError')
const { TRANSACTION_OPTIONS } = require('./mediaReferences')

// Live stories and their updates (T3.01, US-11). Input is validated and sanitised by the caller;
// authentication and role checks belong to the routes.
const ARTICLE_LINK = { path: 'article', select: 'title status' }

async function ensurePublishedArticle(articleId, session = null) {
  if (articleId === null) return
  if (!(await Article.exists({ _id: { $eq: articleId }, status: 'published' }).session(session))) {
    throw httpError(400, 'Only a published article can be linked')
  }
}

async function createStory({ title, article = null }, userId) {
  await ensurePublishedArticle(article)
  const story = await LiveStory.create({ title, article, createdBy: userId })
  return story.populate(ARTICLE_LINK)
}

// Changes the title, the linked article or the status. Closing stops new updates; a story closed by
// mistake can be made active again.
async function updateStory(storyId, { updatedAt, ...changes }, now = new Date()) {
  const story = await LiveStory.db.transaction(async (session) => {
    const current = await LiveStory.findById(storyId).session(session)
    if (!current) throw httpError(404, 'Not found')

    if (changes.article !== undefined && String(changes.article) !== String(current.article)) {
      await ensurePublishedArticle(changes.article, session)
    }

    if (changes.status && changes.status !== current.status) {
      current.closedAt = changes.status === 'closed' ? now : null
    }
    current.set(changes)
    if (!current.isModified()) return current

    // Someone else saved since this editor opened the story. Checked after the unchanged case, so
    // sending the same save again after a lost answer still succeeds (as for articles, T1.20).
    if (updatedAt && updatedAt.getTime() !== current.updatedAt.getTime()) {
      throw httpError(409, 'Story changed since it was opened')
    }
    return current.save({ session })
  }, TRANSACTION_OPTIONS)

  return story.populate(ARTICLE_LINK)
}

// The story is written first. Two posts to one story therefore run one after the other, and the ID
// made after that write follows the order in which updates become visible. Replay needs this: a
// reader who asks for everything after the last ID must not miss an update that was saved late.
// shortcut: this holds for one API instance; two instances could make IDs out of order within the
// same second. Use a counter on the story if the API is ever scaled out.
async function postUpdate(storyId, body, author) {
  const update = await LiveStory.db.transaction(async (session) => {
    const now = new Date()
    const story = await LiveStory.findOneAndUpdate(
      { _id: { $eq: storyId }, status: 'active' },
      { $set: { lastUpdateAt: now } },
      // The story itself did not change, so an editor who has it open can still save it.
      { session, timestamps: false },
    )

    if (!story) {
      if (await LiveStory.exists({ _id: { $eq: storyId } }).session(session)) {
        throw httpError(409, 'This story is closed')
      }
      throw httpError(404, 'Not found')
    }

    const [created] = await LiveUpdate.create(
      [{ story: story._id, body, author: author._id, createdAt: now }],
      { session },
    )
    return created
  }, TRANSACTION_OPTIONS)

  update.author = author
  return update
}

module.exports = { ARTICLE_LINK, createStory, updateStory, postUpdate }
