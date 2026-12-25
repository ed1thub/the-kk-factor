const Category = require('../src/models/Category')

const {
  ensureCategoryExists,
  buildDraftArticle,
} = require('../src/services/articleService')
const httpError = require('../src/utils/httpError')

const categoryId = '507f1f77bcf86cd799439012'
const authorId = '507f1f77bcf86cd799439013'
const imageId = '507f1f77bcf86cd799439014'

function validBody(overrides = {}) {
  return {
    title: 'Technology News',
    summary: 'Latest technology developments',
    content: '<p>Article content</p>',
    category: categoryId,
    ...overrides,
  }
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('Article service errors (T2.10)', () => {
  test('creates an error with HTTP status', () => {
    const error = httpError(
      400,
      'Invalid article category',
    )

    expect(error).toBeInstanceOf(Error)
    expect(error.status).toBe(400)

    expect(error.message)
      .toBe('Invalid article category')
  })
})

describe('Article category validation (T2.10)', () => {
  test('accepts an existing category', async () => {
    jest.spyOn(Category, 'exists')
      .mockResolvedValue({
        _id: categoryId,
      })

    await expect(
      ensureCategoryExists(categoryId),
    ).resolves.toBeUndefined()

    expect(Category.exists)
      .toHaveBeenCalledWith({
        _id: { $eq: categoryId },
      })
  })

  test('rejects a missing category', async () => {
    jest.spyOn(Category, 'exists')
      .mockResolvedValue(null)

    await expect(
      ensureCategoryExists(categoryId),
    ).rejects.toMatchObject({
      status: 400,
      message: 'Invalid article category',
    })
  })

  test('propagates database failures', async () => {
    const error = new Error(
      'Database unavailable',
    )

    jest.spyOn(Category, 'exists')
      .mockRejectedValue(error)

    await expect(
      ensureCategoryExists(categoryId),
    ).rejects.toBe(error)
  })
})

describe('Draft article preparation (T2.10)', () => {

  test('builds a new draft article with creation history', () => {
    const now = new Date('2026-12-13T00:00:00.000Z')

    const article = buildDraftArticle(
      validBody(),
      authorId,
      now,
    )

    expect(article).toEqual({
      title: 'Technology News',
      summary: 'Latest technology developments',
      content: '<p>Article content</p>',
      category: categoryId,
      image: null,
      author: authorId,
      status: 'draft',
      publishedAt: null,
      scheduledFor: null,
      isBreaking: false,
      lastEditedBy: authorId,
      editHistory: [
        {
          user: authorId,
          action: 'created',
          at: now,
          fields: [
            'title',
            'summary',
            'content',
            'category',
            'image',
            'isBreaking',
            'status',
          ],
        },
      ],
    })
  })

  test('ignores client-supplied editorial history', () => {
    const article = buildDraftArticle(
      validBody({
        lastEditedBy: 'unauthorised-user',
        editHistory: [
          {
            user: 'unauthorised-user',
            action: 'published',
          },
        ],
      }),
      authorId,
    )

    expect(article.lastEditedBy).toBe(authorId)
    expect(article.editHistory).toHaveLength(1)
    expect(article.editHistory[0].user).toBe(authorId)
    expect(article.editHistory[0].action).toBe('created')
  })

  test('preserves an optional image reference', () => {
    const article = buildDraftArticle(
      validBody({
        image: imageId,
      }),
      authorId,
    )

    expect(article.image).toBe(imageId)
  })

  test('accepts a null image reference', () => {
    const article = buildDraftArticle(
      validBody({
        image: null,
      }),
      authorId,
    )

    expect(article.image).toBeNull()
  })

  test('preserves the breaking news flag', () => {
    const article = buildDraftArticle(
      validBody({
        isBreaking: true,
      }),
      authorId,
    )

    expect(article.isBreaking).toBe(true)
  })

  test('uses the authenticated author instead of request author', () => {
    const article = buildDraftArticle(
      validBody({
        author: 'unauthorised-author',
      }),
      authorId,
    )

    expect(article.author).toBe(authorId)
  })

  test('prevents publication during draft creation', () => {
    const article = buildDraftArticle(
      validBody({
        status: 'published',
        publishedAt: new Date(),
        scheduledFor: new Date(),
      }),
      authorId,
    )

    expect(article.status).toBe('draft')
    expect(article.publishedAt).toBeNull()
    expect(article.scheduledFor).toBeNull()
  })

  test('does not copy unknown or protected fields', () => {
    const article = buildDraftArticle(
      validBody({
        _id: 'custom-id',
        role: 'admin',
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      authorId,
    )

    expect(article).not.toHaveProperty('_id')
    expect(article).not.toHaveProperty('role')
    expect(article).not.toHaveProperty('createdAt')
    expect(article).not.toHaveProperty('updatedAt')
  })

  test('does not modify the original request body', () => {
    const body = Object.freeze(validBody())

    const article = buildDraftArticle(
      body,
      authorId,
    )

    expect(article).not.toBe(body)
    expect(body).not.toHaveProperty('status')
    expect(body).not.toHaveProperty('author')
  })
})
