const Article = require('../models/Article')

const {
  toCmsArticleResponse,
} = require('./cmsController')

const {
  persistSanitisedDraft,
} = require('../services/articleService')

const {
  updateSanitisedArticle,
} = require('../services/articleEditing')

const {
  publishArticle,
  unpublishArticle,
} = require('../services/articleWorkflow')

const {
  announceBreakingNews,
} = require('../services/realtime')

const {
  deleteArticle,
} = require('../services/articleDeletion')

const {
  sanitizeCmsContent,
} = require('../utils/sanitizeCmsContent')

async function populateCmsResponse(article) {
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

  return toCmsArticleResponse(populated)
}

function sanitizeArticleBody(body) {
  const sanitized = { ...body }

  if (Object.hasOwn(sanitized, 'content')) {
    sanitized.content = sanitizeCmsContent(
      sanitized.content,
    )
  }

  return sanitized
}

// POST /api/admin/articles
async function createCmsArticle(req, res) {
  res.set('Cache-Control', 'no-store')

  const body = sanitizeArticleBody(
    res.locals.articleBody,
  )

  const article = await persistSanitisedDraft(
    body,
    req.user._id,
  )

  return res.status(201).json(
    await populateCmsResponse(article),
  )
}

// PATCH /api/admin/articles/:id
async function updateCmsArticle(req, res) {
  res.set('Cache-Control', 'no-store')

  const body = sanitizeArticleBody(
    res.locals.articleBody,
  )

  const article = await updateSanitisedArticle(
    req.params.id,
    body,
    req.user._id,
  )

  return res.status(200).json(
    await populateCmsResponse(article),
  )
}
// POST /api/admin/articles/:id/publish
async function publishCmsArticle(req, res) {
  res.set('Cache-Control', 'no-store')

  const article = await publishArticle(
    req.params.id,
    req.user._id,
    new Date(),
    res.locals.articleVersion,
  )

  const response = await populateCmsResponse(article)
  announceBreakingNews(response)

  return res.status(200).json(response)
}
// POST /api/admin/articles/:id/unpublish
async function unpublishCmsArticle(req, res) {
  res.set('Cache-Control', 'no-store')

  const article = await unpublishArticle(
    req.params.id,
    req.user._id,
    new Date(),
    res.locals.articleVersion,
  )

  return res.status(200).json(
    await populateCmsResponse(article),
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
  createCmsArticle,
  updateCmsArticle,
  publishCmsArticle,
  unpublishCmsArticle,
  deleteCmsArticle,
}
