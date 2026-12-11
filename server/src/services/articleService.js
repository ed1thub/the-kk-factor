const Category = require('../models/Category')

function articleError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

async function ensureCategoryExists(categoryId) {
  const category = await Category.exists({
    _id: categoryId,
  })

  if (!category) {
    throw articleError(
      400,
      'Invalid article category',
    )
  }
}

function buildDraftArticle(body, authorId) {
  return {
    title: body.title,
    summary: body.summary,
    content: body.content,
    category: body.category,
    image: body.image ?? null,
    author: authorId,
    status: 'draft',
    publishedAt: null,
    scheduledFor: null,
    isBreaking: body.isBreaking ?? false,
  }
}

module.exports = {
  articleError,
  ensureCategoryExists,
  buildDraftArticle,
}
