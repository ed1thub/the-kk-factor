const mongoose = require('mongoose')
const Article = require('../src/models/Article')
const Category = require('../src/models/Category')
const User = require('../src/models/User')
const { CATEGORIES, SEED_AUTHOR, PUBLISHED_PER_CATEGORY, buildArticles } = require('../scripts/seedData')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { seed, removeSamples, describeTarget, readAllowedSettings, loadAppServiceSettings } = require('../scripts/seed')

// Tests for the database seed (T1.14). The data is checked against the real models,
// and the database calls are mocked, like the other suites.

const NOW = new Date('2026-12-01T00:00:00.000Z')

afterEach(() => {
  jest.restoreAllMocks()
})

describe('seed data', () => {
  it('has the six categories agreed with the client, in navigation order', () => {
    expect(CATEGORIES).toEqual([
      { name: 'Sports', slug: 'sports', sortOrder: 1 },
      { name: 'Business', slug: 'business', sortOrder: 2 },
      { name: 'Health', slug: 'health', sortOrder: 3 },
      { name: 'Technology', slug: 'technology', sortOrder: 4 },
      { name: 'Entertainment', slug: 'entertainment', sortOrder: 5 },
      { name: 'Travel', slug: 'travel', sortOrder: 6 },
    ])
  })

  it('gives every category the same number of published articles', () => {
    const published = buildArticles(NOW).filter((article) => article.status === 'published')

    expect(published).toHaveLength(CATEGORIES.length * PUBLISHED_PER_CATEGORY)

    for (const category of CATEGORIES) {
      const inCategory = published.filter((article) => article.categorySlug === category.slug)
      expect(inCategory).toHaveLength(PUBLISHED_PER_CATEGORY)
    }
  })

  it('includes one draft, one scheduled and one unpublished article, and one breaking article', () => {
    const articles = buildArticles(NOW)
    const count = (status) => articles.filter((article) => article.status === status).length

    expect(count('draft')).toBe(1)
    expect(count('scheduled')).toBe(1)
    expect(count('unpublished')).toBe(1)
    expect(articles.filter((article) => article.isBreaking)).toHaveLength(1)
    expect(articles.find((article) => article.isBreaking).status).toBe('published')
  })

  it('gives published articles distinct dates in the past, newest first', () => {
    const dates = buildArticles(NOW)
      .filter((article) => article.status === 'published')
      .map((article) => article.publishedAt.getTime())

    expect(new Set(dates).size).toBe(dates.length)
    expect(dates.every((time) => time < NOW.getTime())).toBe(true)
    expect([...dates].sort((a, b) => b - a)).toEqual(dates)
  })

  it('labels every article as sample content and never as real news', () => {
    for (const article of buildArticles(NOW)) {
      expect(article.title).toMatch(/^Sample /)
      expect(article.content).toContain('It is not real news.')
    }
  })

  it('only uses categories that exist in the seed', () => {
    const slugs = new Set(CATEGORIES.map((category) => category.slug))

    for (const article of buildArticles(NOW)) {
      expect(slugs.has(article.categorySlug)).toBe(true)
    }
  })

  it('passes the Category and Article model validation', async () => {
    for (const category of CATEGORIES) {
      await expect(new Category(category).validate()).resolves.toBeUndefined()
    }

    for (const { categorySlug: _slug, ...article } of buildArticles(NOW)) {
      const document = new Article({
        ...article,
        category: new mongoose.Types.ObjectId(),
        author: new mongoose.Types.ObjectId(),
      })

      await expect(document.validate()).resolves.toBeUndefined()
    }
  })

  it('credits articles to an Editor on the reserved example.com domain', () => {
    expect(SEED_AUTHOR.role).toBe('editor')
    expect(SEED_AUTHOR.email).toMatch(/@example\.com$/)
  })
})

describe('seed()', () => {
  const authorId = new mongoose.Types.ObjectId()

  function mockDatabase({ authorExists }) {
    const categoryIds = CATEGORIES.map((category) => ({
      _id: new mongoose.Types.ObjectId(),
      slug: category.slug,
    }))

    const mocks = {
      bulkWrite: jest.spyOn(Category, 'bulkWrite').mockResolvedValue({}),
      categoryFind: jest.spyOn(Category, 'find').mockReturnValue({
        select: () => ({ lean: () => Promise.resolve(categoryIds) }),
      }),
      userFindOne: jest.spyOn(User, 'findOne').mockReturnValue({
        select: () => ({ lean: () => Promise.resolve(authorExists ? { _id: authorId } : null) }),
      }),
      userCreate: jest.spyOn(User, 'create').mockResolvedValue({ _id: authorId }),
      deleteMany: jest.spyOn(Article, 'deleteMany').mockResolvedValue({ deletedCount: 0 }),
      insertMany: jest.spyOn(Article, 'insertMany').mockResolvedValue([]),
    }

    return { mocks, categoryIds }
  }

  it('upserts the categories by slug', async () => {
    const { mocks } = mockDatabase({ authorExists: true })

    await seed({ now: NOW })

    const operations = mocks.bulkWrite.mock.calls[0][0]
    expect(operations).toHaveLength(6)
    expect(operations[0].updateOne).toEqual({
      filter: { slug: 'sports' },
      update: { $set: { name: 'Sports', slug: 'sports', sortOrder: 1 } },
      upsert: true,
      runValidators: true,
    })
  })

  it('only deletes articles credited to the seed author', async () => {
    const { mocks } = mockDatabase({ authorExists: true })

    await seed({ now: NOW })

    expect(mocks.deleteMany).toHaveBeenCalledTimes(1)
    expect(mocks.deleteMany).toHaveBeenCalledWith({ author: authorId })
  })

  it('inserts every sample article with its category and the seed author', async () => {
    const { mocks, categoryIds } = mockDatabase({ authorExists: true })

    const result = await seed({ now: NOW })

    const inserted = mocks.insertMany.mock.calls[0][0]
    const sportsId = categoryIds.find((category) => category.slug === 'sports')._id

    expect(inserted).toHaveLength(buildArticles(NOW).length)
    expect(inserted.every((article) => article.author === authorId)).toBe(true)
    expect(inserted.every((article) => article.category)).toBe(true)
    expect(inserted.every((article) => article.categorySlug === undefined)).toBe(true)
    expect(inserted[0].category).toBe(sportsId)
    expect(result).toEqual({ categories: 6, articles: 27, published: 24 })
  })

  it('reuses the seed author when it already exists', async () => {
    const { mocks } = mockDatabase({ authorExists: true })

    await seed({ now: NOW })

    expect(mocks.userCreate).not.toHaveBeenCalled()
  })

  it('creates the seed author with an unusable random password when missing', async () => {
    const { mocks } = mockDatabase({ authorExists: false })
    const hashSpy = jest.spyOn(User, 'hashPassword')

    await seed({ now: NOW })

    expect(mocks.userCreate).toHaveBeenCalledTimes(1)

    const created = mocks.userCreate.mock.calls[0][0]
    const randomPassword = hashSpy.mock.calls[0][0]

    expect(created).toMatchObject(SEED_AUTHOR)
    expect(created.passwordHash).toMatch(/^\$2[aby]\$12\$/)
    expect(created.password).toBeUndefined()
    expect(randomPassword).toMatch(/^[a-f0-9]{64}$/)
  })
})

describe('removeSamples()', () => {
  const authorId = new mongoose.Types.ObjectId()

  function mockAuthor(found) {
    jest.spyOn(User, 'findOne').mockReturnValue({
      select: () => ({ lean: () => Promise.resolve(found ? { _id: authorId } : null) }),
    })
    return jest.spyOn(Article, 'deleteMany').mockResolvedValue({ deletedCount: 27 })
  }

  it('deletes only the seed author articles and returns the count', async () => {
    const deleteMany = mockAuthor(true)

    await expect(removeSamples()).resolves.toBe(27)
    expect(deleteMany).toHaveBeenCalledTimes(1)
    expect(deleteMany).toHaveBeenCalledWith({ author: authorId })
  })

  it('returns 0 and deletes nothing when the seed author does not exist', async () => {
    const deleteMany = mockAuthor(false)

    await expect(removeSamples()).resolves.toBe(0)
    expect(deleteMany).not.toHaveBeenCalled()
  })
})

describe('describeTarget()', () => {
  it('shows the host and database but never the credentials', () => {
    const target = describeTarget('mongodb+srv://user:secret@cluster0.example.net/kkfactor?retryWrites=true')

    expect(target).toBe('cluster0.example.net/kkfactor')
    expect(target).not.toContain('secret')
    expect(target).not.toContain('user')
  })

  it('does not echo an unreadable value', () => {
    expect(describeTarget('not a uri with password')).toBe('(unreadable MONGODB_URI)')
  })
})

describe('App Service settings (--app-service-env)', () => {
  const environ = [
    'PATH=/usr/bin',
    'MONGODB_URI=mongodb+srv://u:p@cluster0.example.net/kkfactor?retryWrites=true&w=majority',
    'NODE_ENV=production',
    'JWT_ACCESS_SECRET=never-copied',
    '',
  ].join('\0')

  it('reads only MONGODB_URI and NODE_ENV, keeping values that contain = and &', () => {
    expect(readAllowedSettings(environ)).toEqual({
      MONGODB_URI: 'mongodb+srv://u:p@cluster0.example.net/kkfactor?retryWrites=true&w=majority',
      NODE_ENV: 'production',
    })
  })

  it('fills in missing settings without overwriting ones already set', () => {
    const file = path.join(os.tmpdir(), `environ-${process.pid}`)
    fs.writeFileSync(file, environ)

    const saved = { MONGODB_URI: process.env.MONGODB_URI, NODE_ENV: process.env.NODE_ENV }
    delete process.env.MONGODB_URI
    process.env.NODE_ENV = 'test'

    try {
      loadAppServiceSettings(file)

      expect(process.env.MONGODB_URI).toContain('cluster0.example.net/kkfactor')
      expect(process.env.NODE_ENV).toBe('test')
      expect(process.env.JWT_ACCESS_SECRET).not.toBe('never-copied')
    } finally {
      fs.rmSync(file)
      if (saved.MONGODB_URI === undefined) delete process.env.MONGODB_URI
      else process.env.MONGODB_URI = saved.MONGODB_URI
      process.env.NODE_ENV = saved.NODE_ENV
    }
  })
})
