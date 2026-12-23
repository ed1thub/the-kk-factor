const Article = require('../models/Article')

const {
  ensureCategoryExists,
} = require('./articleService')

const {
  buildHistoryEntry,
  withArticleHistory,
} = require('./articleHistory')

const {
  acquireMediaReference,
  TRANSACTION_OPTIONS,
} = require('./mediaReferences')
const httpError = require('../utils/httpError')

const EDITABLE_FIELDS = [
  'title',
  'summary',
  'content',
  'category',
  'image',
  'isBreaking',
]

function normaliseReference(value) {
  return value == null
    ? null
    : String(value).toLowerCase()
}

// Identify only fields whose values have actually changed.
function buildArticleChanges(article, body) {
  const changes = {}

  for (const field of EDITABLE_FIELDS) {
    if (!Object.hasOwn(body, field)) {
      continue
    }

    const current = article[field]
    const incoming = body[field]

    const isReference = field === 'category'
      || field === 'image'

    const unchanged = isReference
      ? normaliseReference(current)
        === normaliseReference(incoming)
      : current === incoming

    if (!unchanged) {
      changes[field] = incoming
    }
  }

  return changes
}

// Internal service for validated and sanitised article updates.
// Authentication and role checks belong to the CMS routes.
async function updateSanitisedArticle(
  articleId,
  body,
  editorId,
  now = new Date(),
) {
  return Article.db.transaction(
    async session => {
      const article = await Article.findOne({
        _id: { $eq: articleId },
      }).session(session).lean()

      if (!article) {
        throw httpError(404, 'Not found')
      }

      const changes = buildArticleChanges(
        article,
        body,
      )

      const fields = Object.keys(changes)

      // Avoid creating history for an unchanged article.
      if (fields.length === 0) {
        return article
      }

      // Someone else saved since this editor opened the article. Earlier text is not kept, so
      // refuse instead of replacing theirs. Checked after the unchanged case, so sending the
      // same save again after a lost answer still succeeds.
      if (
        body.updatedAt &&
        body.updatedAt.getTime() !== article.updatedAt.getTime()
      ) {
        throw httpError(
          409,
          'Article changed since it was opened',
        )
      }

      if (Object.hasOwn(changes, 'category')) {
        await ensureCategoryExists(
          changes.category,
          session,
        )
      }

      if (Object.hasOwn(changes, 'image')) {
        const references = [
          normaliseReference(article.image),
          normaliseReference(changes.image),
        ].filter(value => value !== null)

        // Acquire guards in a consistent order.
        const uniqueReferences = [
          ...new Set(references),
        ].sort()

        for (const mediaId of uniqueReferences) {
          await acquireMediaReference(
            mediaId,
            'image',
            session,
          )
        }
      }

      const historyEntry = buildHistoryEntry(
        editorId,
        'edited',
        fields,
        now,
      )

      const update = withArticleHistory(
        {
          $set: changes,
        },
        historyEntry,
      )

      return Article.findOneAndUpdate(
        {
          _id: { $eq: articleId },
        },
        update,
        {
          session,
          returnDocument: 'after',
          runValidators: true,
        },
      ).lean()
    },
    TRANSACTION_OPTIONS,
  )
}

module.exports = {
  buildArticleChanges,
  updateSanitisedArticle,
}
