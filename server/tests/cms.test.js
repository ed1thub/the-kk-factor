const request = require('supertest')
const mongoose = require('mongoose')

// Simulate authenticated roles for isolated CMS route tests.
// The actual authorization middleware remains enabled.
jest.mock('../src/middleware/authenticate', () => {
  return (req, res, next) => {
    const role = req.headers['x-cms-test-role']

    if (!role) {
      return res.status(401).json({
        error: 'Authentication required',
      })
    }

    req.user = {
      _id: '507f1f77bcf86cd799439099',
      role,
    }

    next()
  }
})

const app = require('../src/app')
const Article = require('../src/models/Article')

const articleId = '507f1f77bcf86cd799439013'
const categoryId = '507f1f77bcf86cd799439012'
const imageId = '507f1f77bcf86cd799439021'

const basePath = '/api/admin/articles'

function makeArticle(overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId(articleId),
    title: 'Technology News',
    summary: 'Latest developments in technology.',
    content: '<p>Article content</p>',
    image: new mongoose.Types.ObjectId(imageId),

    category: {
      _id: new mongoose.Types.ObjectId(categoryId),
      name: 'Technology',
      slug: 'technology',
    },

    author: {
      _id: new mongoose.Types.ObjectId(),
      name: 'News Editor',
      email: 'editor@example.invalid',
      passwordHash: 'test-private-field',
    },

    status: 'draft',
    publishedAt: null,
    scheduledFor: null,
    isBreaking: false,

    createdAt: new Date('2026-12-11T00:00:00.000Z'),
    updatedAt: new Date('2026-12-11T01:00:00.000Z'),

    ...overrides,
  }
}

function fakeQuery(result) {
  const query = {
    sort: jest.fn(),
    skip: jest.fn(),
    limit: jest.fn(),
    populate: jest.fn(),
    lean: jest.fn().mockResolvedValue(result),
  }

  query.sort.mockReturnValue(query)
  query.skip.mockReturnValue(query)
  query.limit.mockReturnValue(query)
  query.populate.mockReturnValue(query)

  return query
}

function cmsGet(path = basePath, role = 'editor') {
  return request(app)
    .get(path)
    .set('x-cms-test-role', role)
}

beforeEach(() => {
  jest.spyOn(Article, 'find')
    .mockReturnValue(fakeQuery([makeArticle()]))

  jest.spyOn(Article, 'countDocuments')
    .mockResolvedValue(1)

  jest.spyOn(Article, 'findOne')
    .mockReturnValue(fakeQuery(makeArticle()))
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('CMS access protection (T2.10)', () => {
  test.each([
    'admin',
    'editor',
  ])('allows authenticated %s to list articles', async role => {
    const response = await cmsGet(basePath, role)

    expect(response.status).toBe(200)
    expect(response.body.articles).toHaveLength(1)
    expect(response.body.articles[0].status).toBe('draft')
  })

  test.each([
    basePath,
    `${basePath}/${articleId}`,
  ])('rejects unauthenticated access to %s', async path => {
    const response = await request(app).get(path)

    expect(response.status).toBe(401)
    expect(Article.find).not.toHaveBeenCalled()
    expect(Article.findOne).not.toHaveBeenCalled()
  })

  test.each([
    basePath,
    `${basePath}/${articleId}`,
  ])('rejects Reader access to %s', async path => {
    const response = await cmsGet(path, 'reader')

    expect(response.status).toBe(403)
    expect(Article.find).not.toHaveBeenCalled()
    expect(Article.findOne).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/articles (T2.10)', () => {
  test('filters, searches and paginates articles', async () => {
    const query = fakeQuery([makeArticle()])

    Article.find.mockReturnValue(query)
    Article.countDocuments.mockResolvedValue(25)

    const response = await cmsGet().query({
      status: 'draft',
      category: categoryId,
      search: 'tech.*',
      page: '2',
      limit: '5',
    })

    const expectedFilter = {
      status: { $eq: 'draft' },
      category: { $eq: categoryId },
      $or: [
        {
          title: {
            $regex: 'tech\\.\\*',
            $options: 'i',
          },
        },
        {
          summary: {
            $regex: 'tech\\.\\*',
            $options: 'i',
          },
        },
      ],
    }

    expect(response.status).toBe(200)

    expect(Article.find)
      .toHaveBeenCalledWith(expectedFilter)

    expect(Article.countDocuments)
      .toHaveBeenCalledWith(expectedFilter)

    expect(query.sort).toHaveBeenCalledWith({
      updatedAt: -1,
      _id: -1,
    })

    expect(query.skip).toHaveBeenCalledWith(5)
    expect(query.limit).toHaveBeenCalledWith(5)

    expect(response.body.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 25,
      totalPages: 5,
    })
  })

  test('returns an empty list when no articles match', async () => {
    Article.find.mockReturnValue(fakeQuery([]))
    Article.countDocuments.mockResolvedValue(0)

    const response = await cmsGet()

    expect(response.status).toBe(200)

    expect(response.body).toEqual({
      articles: [],
      pagination: {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 0,
      },
    })
  })

  test('rejects invalid listing queries', async () => {
    const response = await cmsGet().query({
      status: 'invalid',
    })

    expect(response.status).toBe(400)
    expect(Article.find).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/articles/:id (T2.10)', () => {
  test.each([
    'draft',
    'scheduled',
    'unpublished',
  ])('returns a private %s article', async status => {
    Article.findOne.mockReturnValue(fakeQuery(
      makeArticle({ status }),
    ))

    const response = await cmsGet(
      `${basePath}/${articleId}`,
    )

    expect(response.status).toBe(200)
    expect(response.body.status).toBe(status)
    expect(response.body.id).toBe(articleId)

    expect(Article.findOne).toHaveBeenCalledWith({
      _id: { $eq: articleId },
    })

    expect(response.headers['cache-control'])
      .toBe('no-store')
  })

  test('returns article details without exposing private author fields', async () => {
    const query = fakeQuery(makeArticle())

    Article.findOne.mockReturnValue(query)

    const response = await cmsGet(
      `${basePath}/${articleId}`,
      'admin',
    )

    expect(response.status).toBe(200)
    expect(response.body.image).toBe(imageId)
    expect(response.body.publishedAt).toBeNull()

    expect(response.body.author.name)
      .toBe('News Editor')

    expect(response.body.author)
      .not.toHaveProperty('email')

    expect(response.body.author)
      .not.toHaveProperty('passwordHash')

    expect(query.populate)
      .toHaveBeenCalledWith('author', 'name')

    expect(query.populate)
      .toHaveBeenCalledWith('category', 'name slug')
  })

  test('returns 404 for a missing article', async () => {
    Article.findOne.mockReturnValue(fakeQuery(null))

    const response = await cmsGet(
      `${basePath}/${articleId}`,
    )

    expect(response.status).toBe(404)
    expect(response.body.error).toBe('Not found')
  })

  test('rejects an invalid article ID', async () => {
    const response = await cmsGet(
      `${basePath}/invalid-id`,
    )

    expect(response.status).toBe(400)
    expect(Article.findOne).not.toHaveBeenCalled()
  })
})

describe('GET /api/admin/articles/:id/preview (T2.10)', () => {
  const previewPath =
    `${basePath}/${articleId}/preview`

  test.each([
    'admin',
    'editor',
  ])('allows %s to preview a draft', async role => {
    const response = await cmsGet(
      previewPath,
      role,
    )

    expect(response.status).toBe(200)
    expect(response.body.id).toBe(articleId)
    expect(response.body.status).toBe('draft')
    expect(response.body.publishedAt).toBeNull()

    expect(response.body.content)
      .toBe('<p>Article content</p>')

    expect(response.headers['cache-control'])
      .toBe('no-store')

    expect(Article.findOne)
      .toHaveBeenCalledWith({
        _id: { $eq: articleId }
      })
  })

  test('rejects unauthenticated preview requests', async () => {
    const response = await request(app)
      .get(previewPath)

    expect(response.status).toBe(401)

    expect(Article.findOne)
      .not.toHaveBeenCalled()
  })

  test('rejects Reader preview access', async () => {
    const response = await cmsGet(
      previewPath,
      'reader',
    )

    expect(response.status).toBe(403)

    expect(Article.findOne)
      .not.toHaveBeenCalled()
  })

  test('returns 404 for a missing article', async () => {
    Article.findOne.mockReturnValue(
      fakeQuery(null),
    )

    const response = await cmsGet(previewPath)

    expect(response.status).toBe(404)
  })

  test('rejects an invalid preview article ID', async () => {
    const response = await cmsGet(
      `${basePath}/invalid-id/preview`,
    )

    expect(response.status).toBe(400)

    expect(Article.findOne)
      .not.toHaveBeenCalled()
  })
})
