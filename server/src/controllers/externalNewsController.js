const env = require('../config/env')
const ExternalArticle = require('../models/ExternalArticle')
const guardian = require('../services/guardianClient')
const { limitKey } = require('../middleware/rateLimit')

const { toExternalArticleResponse, toExternalArticleDetail } = ExternalArticle
const { SOURCE } = guardian

// GET /api/external-news?category=&limit=&q=&days= (T2.22, search T2.14)
// Public and read-only. Serves the stored copies only: the list never calls the provider,
// so its traffic does not use the daily quota. The body is left out of the list.
// Items past their expiry are filtered out even if the TTL monitor has not deleted them yet.
async function listExternalNews(req, res) {
  const { category, limit, search } = res.locals.externalNewsQuery
  const filter = {
    ...search,
    expiresAt: { $gt: new Date() },
    category: category ? { $eq: category } : { $in: guardian.CATEGORIES },
  }

  const items = await ExternalArticle.find(filter)
    .select('-body')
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

// Daily budget for articles fetched one at a time, counted per UTC day in this process.
// shortcut: per-process; with N App Service instances the budget is N times higher. Keep it
// in MongoDB if the API is ever scaled out.
// Each address also gets only a small share, so made-up IDs from one visitor cannot use up
// everyone's budget. The map holds at most one entry per counted fetch.
const onDemand = { day: '', used: 0, byAddress: new Map() }
const ON_DEMAND_PER_ADDRESS = 30

function takeOnDemandFetch(address, now = new Date()) {
  const day = now.toISOString().slice(0, 10)
  if (onDemand.day !== day) {
    onDemand.day = day
    onDemand.used = 0
    onDemand.byAddress.clear()
  }
  const own = onDemand.byAddress.get(address) ?? 0
  if (onDemand.used >= env.externalNewsOnDemandDailyLimit || own >= ON_DEMAND_PER_ADDRESS) return false
  onDemand.used += 1
  onDemand.byAddress.set(address, own + 1)
  return true
}

// Articles the provider refused for the key's tier today, so the same refusal is not paid
// for twice. Cleared with the budget each UTC day; capped so it cannot grow without limit.
const tierRefused = new Set()
const MAX_TIER_REFUSED = 1000

function resetOnDemandBudget() {
  onDemand.day = ''
  onDemand.used = 0
  onDemand.byAddress.clear()
  tierRefused.clear()
}

const UNAVAILABLE = { error: 'This article is not available right now' }
const PROVIDER_ONLY = { error: 'This article can only be read on The Guardian' }

// GET /api/external-news/article?id= (T2.22)
// One article with its body, for the portal's own article page. Uses the stored copy when
// there is a current one. Otherwise, within the daily budget, fetches the article from the
// provider once and stores it for less than 24 hours, so older articles can still be read.
async function getExternalArticle(req, res) {
  const { id } = res.locals.externalArticleQuery
  const now = new Date()

  const stored = await ExternalArticle.findOne({
    source: 'guardian',
    externalId: { $eq: id },
    expiresAt: { $gt: now },
    body: { $ne: null },
  })
    .sort({ fetchedAt: -1 })
    .lean()

  if (stored) {
    return res.json({ source: SOURCE, article: toExternalArticleDetail(stored) })
  }

  const day = now.toISOString().slice(0, 10)
  if (onDemand.day === day && tierRefused.has(id)) {
    return res.status(403).json(PROVIDER_ONLY)
  }

  if (!env.guardianApiKey || !takeOnDemandFetch(limitKey(req), now)) {
    return res.status(503).json(UNAVAILABLE)
  }

  let item
  try {
    item = await guardian.fetchArticle(id)
  } catch (err) {
    if (err instanceof guardian.GuardianNotFoundError) {
      return res.status(404).json({ error: 'Not found' })
    }
    if (err instanceof guardian.GuardianTierError) {
      if (tierRefused.size < MAX_TIER_REFUSED) tierRefused.add(id)
      return res.status(403).json(PROVIDER_ONLY)
    }
    if (err instanceof guardian.GuardianError) {
      // The message holds the status code only; request URLs (which contain the key) never do.
      console.warn(`[news] On-demand article fetch failed: ${err.message}`)
      return res.status(503).json(UNAVAILABLE)
    }
    throw err
  }

  const fetchedAt = new Date()
  const expiresAt = new Date(fetchedAt.getTime() + ExternalArticle.RETENTION_MS)
  await ExternalArticle.updateOne(
    { source: item.source, externalId: item.externalId, category: item.category },
    { $set: { ...item, fetchedAt, expiresAt } },
    { upsert: true },
  )

  return res.json({ source: SOURCE, article: toExternalArticleDetail(item) })
}

module.exports = { listExternalNews, getExternalArticle, resetOnDemandBudget }
