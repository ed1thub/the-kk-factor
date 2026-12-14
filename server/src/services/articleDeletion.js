const Article = require('../models/Article')

const {
  articleError,
} = require('./articleService')

const {
  withMediaReference,
  TRANSACTION_OPTIONS,
} = require('./mediaReferences')

const DELETABLE_STATUSES = [
  'draft',
  'scheduled',
  'unpublished',
]

function ensureDeletable(article) {
  if (!article) {
    throw articleError(404, 'Not found')
  }

  if (!DELETABLE_STATUSES.includes(article.status)) {
    throw articleError(
      409,
      'Published articles must be unpublished before deletion',
    )
  }
}

function imageReference(article) {
  return article.image == null
    ? null
    : String(article.image)
}

// Internal deletion service.
// Admin authorisation must be enforced by the CMS route.
async function deleteArticle(articleId, adminId) {
  const initial = await Article.findOne({
    _id: { $eq: articleId },
  }).lean()

  ensureDeletable(initial)

  const expectedImage = imageReference(initial)

  async function removeArticle(session) {
    const article = await Article.findOne({
      _id: { $eq: articleId },
    }).session(session).lean()

    ensureDeletable(article)

    // Do not delete using an outdated image reference.
    if (imageReference(article) !== expectedImage) {
      throw articleError(
        409,
        'Article image changed; retry deletion',
      )
    }

    const result = await Article.deleteOne(
      {
        _id: { $eq: articleId },
        status: {
          $in: DELETABLE_STATUSES,
        },
        image: { $eq: expectedImage },
      },
      { session },
    )

    if (result.deletedCount !== 1) {
      throw articleError(
        409,
        'Article changed; retry deletion',
      )
    }
  }

  if (expectedImage === null) {
    await Article.db.transaction(
      removeArticle,
      TRANSACTION_OPTIONS,
    )
  } else {
    await withMediaReference(
      expectedImage,
      'image',
      removeArticle,
    )
  }

  // Log only after the transaction commits successfully.
  // Never include article content or signed URLs.
  console.info(JSON.stringify({
    event: 'cms.article.deleted',
    adminId: String(adminId),
    articleId: String(articleId),
    at: new Date().toISOString(),
  }))
}

module.exports = {
  deleteArticle,
}
