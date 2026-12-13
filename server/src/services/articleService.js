const Article = require('../models/Article')
const Category = require('../models/Category')

const { buildHistoryEntry } = require('./articleHistory')
const { withMediaReference } = require('./mediaReferences')

function articleError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

async function ensureCategoryExists(categoryId, session = null) {
  const query = Category.exists({
    _id: { $eq: categoryId },
  })

  const category = session
    ? await query.session(session)
    : await query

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

// Internal persistence service for validated, sanitised drafts.
// Do not pass raw request bodies directly to this function.
async function persistSanitisedDraft(
  body,
  authorId,
  now = new Date(),
) {
  const draft = buildDraftArticle(body, authorId, now)

  if (draft.image === null) {
    await ensureCategoryExists(draft.category)

    return Article.create(draft)
  }

  return withMediaReference(
    draft.image,
    'image',
    async session => {
      await ensureCategoryExists(
        draft.category,
        session,
      )

      const [article] = await Article.create(
        [draft],
        { session },
      )

      return article
    },
  )
}

module.exports = {
  articleError,
  ensureCategoryExists,
  buildDraftArticle,
  persistSanitisedDraft,
}
