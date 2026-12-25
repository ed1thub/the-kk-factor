const mongoose = require('mongoose')
const { toCategoryResponse } = require('./Category')

// News article (T1.13). Fields and indexes follow docs/architecture/data-model.md, Section 3.5.
// The seven content fields are the ones agreed with the client in Q3. The workflow fields
// (status, scheduledFor, isBreaking) come from Q1, Q8 and Q9 and are used by the CMS (T2.10),
// the scheduler (T3.07) and breaking news (T3.05). The public API only returns published articles.
const STATUSES = ['draft', 'scheduled', 'published', 'unpublished']
const HISTORY_LIMIT = 50

const HISTORY_ACTIONS = [
  'created',
  'edited',
  'published',
  'scheduled',
  'unpublished',
]

const HISTORY_FIELDS = [
  'title',
  'summary',
  'content',
  'category',
  'image',
  'isBreaking',
  'status',
  'publishedAt',
  'scheduledFor',
]

const editHistorySchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    action: {
      type: String,
      enum: HISTORY_ACTIONS,
      required: true,
    },

    at: {
      type: Date,
      required: true,
    },

    fields: {
      type: [{
        type: String,
        enum: HISTORY_FIELDS,
      }],
      default: [],
    },
  },
  {
    _id: false,
  },
)

const articleSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },

    summary: {
      type: String,
      required: true,
      trim: true,
    },

    // Rich-text HTML. Sanitised on the server before it is saved (DOMPurify, T2.11).
    content: {
      type: String,
      required: true,
    },
       // Optional image reference to private Blob Storage.
       // The News controller resolves active images and generates SAS URLs (T2.12).
    image: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Media',
      default: null,
    },

    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: true,
    },

        // The user who most recently edited the article (T2.10).
    lastEditedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    // Server-controlled editorial history. Retain the latest 50 entries.
    // Previous article content is deliberately not stored.
    editHistory: {
      type: [editHistorySchema],
      default: [],
      validate: {
        validator: entries => entries.length <= HISTORY_LIMIT,
        message: 'Article edit history cannot exceed 50 entries',
      },
    },
    // The Editor or Admin who wrote the article. The API returns only their name.
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    // The byline once the author's account is deleted (T2.28). Not set before that.
    authorName: String,

    status: {
      type: String,
      enum: STATUSES,
      default: 'draft',
      required: true,
    },

    // Set when the article is published; required for published articles.
    publishedAt: {
      type: Date,
      default: null,
      required: function requirePublishedAt() {
        return this.status === 'published'
      },
    },

    // Publish time set by an Editor; required for scheduled articles.
    scheduledFor: {
      type: Date,
      default: null,
      required: function requireScheduledFor() {
        return this.status === 'scheduled'
      },
    },

    // Feeds the breaking-news ticker and page (Q8).
    isBreaking: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  },
)

// Indexes from data-model.md, Section 4.
articleSchema.index({ status: 1, category: 1, publishedAt: -1 }) // category pages, newest first
articleSchema.index({ status: 1, publishedAt: -1 }) // home page latest news
articleSchema.index({ status: 1, scheduledFor: 1 }) // scheduler finds articles due to publish
articleSchema.index({ status: 1, isBreaking: 1, publishedAt: -1 }) // breaking news
articleSchema.index({ title: 'text', summary: 'text', content: 'text' }) // keyword search (T2.14)

// Byline used if an author account is ever missing, so the response still matches the contract.
const FALLBACK_AUTHOR = 'The KK Factor'

// Shape returned by the API (Article schema in server/docs/openapi.yaml).
// Expects category and author to be populated; works on full documents and lean results.
function toArticleResponse(article) {
  return {
    id: String(article._id),
    title: article.title,
    summary: article.summary,
    content: article.content,
    imageUrl: null, // Populated by the News controller when available.
    category: toCategoryResponse(article.category),
    author: article.author?.name || article.authorName || FALLBACK_AUTHOR,
    publishedAt: article.publishedAt.toISOString(),
    // Feeds the Breaking News page and ticker (requirements Q8). Brought forward from T3.05 for T1.21.
    isBreaking: Boolean(article.isBreaking),
  }
}

module.exports = mongoose.model('Article', articleSchema)
module.exports.STATUSES = STATUSES
module.exports.HISTORY_LIMIT = HISTORY_LIMIT
module.exports.toArticleResponse = toArticleResponse
