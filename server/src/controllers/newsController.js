const Article = require('../models/Article')
const Category = require('../models/Category')

const { toArticleResponse } = Article
const { toCategoryResponse } = Category

// Public news endpoints (T1.13). No login is needed to read news (requirements, Section 5).
// Only published articles are ever returned; drafts, scheduled and unpublished articles stay hidden.

const PUBLISHED = { status: 'published' }

// Newest first. _id breaks ties so pages never repeat or skip articles.
const NEWEST_FIRST = { publishedAt: -1, _id: -1 }

// Loads the category and author fields the API returns, and nothing else
// (for example, never the author's email or role).
function populateForResponse(query) {
  return query
    .populate('category', 'name slug')
    .populate('author', 'name')
    .lean()
}

function buildPagination(page, limit, total) {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  }
}

// GET /api/articles?category=&page=&limit=&breaking=
async function listArticles(req, res) {
  const { category, page, limit, breaking } = res.locals.newsQuery
  const filter = { ...PUBLISHED }

  // Breaking News page and ticker (uses the { status, isBreaking, publishedAt } index).
  if (breaking) {
    filter.isBreaking = true
  }

  if (category) {
    const found = await Category.findOne({ slug: { $eq: category } }).select('_id').lean()

    // An unknown category is not an error: it simply has no articles.
    if (!found) {
      return res.json({ articles: [], pagination: buildPagination(page, limit, 0) })
    }

    filter.category = found._id
  }

  const [articles, total] = await Promise.all([
    populateForResponse(
      Article.find(filter)
        .sort(NEWEST_FIRST)
        .skip((page - 1) * limit)
        .limit(limit),
    ),
    Article.countDocuments(filter),
  ])

  return res.json({
    // An article whose category no longer exists is left out instead of failing the page.
    // shortcut: total still counts it, so a page can hold one fewer item; fine until the CMS
    // can delete categories (move such articles first then).
    articles: articles.filter((article) => article.category).map(toArticleResponse),
    pagination: buildPagination(page, limit, total),
  })
}

// GET /api/articles/:id
async function getArticle(req, res) {
  const article = await populateForResponse(
    Article.findOne({ _id: req.params.id, ...PUBLISHED }),
  )

  // Unpublished and missing articles look the same, so drafts cannot be discovered.
  // An article whose category no longer exists cannot be shown either.
  if (!article || !article.category) {
    return res.status(404).json({ error: 'Not found' })
  }

  return res.json(toArticleResponse(article))
}

// GET /api/categories
async function listCategories(req, res) {
  const categories = await Category.find()
    .sort({ sortOrder: 1, name: 1 })
    .select('name slug')
    .lean()

  return res.json(categories.map(toCategoryResponse))
}

module.exports = {
  listArticles,
  getArticle,
  listCategories,
}
