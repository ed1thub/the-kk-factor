const Article = require('../models/Article')

const {
  sanitizeCmsContent,
} = require('../utils/sanitizeCmsContent')

const {
  buildHistoryEntry,
  withArticleHistory,
} = require('./articleHistory')

const {
  TRANSACTION_OPTIONS,
} = require('./mediaReferences')
const httpError = require('../utils/httpError')

function buildPublishTransition(now = new Date()) {
  return {
    filter: {
      status: {
        $in: ['draft', 'unpublished'],
      },
    },
    update: {
      $set: {
        status: 'published',
        publishedAt: now,
        scheduledFor: null,
      },
    },
  }
}

function buildUnpublishTransition() {
  return {
    filter: {
      status: 'published',
    },
    update: {
      $set: {
        status: 'unpublished',
        scheduledFor: null,
      },
    },
  }
}

// Identify the workflow fields that actually change.
function getChangedWorkflowFields(article, changes) {
  return Object.keys(changes).filter(field => {
    const current = article[field] ?? null
    const incoming = changes[field] ?? null

    if (
      current instanceof Date &&
      incoming instanceof Date
    ) {
      return current.getTime() !== incoming.getTime()
    }

    return current !== incoming
  })
}

// Internal workflow operation.
// Authentication and role checks belong to the CMS routes.
async function applyArticleTransition(
  articleId,
  userId,
  action,
  transition,
  now,
  version,
) {
  return Article.db.transaction(
    async session => {
      const filter = {
        _id: { $eq: articleId },
        ...transition.filter,
      }

      const article = await Article.findOne(filter)
        .session(session)
        .lean()

      if (!article) {
        const exists = await Article.exists({
          _id: { $eq: articleId },
        }).session(session)

        if (!exists) {
          throw httpError(404, 'Not found')
        }

        throw httpError(
          409,
          'Invalid article status transition',
        )
      }

      // Someone else saved since this editor opened the article, so the text that would
      // change its status is not the text on their screen (as in articleEditing.js).
      if (
        version &&
        version.getTime() !== article.updatedAt.getTime()
      ) {
        throw httpError(
          409,
          'Article changed since it was opened',
        )
      }

      const update = {
       ...transition.update,
        $set: {
       ...transition.update.$set,
        },
      }

      if (action === 'published') {
        const content = sanitizeCmsContent(article.content)

        if (content !== article.content) {
         update.$set.content = content
        }
      }

      const fields = getChangedWorkflowFields(
        article,
        update.$set,
      )

      const entry = buildHistoryEntry(
        userId,
        action,
        fields,
        now,
      )

      const updated = await Article.findOneAndUpdate(
        filter,
        withArticleHistory(
          update,
          entry,
        ),
        {
          session,
          returnDocument: 'after',
          runValidators: true,
        },
      ).lean()

      if (!updated) {
        throw httpError(
          409,
          'Invalid article status transition',
        )
      }

      return updated
    },
    TRANSACTION_OPTIONS,
  )
}

async function publishArticle(
  articleId,
  userId,
  now = new Date(),
  version,
) {
  return applyArticleTransition(
    articleId,
    userId,
    'published',
    buildPublishTransition(now),
    now,
    version,
  )
}

async function unpublishArticle(
  articleId,
  userId,
  now = new Date(),
  version,
) {
  return applyArticleTransition(
    articleId,
    userId,
    'unpublished',
    buildUnpublishTransition(),
    now,
    version,
  )
}

module.exports = {
  buildPublishTransition,
  buildUnpublishTransition,
  getChangedWorkflowFields,
  publishArticle,
  unpublishArticle,
}
