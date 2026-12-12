const Category = require('../models/Category')
const { buildHistoryEntry } = require('./articleHistory')

function articleError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

async function ensureCategoryExists(categoryId) {
  const category = await Category.exists({
    _id: { $eq: categoryId },
  })

  if (!category) {
    throw articleError(
      400,
      'Invalid article category',
    )
  }
}

// The body must already be validated and its HTML sanitised
// before the resulting draft is persisted.
function buildDraftArticle(body, authorId, now = new Date()) {
  return {
    title: body.title,
    summary: body.summary,
    content: body.content,
    category: body.category,
    image: body.image ?? null,
    author: authorId,
    status: 'draft',
    publishedAt: null,
    scheduledFor: null,
    isBreaking: body.isBreaking ?? false,
    lastEditedBy: authorId,
    editHistory: [
      buildHistoryEntry(
        authorId,
        'created',
        [
          'title',
          'summary',
          'content',
          'category',
          'image',
          'isBreaking',
          'status',
        ],
        now,
      ),
    ],
  }
}

module.exports = {
  articleError,
  ensureCategoryExists,
  buildDraftArticle,
}
