const Article = require('../models/Article')
const Category = require('../models/Category')
const LiveStory = require('../models/LiveStory')
const LiveUpdate = require('../models/LiveUpdate')
const Media = require('../models/Media')
const User = require('../models/User')
const UserChange = require('../models/UserChange')
const { getImageUrls } = require('./mediaUrls')

// Figures and lists for the CMS dashboard (T3.29). Read only: nothing here is stored.
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const CHART_DAYS = 30
const OLD_DRAFT_DAYS = 7
const QUIET_STORY_HOURS = 3
const QUIET_STORIES = 3
const LIST_SIZE = 5 // drafts, and activity

// The last 30 calendar days in the time zone, oldest first: ["2026-11-29", ..., "2026-12-28"].
function lastDays(timeZone, now) {
  // en-CA writes dates as 2026-12-28.
  const today = Date.parse(new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now))
  return Array.from({ length: CHART_DAYS }, (_, index) => (
    new Date(today - (CHART_DAYS - 1 - index) * DAY_MS).toISOString().slice(0, 10)
  ))
}

const countBy = (model, field, match = {}) => model
  .aggregate([{ $match: match }, { $group: { _id: `$${field}`, count: { $sum: 1 } } }])
  .then((groups) => new Map(groups.map(({ _id, count }) => [String(_id), count])))

async function publishedPerDay(timeZone, now) {
  const counts = new Map((await Article.aggregate([
    // Two days more than the chart, because a local day can start before or after the UTC day.
    { $match: { status: 'published', publishedAt: { $gt: new Date(now - (CHART_DAYS + 2) * DAY_MS) } } },
    { $group: { _id: { $dateToString: { date: '$publishedAt', format: '%Y-%m-%d', timezone: timeZone } }, count: { $sum: 1 } } },
  ])).map(({ _id, count }) => [_id, count]))
  return lastDays(timeZone, now).map((date) => ({ date, count: counts.get(date) ?? 0 }))
}

const activity = (at, user, action, target = null) => ({
  at: at.toISOString(),
  by: user?.name ?? null, // null: the account was deleted
  action,
  target,
})
const target = (item, name) => (item ? { id: String(item._id), name } : null)

async function articleActivity() {
  // Every entry of the history also changes updatedAt, so the newest entries are in these articles.
  const articles = await Article.find({}, { title: 1, editHistory: { $slice: -LIST_SIZE } })
    .sort({ updatedAt: -1 })
    .limit(LIST_SIZE)
    .populate('editHistory.user', 'name')
    .lean()

  return articles.flatMap((article) => {
    const entries = article.editHistory ?? []
    // Several saves in a row by one person count as one.
    return entries
      .filter((entry, index) => {
        const next = entries[index + 1]
        return !(entry.action === 'edited' && next?.action === 'edited' && String(entry.user?._id) === String(next.user?._id))
      })
      .map((entry) => activity(entry.at, entry.user, `article-${entry.action}`, target(article, article.title)))
  })
}

async function recentActivity(isAdmin) {
  const newest = (model, field) => model.find().sort({ [field]: -1 }).limit(LIST_SIZE)

  const lists = await Promise.all([
    articleActivity(),
    newest(Media, 'createdAt').populate('uploadedBy', 'name').lean().then((items) => items.map((item) => (
      activity(item.createdAt, item.uploadedBy, 'media-uploaded', target(item, item.originalName))
    ))),
    newest(LiveStory, 'createdAt').populate('createdBy', 'name').lean().then((stories) => stories.map((story) => (
      activity(story.createdAt, story.createdBy, 'story-opened', target(story, story.title))
    ))),
    newest(LiveUpdate, '_id').populate('author', 'name').populate('story', 'title').lean().then((updates) => updates.map((update) => (
      activity(update.createdAt, update.author, 'update-posted', target(update.story, update.story?.title))
    ))),
    // Account changes are for Admins only, like the Users screen.
    isAdmin
      ? newest(UserChange, 'at').populate('changedBy user', 'name').lean().then((changes) => changes.map((change) => (
        activity(change.at, change.changedBy, `user-${change.action}`, target(change.user, change.user?.name))
      )))
      : [],
  ])

  return lists.flat().sort((a, b) => b.at.localeCompare(a.at)).slice(0, LIST_SIZE)
}

async function buildSummary({ timeZone, isAdmin, now = new Date() }) {
  const [statuses, oldDrafts, perDay, categories, byCategory, media, stories, drafts, recent, users] = await Promise.all([
    countBy(Article, 'status'),
    Article.countDocuments({ status: 'draft', updatedAt: { $lt: new Date(now - OLD_DRAFT_DAYS * DAY_MS) } }),
    publishedPerDay(timeZone, now),
    Category.find().sort({ sortOrder: 1, name: 1 }).select('name').lean(),
    countBy(Article, 'category', { status: 'published' }),
    countBy(Media, 'kind'),
    LiveStory.find({ status: 'active' }).select('title createdAt lastUpdateAt').lean(),
    Article.find({ status: 'draft' }).select('title category image updatedAt').sort({ updatedAt: -1, _id: -1 })
      .limit(LIST_SIZE).populate('category', 'name').lean(),
    recentActivity(isAdmin),
    isAdmin ? User.countDocuments() : null,
  ])

  const covers = await getImageUrls(drafts.map((draft) => draft.image))
  const articles = Object.fromEntries(Article.STATUSES.map((status) => [status, statuses.get(status) ?? 0]))
  // A story without updates counts from the moment it was opened.
  const lastNews = stories
    .map((story) => ({ id: String(story._id), title: story.title, at: story.lastUpdateAt ?? story.createdAt }))
    .sort((a, b) => a.at - b.at)

  return {
    articles: { total: Object.values(articles).reduce((sum, count) => sum + count, 0), ...articles, oldDrafts },
    publishedPerDay: perDay,
    publishedByCategory: categories.map(({ _id, name }) => ({ id: String(_id), name, count: byCategory.get(String(_id)) ?? 0 })),
    media: { image: media.get('image') ?? 0, audio: media.get('audio') ?? 0 },
    liveStories: {
      active: stories.length,
      lastUpdateAt: lastNews.at(-1)?.at.toISOString() ?? null,
      quiet: lastNews
        .filter((story) => now - story.at >= QUIET_STORY_HOURS * HOUR_MS)
        .slice(0, QUIET_STORIES)
        .map((story) => ({ id: story.id, title: story.title, since: story.at.toISOString() })),
    },
    recentDrafts: drafts.map((draft) => ({
      id: String(draft._id),
      title: draft.title,
      category: draft.category?.name ?? null,
      imageUrl: covers.get(String(draft.image)) ?? null,
      updatedAt: draft.updatedAt.toISOString(),
    })),
    activity: recent,
    ...(isAdmin && { users }),
  }
}

module.exports = { buildSummary, lastDays }
