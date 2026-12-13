const Article = require('../models/Article')

const {
  toCmsArticleResponse,
} = require('./cmsController')

const {
  unpublishArticle,
} = require('../services/articleWorkflow')

const {
  deleteArticle,
} = require('../services/articleDeletion')

// POST /api/admin/articles/:id/unpublish
async function unpublishCmsArticle(req, res) {
  res.set('Cache-Control', 'no-store')

  const article = await unpublishArticle(
    req.params.id,
    req.user._id,
  )

  const populated = await Article.populate(
    article,
    [
      {
        path: 'category',
        select: 'name slug',
      },
      {
        path: 'author',
        select: 'name',
      },
    ],
  )

  return res.status(200).json(
    toCmsArticleResponse(populated),
  )
}

// DELETE /api/admin/articles/:id
async function deleteCmsArticle(req, res) {
  res.set('Cache-Control', 'no-store')

  await deleteArticle(
    req.params.id,
    req.user._id,
  )

  return res.status(204).end()
}

module.exports = {
  unpublishCmsArticle,
  deleteCmsArticle,
}
