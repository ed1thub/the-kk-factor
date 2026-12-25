const mongoose = require('mongoose')

// An article from an external news provider (T2.22), read on the portal's own article page.
// Stored as the Guardian Open Platform terms allow: headline, trail text, byline and body
// unchanged (the body sanitised for safety), thumbnail link, link to the original and
// publication time, and never for longer than 24 hours. See docs/architecture/data-model.md,
// Section 3.14.

// The Open Platform terms require every item to be replaced or deleted within 24 hours.
// Each refresh moves expiresAt forward for items the provider still returns; MongoDB's
// TTL monitor deletes the rest. 23 hours leaves room for the monitor, which runs every minute.
const RETENTION_MS = 23 * 60 * 60 * 1000

const externalArticleSchema = new mongoose.Schema(
  {
    source: {
      type: String,
      required: true,
      enum: ['guardian'],
    },

    // The provider's own content ID, for example "technology/2026/dec/09/some-headline".
    externalId: {
      type: String,
      required: true,
    },

    // Portal category slug (sports, business, health, technology, entertainment, travel),
    // a home-page feed (world, australia), or "other" for an article opened by ID from another section.
    category: {
      type: String,
      required: true,
    },

    title: { type: String, required: true },
    summary: { type: String, default: null },
    byline: { type: String, default: null },
    imageUrl: { type: String, default: null },
    // Sanitised article HTML (guardianClient.sanitizeBody). Never returned by the list endpoint.
    body: { type: String, default: null },
    url: { type: String, required: true },
    publishedAt: { type: Date, required: true },

    // When this copy was last retrieved from the provider.
    fetchedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
)

// One copy per provider item and category; also finds one article by its provider ID.
externalArticleSchema.index({ source: 1, externalId: 1, category: 1 }, { unique: true })
// Category pages and the home page: newest first.
externalArticleSchema.index({ category: 1, publishedAt: -1 })
// Keyword search (T2.14).
externalArticleSchema.index({ title: 'text', summary: 'text' })
// Deletes each item at expiresAt.
externalArticleSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

// The shape returned by GET /api/external-news (server/docs/openapi.yaml, ExternalArticle).
function toExternalArticleResponse(item) {
  return {
    id: item.externalId,
    category: item.category,
    title: item.title,
    summary: item.summary,
    byline: item.byline,
    imageUrl: item.imageUrl,
    url: item.url,
    publishedAt: item.publishedAt,
  }
}

// The shape returned by GET /api/external-news/article (server/docs/openapi.yaml,
// ExternalArticleDetail): the list fields plus the sanitised body.
function toExternalArticleDetail(item) {
  return { ...toExternalArticleResponse(item), body: item.body }
}

const ExternalArticle = mongoose.model('ExternalArticle', externalArticleSchema)

module.exports = ExternalArticle
module.exports.RETENTION_MS = RETENTION_MS
module.exports.toExternalArticleResponse = toExternalArticleResponse
module.exports.toExternalArticleDetail = toExternalArticleDetail
