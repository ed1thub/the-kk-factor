const request = require('supertest')
const mongoose = require('mongoose')
const app = require('../src/app')
const Article = require('../src/models/Article')
const Category = require('../src/models/Category')
const Media = require('../src/models/Media')
const storage = require('../src/services/blobStorage')

// Tests for the public news endpoints (T1.13). The database is replaced by Jest mocks,
// like the other suites, so the tests check what the API asks MongoDB for and what it returns.

const technology = {
  _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439012'),
  name: 'Technology',
  slug: 'technology',
}

const sports = {
  _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439014'),
  name: 'Sports',
  slug: 'sports',
}

function makeArticle(overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439013'),
    title: 'Latest Technology News',
    summary: 'Latest developments in technology.',
    content: '<p>Body</p>',
    image: null,
    category: technology,
    author: { _id: new mongoose.Types.ObjectId(), name: 'News Editor' },
    status: 'published',
    publishedAt: new Date('2026-11-30T09:00:00.000Z'),
    ...overrides,
  }
}

// A stand-in for a Mongoose query: records every chained call and resolves to `result`.
function fakeQuery(result) {
  const calls = {}
  const query = {
    calls,
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject)
    },
  }

  for (const method of ['sort', 'skip', 'limit', 'select', 'lean']) {
    query[method] = jest.fn((arg) => {
      calls[method] = arg
      return query
    })
  }

  query.populate = jest.fn((path, fields) => {
    calls.populate = { ...calls.populate, [path]: fields }
    return query
  })

  return query
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('GET /api/categories', () => {
  it('returns categories in navigation order with only id, name and slug', async () => {
    const query = fakeQuery([sports, technology])
    jest.spyOn(Category, 'find').mockReturnValue(query)

    const res = await request(app).get('/api/categories')

    expect(res.status).toBe(200)
    expect(res.body).toEqual([
      { id: '507f1f77bcf86cd799439014', name: 'Sports', slug: 'sports' },
      { id: '507f1f77bcf86cd799439012', name: 'Technology', slug: 'technology' },
    ])
    expect(query.calls.sort).toEqual({ sortOrder: 1, name: 1 })
  })

  it('returns an empty list when there are no categories', async () => {
    jest.spyOn(Category, 'find').mockReturnValue(fakeQuery([]))

    const res = await request(app).get('/api/categories')

    expect(res.status).toBe(200)
    expect(res.body).toEqual([])
  })
})

describe('GET /api/articles', () => {
  it('returns published articles newest first with default pagination', async () => {
    const query = fakeQuery([makeArticle({ content: undefined })])
    const findMock = jest.spyOn(Article, 'find').mockReturnValue(query)
    const countMock = jest.spyOn(Article, 'countDocuments').mockResolvedValue(1)

    const res = await request(app).get('/api/articles')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      articles: [
        {
          id: '507f1f77bcf86cd799439013',
          title: 'Latest Technology News',
          summary: 'Latest developments in technology.',
          imageUrl: null,
          category: { id: '507f1f77bcf86cd799439012', name: 'Technology', slug: 'technology' },
          author: 'News Editor',
          publishedAt: '2026-11-30T09:00:00.000Z',
          isBreaking: false,
        },
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    })

    expect(findMock).toHaveBeenCalledWith({ status: 'published' }, '-content')
    expect(countMock).toHaveBeenCalledWith({ status: 'published' })
    expect(query.calls.sort).toEqual({ publishedAt: -1, _id: -1 })
    expect(query.calls.skip).toBe(0)
    expect(query.calls.limit).toBe(10)
  })

  it('never asks for more author or category fields than the response needs', async () => {
    const query = fakeQuery([])
    jest.spyOn(Article, 'find').mockReturnValue(query)
    jest.spyOn(Article, 'countDocuments').mockResolvedValue(0)

    await request(app).get('/api/articles')

    expect(query.calls.populate).toEqual({ category: 'name slug', author: 'name' })
  })

  it('filters by category slug and pages through results', async () => {
    const categoryQuery = fakeQuery({ _id: technology._id })
    const findOneMock = jest.spyOn(Category, 'findOne').mockReturnValue(categoryQuery)
    const query = fakeQuery([makeArticle()])
    const findMock = jest.spyOn(Article, 'find').mockReturnValue(query)
    jest.spyOn(Article, 'countDocuments').mockResolvedValue(25)

    const res = await request(app).get('/api/articles?category=technology&page=3&limit=5')

    expect(res.status).toBe(200)
    expect(findOneMock).toHaveBeenCalledWith({ slug: { $eq: 'technology' } })
    expect(findMock).toHaveBeenCalledWith({ status: 'published', category: technology._id }, '-content')
    expect(query.calls.skip).toBe(10)
    expect(query.calls.limit).toBe(5)
    expect(res.body.pagination).toEqual({ page: 3, limit: 5, total: 25, totalPages: 5 })
  })

  it('returns only breaking articles when breaking=true', async () => {
    const query = fakeQuery([makeArticle({ isBreaking: true })])
    const findMock = jest.spyOn(Article, 'find').mockReturnValue(query)
    const countMock = jest.spyOn(Article, 'countDocuments').mockResolvedValue(1)

    const res = await request(app).get('/api/articles?breaking=true&limit=5')

    expect(res.status).toBe(200)
    expect(findMock).toHaveBeenCalledWith({ status: 'published', isBreaking: true }, '-content')
    expect(countMock).toHaveBeenCalledWith({ status: 'published', isBreaking: true })
    expect(res.body.articles[0].isBreaking).toBe(true)
    expect(query.calls.limit).toBe(5)
  })

  it('combines the breaking filter with a category', async () => {
    jest.spyOn(Category, 'findOne').mockReturnValue(fakeQuery({ _id: technology._id }))
    const findMock = jest.spyOn(Article, 'find').mockReturnValue(fakeQuery([]))
    jest.spyOn(Article, 'countDocuments').mockResolvedValue(0)

    const res = await request(app).get('/api/articles?category=technology&breaking=true')

    expect(res.status).toBe(200)
    expect(findMock).toHaveBeenCalledWith({
      status: 'published',
      isBreaking: true,
      category: technology._id,
    }, '-content')
  })

  it('returns an empty list for an unknown category without querying articles', async () => {
    jest.spyOn(Category, 'findOne').mockReturnValue(fakeQuery(null))
    const findMock = jest.spyOn(Article, 'find')

    const res = await request(app).get('/api/articles?category=weather')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      articles: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
    })
    expect(findMock).not.toHaveBeenCalled()
  })

  it('returns an empty page past the last page', async () => {
    jest.spyOn(Article, 'find').mockReturnValue(fakeQuery([]))
    jest.spyOn(Article, 'countDocuments').mockResolvedValue(3)

    const res = await request(app).get('/api/articles?page=9')

    expect(res.status).toBe(200)
    expect(res.body.articles).toEqual([])
    expect(res.body.pagination).toEqual({ page: 9, limit: 10, total: 3, totalPages: 1 })
  })

  it('accepts the maximum limit of 100', async () => {
    const query = fakeQuery([])
    jest.spyOn(Article, 'find').mockReturnValue(query)
    jest.spyOn(Article, 'countDocuments').mockResolvedValue(0)

    const res = await request(app).get('/api/articles?limit=100')

    expect(res.status).toBe(200)
    expect(query.calls.limit).toBe(100)
  })

  it('uses a neutral byline if the author account is missing', async () => {
    jest.spyOn(Article, 'find').mockReturnValue(fakeQuery([makeArticle({ author: null })]))
    jest.spyOn(Article, 'countDocuments').mockResolvedValue(1)

    const res = await request(app).get('/api/articles')

    expect(res.body.articles[0].author).toBe('The KK Factor')
  })

  it('leaves out an article whose category no longer exists, instead of failing the page', async () => {
    jest.spyOn(Article, 'find').mockReturnValue(fakeQuery([makeArticle({ category: null }), makeArticle()]))
    jest.spyOn(Article, 'countDocuments').mockResolvedValue(2)

    const res = await request(app).get('/api/articles')

    expect(res.status).toBe(200)
    expect(res.body.articles).toHaveLength(1)
  })

  it.each([
    ['page=0', 'page'],
    ['page=-1', 'page'],
    ['page=1.5', 'page'],
    ['page=abc', 'page'],
    ['page=1&page=2', 'page'],
    ['page=99999999999999999999', 'page'],
    ['limit=0', 'limit'],
    ['limit=101', 'limit'],
    ['limit=ten', 'limit'],
    ['breaking=false', 'breaking'],
    ['breaking=yes', 'breaking'],
    ['breaking=true&breaking=true', 'breaking'],
    ['category=', 'category'],
    ['category=Technology', 'category'],
    ['category=tech%20news', 'category'],
    [`category=${'a'.repeat(51)}`, 'category'],
  ])('rejects %s with 400', async (queryString, field) => {
    const findMock = jest.spyOn(Article, 'find')

    const res = await request(app).get(`/api/articles?${queryString}`)

    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(field)
    expect(findMock).not.toHaveBeenCalled()
  })

  it('ignores bracket syntax, so query operators cannot reach MongoDB', async () => {
    const findMock = jest.spyOn(Article, 'find').mockReturnValue(fakeQuery([]))
    jest.spyOn(Article, 'countDocuments').mockResolvedValue(0)

    const res = await request(app).get('/api/articles?category[$ne]=x')

    expect(res.status).toBe(200)
    expect(findMock).toHaveBeenCalledWith({ status: 'published' }, '-content')
  })

  it('hides database error details in production responses', async () => {
    const env = require('../src/config/env')
    const wasProduction = env.isProduction
    env.isProduction = true
    jest.spyOn(console, 'error').mockImplementation(() => {})
    jest.spyOn(Article, 'find').mockImplementation(() => {
      throw new Error('connection to cluster0 lost')
    })
    jest.spyOn(Article, 'countDocuments').mockResolvedValue(0)

    try {
      const res = await request(app).get('/api/articles')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Internal server error' })
    } finally {
      env.isProduction = wasProduction
    }
  })
})

describe('GET /api/articles/:id', () => {
  it('returns 404 for an article whose category no longer exists', async () => {
    jest.spyOn(Article, 'findOne').mockReturnValue(fakeQuery(makeArticle({ category: null })))

    const res = await request(app).get('/api/articles/507f1f77bcf86cd799439013')

    expect(res.status).toBe(404)
  })

  it('returns one published article', async () => {
    const query = fakeQuery(makeArticle())
    const findOneMock = jest.spyOn(Article, 'findOne').mockReturnValue(query)

    const res = await request(app).get('/api/articles/507f1f77bcf86cd799439013')

    expect(res.status).toBe(200)
    expect(res.body.id).toBe('507f1f77bcf86cd799439013')
    expect(res.body.author).toBe('News Editor')
    expect(findOneMock).toHaveBeenCalledWith({
      _id: '507f1f77bcf86cd799439013',
      status: 'published',
    })
    expect(query.calls.populate).toEqual({ category: 'name slug', author: 'name' })
  })

  it('returns 404 for a missing or unpublished article', async () => {
    jest.spyOn(Article, 'findOne').mockReturnValue(fakeQuery(null))

    const res = await request(app).get('/api/articles/507f1f77bcf86cd799439099')

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Not found' })
  })

  it.each(['123', 'not-an-id', '507f1f77bcf86cd79943901Z', '507f1f77bcf86cd7994390130'])(
    'rejects the ID %s with 400',
    async (id) => {
      const findOneMock = jest.spyOn(Article, 'findOne')

      const res = await request(app).get(`/api/articles/${id}`)

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid article ID' })
      expect(findOneMock).not.toHaveBeenCalled()
    },
  )
})

// Runs Mongoose validation (no database needed) and returns the field errors, or {} if valid.
async function validationErrors(document) {
  try {
    await document.validate()
    return {}
  } catch (error) {
    return error.errors
  }
}

describe('Article and Category models', () => {
  const validArticle = () => ({
    title: 'Title',
    summary: 'Summary',
    content: '<p>Body</p>',
    category: technology._id,
    author: new mongoose.Types.ObjectId(),
  })

  it('defaults new articles to draft, not breaking and with no image', async () => {
    const article = new Article(validArticle())

    expect(await validationErrors(article)).toEqual({})
    expect(article.status).toBe('draft')
    expect(article.isBreaking).toBe(false)
    expect(article.image).toBeNull()
  })

  it('requires the seven agreed content fields', async () => {
    const errors = await validationErrors(new Article({ status: 'draft' }))

    for (const field of ['title', 'summary', 'content', 'category', 'author']) {
      expect(errors[field]).toBeDefined()
    }
  })

  it('requires publishedAt for published articles and scheduledFor for scheduled ones', async () => {
    const published = await validationErrors(new Article({ ...validArticle(), status: 'published' }))
    const scheduled = await validationErrors(new Article({ ...validArticle(), status: 'scheduled' }))

    expect(published.publishedAt).toBeDefined()
    expect(scheduled.scheduledFor).toBeDefined()
  })

  it('rejects an unknown status', async () => {
    const errors = await validationErrors(new Article({ ...validArticle(), status: 'archived' }))

    expect(errors.status).toBeDefined()
  })

  it('defines the indexes from the data model', () => {
    const indexes = Article.schema.indexes().map(([fields]) => fields)

    expect(indexes).toEqual(
      expect.arrayContaining([
        { status: 1, category: 1, publishedAt: -1 },
        { status: 1, publishedAt: -1 },
        { status: 1, scheduledFor: 1 },
        { status: 1, isBreaking: 1, publishedAt: -1 },
      ]),
    )
  })

  it('stores category slugs in lowercase and rejects invalid ones', async () => {
    const good = new Category({ name: 'Technology', slug: 'Technology' })
    const bad = new Category({ name: 'Bad', slug: 'tech news' })

    expect(await validationErrors(good)).toEqual({})
    expect(good.slug).toBe('technology')
    expect((await validationErrors(bad)).slug).toBeDefined()
  })

  it('keeps category names and slugs unique', () => {
    expect(Category.schema.path('name').options.unique).toBe(true)
    expect(Category.schema.path('slug').options.unique).toBe(true)
  })
})

describe('Article image integration (T2.12)', () => {
  const articleId = '507f1f77bcf86cd799439013'

  const imageId = new mongoose.Types.ObjectId(
    '507f1f77bcf86cd799439021',
  )

  const secondImageId = new mongoose.Types.ObjectId(
    '507f1f77bcf86cd799439022',
  )

  const signedImageUrl =
    'https://example.invalid/media/article-image?sp=r'

  const expectedMediaFilter = {
    _id: {
      $in: [String(imageId)],
    },
    kind: 'image',
    $or: [
      { deletionState: 'active' },
      { deletionState: { $exists: false } },
    ],
  }

  beforeEach(() => {
    jest.spyOn(Media, 'find')
      .mockReturnValue(fakeQuery([
        {
          _id: imageId,
          blobName: 'article-image-001',
        },
      ]))

    jest.spyOn(storage, 'generateReadUrl')
      .mockResolvedValue(signedImageUrl)

    jest.spyOn(console, 'warn')
      .mockImplementation(() => undefined)
  })

  test('returns a signed image URL for a published article', async () => {
    jest.spyOn(Article, 'findOne')
      .mockReturnValue(fakeQuery(
        makeArticle({ image: imageId }),
      ))

    const response = await request(app)
      .get(`/api/articles/${articleId}`)

    expect(response.status).toBe(200)

    expect(response.body.imageUrl)
      .toBe(signedImageUrl)

    expect(response.headers['cache-control'])
      .toBe('no-store')

    expect(Media.find)
      .toHaveBeenCalledWith(expectedMediaFilter)

    expect(storage.generateReadUrl)
      .toHaveBeenCalledWith('article-image-001')

    expect(response.body)
      .not.toHaveProperty('blobName')

    expect(response.body)
      .not.toHaveProperty('deletionState')
  })

  test('returns signed image URLs in the article listing', async () => {
    jest.spyOn(Article, 'find')
      .mockReturnValue(fakeQuery([
        makeArticle({ image: imageId }),
      ]))

    jest.spyOn(Article, 'countDocuments')
      .mockResolvedValue(1)

    const response = await request(app)
      .get('/api/articles')

    expect(response.status).toBe(200)

    expect(response.body.articles[0].imageUrl)
      .toBe(signedImageUrl)

    expect(response.headers['cache-control'])
      .toBe('no-store')

    expect(Media.find)
      .toHaveBeenCalledTimes(1)
  })

  test('does not query media when articles have no images', async () => {
    jest.spyOn(Article, 'find')
      .mockReturnValue(fakeQuery([
        makeArticle({ image: null }),
      ]))

    jest.spyOn(Article, 'countDocuments')
      .mockResolvedValue(1)

    const response = await request(app)
      .get('/api/articles')

    expect(response.status).toBe(200)

    expect(response.body.articles[0].imageUrl)
      .toBeNull()

    expect(Media.find)
      .not.toHaveBeenCalled()

    expect(storage.generateReadUrl)
      .not.toHaveBeenCalled()
  })

  test('signs a shared image only once per request', async () => {
    jest.spyOn(Article, 'find')
      .mockReturnValue(fakeQuery([
        makeArticle({ image: imageId }),

        makeArticle({
          _id: new mongoose.Types.ObjectId(),
          image: imageId,
        }),
      ]))

    jest.spyOn(Article, 'countDocuments')
      .mockResolvedValue(2)

    const response = await request(app)
      .get('/api/articles')

    expect(response.status).toBe(200)

    expect(response.body.articles).toHaveLength(2)

    expect(response.body.articles[0].imageUrl)
      .toBe(signedImageUrl)

    expect(response.body.articles[1].imageUrl)
      .toBe(signedImageUrl)

    expect(Media.find)
      .toHaveBeenCalledWith(expectedMediaFilter)

    expect(storage.generateReadUrl)
      .toHaveBeenCalledTimes(1)
  })

  test('returns null when an image reference is unavailable', async () => {
    jest.spyOn(Article, 'findOne')
      .mockReturnValue(fakeQuery(
        makeArticle({ image: imageId }),
      ))

    Media.find.mockReturnValue(fakeQuery([]))

    const response = await request(app)
      .get(`/api/articles/${articleId}`)

    expect(response.status).toBe(200)

    expect(response.body.imageUrl)
      .toBeNull()

    expect(Media.find)
      .toHaveBeenCalledWith(expectedMediaFilter)

    expect(storage.generateReadUrl)
      .not.toHaveBeenCalled()
  })

  test('preserves article content when storage signing fails', async () => {
    jest.spyOn(Article, 'findOne')
      .mockReturnValue(fakeQuery(
        makeArticle({ image: imageId }),
      ))

    storage.generateReadUrl.mockRejectedValue(
      new Error('Internal storage failure'),
    )

    const response = await request(app)
      .get(`/api/articles/${articleId}`)

    expect(response.status).toBe(200)
    expect(response.body.imageUrl).toBeNull()

    expect(response.body.title)
      .toBe('Latest Technology News')

    expect(response.body.content)
      .toBe('<p>Body</p>')

    expect(response.body)
      .not.toHaveProperty('error')
  })

  test('preserves other images when one signing operation fails', async () => {
    jest.spyOn(Article, 'find')
      .mockReturnValue(fakeQuery([
        makeArticle({ image: imageId }),

        makeArticle({
          _id: new mongoose.Types.ObjectId(),
          image: secondImageId,
        }),
      ]))

    jest.spyOn(Article, 'countDocuments')
      .mockResolvedValue(2)

    Media.find.mockReturnValue(fakeQuery([
      {
        _id: imageId,
        blobName: 'article-image-001',
      },
      {
        _id: secondImageId,
        blobName: 'article-image-002',
      },
    ]))

    storage.generateReadUrl
      .mockRejectedValueOnce(
        new Error('Simulated storage failure'),
      )
      .mockResolvedValueOnce(signedImageUrl)

    const response = await request(app)
      .get('/api/articles')

    expect(response.status).toBe(200)

    expect(response.body.articles[0].imageUrl)
      .toBeNull()

    expect(response.body.articles[1].imageUrl)
      .toBe(signedImageUrl)

    expect(storage.generateReadUrl)
      .toHaveBeenCalledTimes(2)
  })

  test('does not resolve images for unpublished or missing articles', async () => {
    jest.spyOn(Article, 'findOne')
      .mockReturnValue(fakeQuery(null))

    const response = await request(app)
      .get(`/api/articles/${articleId}`)

    expect(response.status).toBe(404)

    expect(Article.findOne)
      .toHaveBeenCalledWith({
        _id: articleId,
        status: 'published',
      })

    expect(Media.find)
      .not.toHaveBeenCalled()

    expect(storage.generateReadUrl)
      .not.toHaveBeenCalled()
  })
})
