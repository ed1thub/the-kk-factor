const Article = require('../models/Article')
const httpError = require('../utils/httpError')

const DELETABLE_STATUSES = [
  'draft',
  'scheduled',
  'unpublished',
]

// Internal deletion service.
// Admin authorisation must be enforced by the CMS route.
// One atomic delete is enough: it only frees the cover picture, so the picture needs no guard.
async function deleteArticle(articleId, adminId) {
  const { deletedCount } = await Article.deleteOne({
    _id: { $eq: articleId },
    status: { $in: DELETABLE_STATUSES },
  })

  if (!deletedCount) {
    if (!await Article.exists({ _id: { $eq: articleId } })) {
      throw httpError(404, 'Not found')
    }

    throw httpError(
      409,
      'Published articles must be unpublished before deletion',
    )
  }

  // Log only after a successful deletion.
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
