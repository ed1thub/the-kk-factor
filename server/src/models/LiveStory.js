const mongoose = require('mongoose')

// A developing story with its own feed of short updates (T3.01, US-11).
// Fields and index follow docs/architecture/data-model.md, Section 3.11.
const STATUSES = ['active', 'closed']

const liveStorySchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },

    // The LIVE badge shows while a story is active (T3.02).
    status: { type: String, enum: STATUSES, default: 'active', required: true },

    // The full article about the story, if there is one.
    article: { type: mongoose.Schema.Types.ObjectId, ref: 'Article', default: null },

    // The Editor or Admin who opened the story. Never returned by the API.
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    closedAt: { type: Date, default: null },

    // Time of the newest update. Posting an update always writes it, so posting and closing a
    // story at the same moment conflict and MongoDB runs them one after the other.
    lastUpdateAt: { type: Date, default: null },
  },
  { timestamps: true },
)

liveStorySchema.index({ status: 1, createdAt: -1 })

// Shape returned by the API (LiveStory schema in server/docs/openapi.yaml). Expects article to be
// populated. The link is hidden while the article is not published.
function toLiveStoryResponse(story) {
  const article = story.article?.status === 'published' ? story.article : null

  return {
    id: String(story._id),
    title: story.title,
    status: story.status,
    article: article && { id: String(article._id), title: article.title },
    createdAt: story.createdAt.toISOString(),
    updatedAt: story.updatedAt.toISOString(),
    closedAt: story.closedAt?.toISOString() ?? null,
    lastUpdateAt: story.lastUpdateAt?.toISOString() ?? null,
  }
}

module.exports = mongoose.model('LiveStory', liveStorySchema)
module.exports.STATUSES = STATUSES
module.exports.toLiveStoryResponse = toLiveStoryResponse
