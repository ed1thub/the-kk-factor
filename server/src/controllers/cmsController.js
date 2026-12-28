const Article = require('../models/Article')
const { getImageUrls } = require('../services/mediaUrls')
const { buildPagination, escapeRegex } = require('../utils/listQuery')

const NEWEST_FIRST = {
  updatedAt: -1,
  _id: -1,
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

  const [articles, ...numbers] = await Promise.all([
    populateForCms(
      Article.find(filter)
        .sort(NEWEST_FIRST)
        .skip((page - 1) * limit)
        .limit(limit),
    ),

    // One number for each status tab, with the same category and search (T3.29).
    ...Article.STATUSES.map(name => Article.countDocuments({ ...filter, status: { $eq: name } })),
  ])

  const counts = Object.fromEntries(Article.STATUSES.map((name, index) => [name, numbers[index]]))
  const total = status ? counts[status] : numbers.reduce((sum, number) => sum + number, 0)
  const imageUrls = await getImageUrls(articles.map(article => article.image))

  res.set('Cache-Control', 'no-store')

  return res.json({
    articles: articles.map(article => ({
      ...toCmsArticleResponse(article),
      imageUrl: imageUrls.get(String(article.image)) ?? null,
    })),
    counts,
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

  const imageUrls = await getImageUrls([article.image])

  return res.json({
    ...toCmsArticleResponse(article),
    imageUrl: imageUrls.get(String(article.image)) ?? null,
  })
}

module.exports = {
  listCmsArticles,
  getCmsArticle,
  toCmsArticleResponse,
}
