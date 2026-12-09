const ExternalArticle = require('../models/ExternalArticle')
const { SOURCE } = require('../services/guardianClient')

const { toExternalArticleResponse } = ExternalArticle

// GET /api/external-news?category=&limit= (T2.22)
// Public and read-only. Serves the stored copies only: a page view never calls the provider,
// so the daily quota depends on the refresh schedule, not on traffic.
// Items past their expiry are filtered out even if the TTL monitor has not deleted them yet.
async function listExternalNews(req, res) {
  const { category, limit } = res.locals.externalNewsQuery
  const filter = { expiresAt: { $gt: new Date() } }
  if (category) filter.category = category

  const items = await ExternalArticle.find(filter)
    .sort({ publishedAt: -1, _id: -1 })
    .limit(limit)
    .lean()

  const updatedAt = items.length
    ? new Date(Math.max(...items.map((item) => new Date(item.fetchedAt).getTime())))
    : null

  return res.json({
    source: SOURCE,
    items: items.map(toExternalArticleResponse),
    updatedAt,
  })
}

module.exports = { listExternalNews }
