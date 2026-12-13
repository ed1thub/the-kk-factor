// Database seed script (T1.14).
//
// Loads the six agreed categories and labelled sample articles, so the news pages and API
// have data to show. Run it from the repository root:
//
//   npm run seed                 local database (server/.env)
//   node scripts/seed.js --yes --app-service-env
//                                on Azure App Service, from the SSH console in /home/site/wwwroot
//   node scripts/seed.js --remove-samples --yes --app-service-env
//                                deletes only the seed author's sample articles (runs instead of
//                                the seed; a normal seed run brings them back)
//
// Safe to run more than once:
// - categories are created or updated by slug (other categories are left alone);
// - only articles credited to the seed author are replaced; articles written by people are never touched;
// - users other than the seed author are never touched.
// With NODE_ENV=production (staging) it refuses to run without --yes.
//
// --app-service-env: an SSH session on App Service may not inherit the app settings, so this
// flag copies MONGODB_URI and NODE_ENV (only those two) from the running app's environment
// (/proc/1/environ) when they are missing. Values are never printed.

const crypto = require('node:crypto')
const fs = require('node:fs')
const mongoose = require('mongoose')
const Category = require('../src/models/Category')
const Article = require('../src/models/Article')
const User = require('../src/models/User')
const { CATEGORIES, SEED_AUTHOR, buildArticles } = require('./seedData')

// Creates or updates the six categories, matched by slug. Returns a map of slug to _id.
async function seedCategories() {
  await Category.bulkWrite(
    CATEGORIES.map((category) => ({
      updateOne: {
        filter: { slug: category.slug },
        update: { $set: category },
        upsert: true,
        runValidators: true,
      },
    })),
  )

  const saved = await Category.find({ slug: { $in: CATEGORIES.map((c) => c.slug) } })
    .select('_id slug')
    .lean()

  return new Map(saved.map((category) => [category.slug, category._id]))
}

// Creates the seed author once. Its password hash comes from random bytes that are
// never stored or shown, so nobody can log in as this account.
async function seedAuthor() {
  const existing = await User.findOne({ email: SEED_AUTHOR.email }).select('_id').lean()

  if (existing) {
    return existing._id
  }

  const unusablePassword = crypto.randomBytes(32).toString('hex')
  const passwordHash = await User.hashPassword(unusablePassword)
  const created = await User.create({ ...SEED_AUTHOR, passwordHash })

  return created._id
}

// Replaces the seed author's articles with a fresh set.
async function seedArticles(authorId, categoryIds, now) {
  const articles = buildArticles(now).map(({ categorySlug, ...article }) => ({
    ...article,
    category: categoryIds.get(categorySlug),
    author: authorId,
  }))

  // Only the seed author's articles are removed, never anyone else's.
  await Article.deleteMany({ author: authorId })
  await Article.insertMany(articles)

  return articles
}

async function seed({ now = new Date() } = {}) {
  const categoryIds = await seedCategories()
  const authorId = await seedAuthor()
  const articles = await seedArticles(authorId, categoryIds, now)

  return {
    categories: categoryIds.size,
    articles: articles.length,
    published: articles.filter((article) => article.status === 'published').length,
  }
}

// Deletes the seed author's sample articles and nothing else. Returns how many were deleted.
async function removeSamples() {
  const author = await User.findOne({ email: SEED_AUTHOR.email }).select('_id').lean()

  if (!author) {
    return 0
  }

  const { deletedCount } = await Article.deleteMany({ author: author._id })

  return deletedCount
}

// Settings the seed may copy from the running app's environment, and nothing else.
const APP_SERVICE_KEYS = ['MONGODB_URI', 'NODE_ENV']

// Parses a /proc/<pid>/environ file (NAME=value entries separated by NUL characters)
// and returns only the allowed keys.
function readAllowedSettings(environText, allowedKeys = APP_SERVICE_KEYS) {
  const settings = {}

  for (const entry of environText.split('\0')) {
    const separator = entry.indexOf('=')

    if (separator > 0) {
      const key = entry.slice(0, separator)

      if (allowedKeys.includes(key)) {
        settings[key] = entry.slice(separator + 1)
      }
    }
  }

  return settings
}

// Fills in missing settings from the app's process. Settings already set are kept.
function loadAppServiceSettings(environPath = '/proc/1/environ') {
  const settings = readAllowedSettings(fs.readFileSync(environPath, 'utf8'))

  for (const [key, value] of Object.entries(settings)) {
    if (!process.env[key]) {
      process.env[key] = value
    }
  }
}

// Shows which database will be changed, without the password or other credentials.
function describeTarget(uri) {
  try {
    const url = new URL(uri)
    return `${url.host}${url.pathname}`
  } catch {
    return '(unreadable MONGODB_URI)'
  }
}

async function main() {
  if (process.argv.includes('--app-service-env')) {
    loadAppServiceSettings()
  }

  // Loaded after the settings above, because env.js reads process.env once.
  const env = require('../src/config/env')

  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI is not set. Copy server/.env.example to server/.env.')
  }

  const remove = process.argv.includes('--remove-samples')

  if (env.isProduction && !process.argv.includes('--yes')) {
    const action = remove ? 'remove sample articles from' : 'seed'
    throw new Error(
      `NODE_ENV is production. To ${action} ${describeTarget(env.mongodbUri)}, run again with --yes.`,
    )
  }

  console.log(`[seed] ${remove ? 'Removing sample articles from' : 'Seeding'} ${describeTarget(env.mongodbUri)}`)
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 })

  try {
    if (remove) {
      console.log(`[seed] Removed ${await removeSamples()} sample articles`)
      return
    }

    const result = await seed()
    console.log(
      `[seed] Done: ${result.categories} categories, ${result.articles} sample articles ` +
        `(${result.published} published).`,
    )
  } finally {
    await mongoose.disconnect()
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`[seed] Failed: ${err.message}`)
    process.exitCode = 1
  })
}

module.exports = {
  seed,
  removeSamples,
  seedCategories,
  seedAuthor,
  seedArticles,
  describeTarget,
  readAllowedSettings,
  loadAppServiceSettings,
}
