const Article = require('../models/Article')
const Category = require('../models/Category')
const { getImageUrls } = require('../services/mediaUrls')
const { buildPagination } = require('../utils/listQuery')

const { toArticleResponse } = Article
const { toCategoryResponse } = Category

// Public news endpoints (T1.13).
// Only published articles are returned.

const PUBLISHED = { status: 'published' }

const NEWEST_FIRST = {
  publishedAt: -1,
  _id: -1,
}

// Load only the category and author fields required
// by the public API.
function populateForResponse(query) {
  return query
    .populate('category', 'name slug')
    .populate('author', 'name')
    .lean()
}

async function buildArticleResponses(articles) {
  const imageUrls = await getImageUrls(articles.map(article => article.image))

  return articles.map(article => ({
    ...toArticleResponse(article),
    imageUrl: imageUrls.get(String(article.image)) ?? null,
  }))
}

// GET /api/articles?category=&page=&limit=&breaking=&q=&days=
async function listArticles(req, res) {
  const {
    category,
    page,
    limit,
    breaking,
    search,
  } = res.locals.newsQuery

  const filter = { ...PUBLISHED, ...search }

  // Responses can contain temporary SAS URLs.
  res.set('Cache-Control', 'no-store')

  if (breaking) {
    filter.isBreaking = true
  }

  if (category) {
    // Explicit equality prevents user-controlled operators.
    const found = await Category.findOne({
      slug: { $eq: category },
    })
      .select('_id')
      .lean()

    if (!found) {
      return res.json({
        articles: [],
        pagination: buildPagination(page, limit, 0),
      })
    }

    filter.category = found._id
  }

  const [articles, total] = await Promise.all([
    // The body is left out: no list shows it, and 50 long ones would add megabytes.
    populateForResponse(
      Article.find(filter, '-content')
        .sort(NEWEST_FIRST)
        .skip((page - 1) * limit)
        .limit(limit),
    ),

    Article.countDocuments(filter),
  ])

  // Exclude articles whose category no longer exists.
  // Pagination totals may still count those records.
  const visibleArticles = articles.filter(
    article => article.category,
  )

  const responses = await buildArticleResponses(
    visibleArticles,
  )

  return res.json({
    articles: responses,
    pagination: buildPagination(page, limit, total),
  })
}

// GET /api/articles/:id
async function getArticle(req, res) {
  res.set('Cache-Control', 'no-store')

  const article = await populateForResponse(
    Article.findOne({
      _id: req.params.id,
      ...PUBLISHED,
    }),
  )

  // Missing, unpublished and orphaned articles
  // remain indistinguishable to public readers.
  if (!article || !article.category) {
    return res.status(404).json({
      error: 'Not found',
    })
  }

  const [response] = await buildArticleResponses([
    article,
  ])

  return res.json(response)
}

// GET /api/categories
async function listCategories(req, res) {
  const categories = await Category.find()
    .sort({ sortOrder: 1, name: 1 })
    .select('name slug')
    .lean()

  return res.json(
    categories.map(toCategoryResponse),
  )
}

module.exports = {
  listArticles,
  getArticle,
  listCategories,
}
