const mongoose = require('mongoose')
const env = require('../config/env')
const ExternalArticle = require('../models/ExternalArticle')
const guardian = require('./guardianClient')

// Scheduled refresh of external headlines (T2.22).
// Every refresh re-requests each category, so stored copies are replaced well within the
// 24 hours the Open Platform terms allow; items the provider no longer returns expire
// through the TTL index on ExternalArticle.expiresAt.

// The categories are requested one after another with a short pause, to stay well under
// the provider's per-second limit.
const PAUSE_BETWEEN_CATEGORIES_MS = 1_500

// When the database is not connected yet (for example just after startup), try again soon
// instead of waiting a full refresh interval.
const DATABASE_RETRY_MS = 60_000

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function saveCategory(items, now) {
  if (items.length === 0) return 0

  const expiresAt = new Date(now.getTime() + ExternalArticle.RETENTION_MS)
  const operations = items.map((item) => ({
    updateOne: {
      filter: { source: item.source, externalId: item.externalId, category: item.category },
      update: { $set: { ...item, fetchedAt: now, expiresAt } },
      upsert: true,
    },
  }))

  await ExternalArticle.bulkWrite(operations, { ordered: false })
  return items.length
}

// Refreshes every category once. One failing category does not stop the others.
// Returns a summary for logging and tests; it never contains the key or request URLs.
async function refreshExternalNews({ fetchImpl, pauseMs = PAUSE_BETWEEN_CATEGORIES_MS } = {}) {
  const summary = { saved: 0, failed: [] }

  for (const [index, category] of guardian.CATEGORIES.entries()) {
    if (index > 0 && pauseMs > 0) await wait(pauseMs)

    try {
      const items = await guardian.fetchCategory(category, fetchImpl)
      summary.saved += await saveCategory(items, new Date())
    } catch (err) {
      summary.failed.push({ category, reason: err instanceof guardian.GuardianError ? err.message : 'storage error' })
    }
  }

  return summary
}

// Starts the schedule: one refresh now, then one every EXTERNAL_NEWS_REFRESH_MINUTES.
// shortcut: every API instance runs its own schedule, so N instances use N times the Guardian
// quota. Run it on one instance only if the API is ever scaled out.
// Does nothing without a key, so local development and CI never call the provider.
function startExternalNewsSchedule() {
  if (!env.guardianApiKey) {
    console.log('[news] GUARDIAN_API_KEY is not set; external news is off.')
    return null
  }

  let running = false
  const run = async () => {
    if (running) return
    if (mongoose.connection.readyState !== 1) {
      setTimeout(run, DATABASE_RETRY_MS).unref()
      return
    }
    running = true
    try {
      const { saved, failed } = await refreshExternalNews()
      const failures = failed.map((f) => `${f.category}: ${f.reason}`).join('; ')
      console.log(`[news] Refreshed external news: ${saved} items saved${failures ? `; failed: ${failures}` : ''}`)
    } finally {
      running = false
    }
  }

  run()
  const timer = setInterval(run, env.externalNewsRefreshMinutes * 60 * 1000)
  timer.unref()
  return timer
}

module.exports = { refreshExternalNews, startExternalNewsSchedule }
