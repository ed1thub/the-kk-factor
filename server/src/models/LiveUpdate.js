const mongoose = require('mongoose')

// One short, timestamped post in a live story (T3.01, US-11).
// Fields and index follow docs/architecture/data-model.md, Section 3.12.
const liveUpdateSchema = new mongoose.Schema(
  {
    story: { type: mongoose.Schema.Types.ObjectId, ref: 'LiveStory', required: true },

    // Short rich-text HTML, sanitised on the server before it is saved, like article content.
    body: { type: String, required: true },

    // The Editor or Admin who posted it. The API returns only their name.
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    // The byline once the author's account is deleted, as for articles (T2.28).
    authorName: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

// Feed order and replay: an ObjectId begins with its creation time.
liveUpdateSchema.index({ story: 1, _id: 1 })

const FALLBACK_AUTHOR = 'The KK Factor'

// Shape returned by the API (LiveUpdate schema in server/docs/openapi.yaml). Expects author to be populated.
function toLiveUpdateResponse(update) {
  return {
    id: String(update._id),
    storyId: String(update.story),
    body: update.body,
    author: update.author?.name || update.authorName || FALLBACK_AUTHOR,
    createdAt: update.createdAt.toISOString(),
  }
}

module.exports = mongoose.model('LiveUpdate', liveUpdateSchema)
module.exports.toLiveUpdateResponse = toLiveUpdateResponse
