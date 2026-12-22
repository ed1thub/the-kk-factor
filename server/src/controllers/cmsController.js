const Article = require('../models/Article')

const NEWEST_FIRST = {
  updatedAt: -1,
  _id: -1,
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function populateForCms(query) {
  return query
    .populate('category', 'name slug')
    .populate('author', 'name')
    .lean()
}

function toCmsArticleResponse(article) {
  return {
    id: String(article._id),
    title: article.title,
    summary: article.summary,
    content: article.content,
    image: article.image
      ? String(article.image)
      : null,
    category: article.category
      ? {
          id: String(article.category._id),
          name: article.category.name,
          slug: article.category.slug,
        }
      : null,
    author: article.author
      ? {
          id: String(article.author._id),
          name: article.author.name,
        }
      : article.authorName
        ? { id: null, name: article.authorName } // the account was deleted (T2.28)
        : null,
    status: article.status,
    lastEditedBy: article.lastEditedBy
      ? String(article.lastEditedBy)
      : null,
    editHistory: (article.editHistory ?? []).map(entry => ({
      user: String(entry.user),
      action: entry.action,
      at: entry.at.toISOString(),
      fields: entry.fields ?? [],
    })),
    publishedAt:
      article.publishedAt?.toISOString() ?? null,
    scheduledFor:
      article.scheduledFor?.toISOString() ?? null,
    isBreaking: Boolean(article.isBreaking),
    createdAt:
      article.createdAt?.toISOString() ?? null,
    updatedAt:
      article.updatedAt?.toISOString() ?? null,
  }
}

function buildPagination(page, limit, total) {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  }
}

// GET /api/admin/articles
async function listCmsArticles(req, res) {
  const {
    status,
    category,
    search,
    page,
    limit,
  } = res.locals.cmsQuery

  const filter = {}

  if (status) {
    filter.status = { $eq: status }
  }

  if (category) {
    filter.category = { $eq: category }
  }

  if (search) {
    const pattern = {
      $regex: escapeRegex(search),
      $options: 'i',
    }

    filter.$or = [
      { title: pattern },
      { summary: pattern },
    ]
  }

  const [articles, total] = await Promise.all([
    populateForCms(
      Article.find(filter)
        .sort(NEWEST_FIRST)
        .skip((page - 1) * limit)
        .limit(limit),
    ),

    Article.countDocuments(filter),
  ])

  res.set('Cache-Control', 'no-store')

  return res.json({
    articles: articles.map(toCmsArticleResponse),
    pagination: buildPagination(
      page,
      limit,
      total,
    ),
  })
}

// GET /api/admin/articles/:id
async function getCmsArticle(req, res) {
  res.set('Cache-Control', 'no-store')

  const article = await populateForCms(
    Article.findOne({
      _id: { $eq: req.params.id },
    }),
  )

  if (!article) {
    return res.status(404).json({
      error: 'Not found',
    })
  }

  return res.json(
    toCmsArticleResponse(article),
  )
}

module.exports = {
  listCmsArticles,
  getCmsArticle,
  toCmsArticleResponse,
  buildPagination,
  escapeRegex,
}
