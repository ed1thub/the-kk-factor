const {
  validateArticleBody,
  validateArticleVersion,
  validateCreateArticle,
  validateUpdateArticle,
} = require('../src/middleware/validateArticle')

const categoryId = '507f1f77bcf86cd799439012'
const imageId = '507f1f77bcf86cd799439021'

function validArticle(overrides = {}) {
  return {
    title: 'Technology News',
    summary: 'Latest developments in technology.',
    content: '<p>Article content</p>',
    category: categoryId,
    ...overrides,
  }
}

describe('Article body validation (T2.10)', () => {
  test('accepts a valid article', () => {
    const body = validArticle()

    expect(validateArticleBody(body))
      .toEqual(body)
  })

  test('accepts optional image and breaking flag', () => {
    const body = validArticle({
      image: imageId,
      isBreaking: true,
    })

    expect(validateArticleBody(body))
      .toEqual(body)
  })

  test('accepts a null image reference', () => {
    const body = validArticle({
      image: null,
    })

    expect(validateArticleBody(body))
      .toEqual(body)
  })

  test('trims article text fields', () => {
    const result = validateArticleBody(
      validArticle({
        title: '  Technology News  ',
        summary: '  Latest developments  ',
        content: '  <p>Content</p>  ',
      }),
    )

    expect(result.title).toBe('Technology News')
    expect(result.summary).toBe('Latest developments')
    expect(result.content).toBe('<p>Content</p>')
  })

  test.each([
    null,
    undefined,
    [],
    'article',
    123,
    true,
  ])('rejects invalid body: %p', body => {
    expect(() => validateArticleBody(body))
      .toThrow('Invalid article body')
  })

  test('rejects an empty body', () => {
    expect(() => validateArticleBody({}))
      .toThrow('Article body cannot be empty')
  })

  test.each([
    'title',
    'summary',
    'content',
    'category',
  ])('requires %s on creation', field => {
    const body = validArticle()
    delete body[field]

    expect(() => validateArticleBody(body))
      .toThrow(`${field} is required`)
  })

  test.each([
    ['title', ''],
    ['title', '   '],
    ['title', 123],
    ['title', 'a'.repeat(201)],
    ['summary', ''],
    ['summary', 'a'.repeat(501)],
    ['content', ''],
    ['content', 'a'.repeat(50001)],
  ])('rejects invalid %s', (field, value) => {
    expect(() => validateArticleBody(
      validArticle({
        [field]: value,
      }),
    )).toThrow(`Invalid ${field}`)
  })

  test.each([
    '',
    'invalid-id',
    null,
    123,
    { $ne: null },
  ])('rejects invalid category: %p', category => {
    expect(() => validateArticleBody(
      validArticle({ category }),
    )).toThrow('Invalid category ID')
  })

  test.each([
    '',
    'invalid-image',
    123,
    { $ne: null },
  ])('rejects invalid image: %p', image => {
    expect(() => validateArticleBody(
      validArticle({ image }),
    )).toThrow('Invalid image ID')
  })

  test.each([
    'true',
    'false',
    1,
    null,
  ])('rejects invalid breaking flag: %p', isBreaking => {
    expect(() => validateArticleBody(
      validArticle({ isBreaking }),
    )).toThrow('Invalid isBreaking value')
  })

  test.each([
    '_id',
    'author',
    'status',
    'publishedAt',
    'scheduledFor',
    'createdAt',
    'updatedAt',
    'role',
    '$set',
  ])('rejects protected or unknown field %s', field => {
    expect(() => validateArticleBody(
      validArticle({
        [field]: 'unauthorised-value',
      }),
    )).toThrow(`Unknown article field: ${field}`)
  })

  test('accepts maximum permitted text lengths', () => {
    const body = validArticle({
      title: 'a'.repeat(200),
      summary: 'a'.repeat(500),
      content: 'a'.repeat(50000),
    })

    expect(validateArticleBody(body))
      .toEqual(body)
  })
})

describe('Partial article updates (T2.10)', () => {
  test('accepts a title-only update', () => {
    expect(validateArticleBody({
      title: 'Updated title',
    }, true)).toEqual({
      title: 'Updated title',
    })
  })

  test('allows an image reference to be removed', () => {
    expect(validateArticleBody({
      image: null,
    }, true)).toEqual({
      image: null,
    })
  })

  test('allows the breaking flag to be disabled', () => {
    expect(validateArticleBody({
      isBreaking: false,
    }, true)).toEqual({
      isBreaking: false,
    })
  })

  test('rejects an empty update', () => {
    expect(() => validateArticleBody({}, true))
      .toThrow('Article body cannot be empty')
  })

  test('rejects direct status changes', () => {
    expect(() => validateArticleBody({
      status: 'published',
    }, true)).toThrow(
      'Unknown article field: status',
    )
  })

  test('rejects invalid values in partial updates', () => {
    expect(() => validateArticleBody({
      title: '',
    }, true)).toThrow('Invalid title')
  })
})

describe('Article validation middleware (T2.10)', () => {
  test('stores validated creation data in res.locals', () => {
    const req = {
      body: validArticle(),
    }

    const res = { locals: {} }
    const next = jest.fn()

    validateCreateArticle(req, res, next)

    expect(res.locals.articleBody)
      .toEqual(req.body)

    expect(next).toHaveBeenCalledWith()
  })

  test('passes creation validation errors to next', () => {
    const req = { body: {} }
    const res = { locals: {} }
    const next = jest.fn()

    validateCreateArticle(req, res, next)

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 400,
      }),
    )
  })

  test('stores validated partial updates', () => {
    const req = {
      body: {
        title: '  Updated title  ',
      },
    }

    const res = { locals: {} }
    const next = jest.fn()

    validateUpdateArticle(req, res, next)

    expect(res.locals.articleBody).toEqual({
      title: 'Updated title',
    })

    expect(next).toHaveBeenCalledWith()
  })

  test('passes update validation errors to next', () => {
    const req = {
      body: {
        status: 'published',
      },
    }

    const res = { locals: {} }
    const next = jest.fn()

    validateUpdateArticle(req, res, next)

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 400,
      }),
    )
  })

  test('accepts updatedAt with an update only, never by itself (T1.20)', () => {
    const updatedAt = '2026-12-23T01:02:03.456Z'

    expect(validateArticleBody({ title: 'New', updatedAt }, true))
      .toEqual({ title: 'New', updatedAt: new Date(updatedAt) })
    expect(() => validateArticleBody({ updatedAt }, true)).toThrow('Article body cannot be empty')
    expect(() => validateArticleBody({ title: 'New', updatedAt: 'yesterday' }, true)).toThrow('Invalid updatedAt')
    expect(() => validateArticleBody({ title: 'New', updatedAt: null }, true)).toThrow('Invalid updatedAt')
    expect(() => validateArticleBody({ title: 'New', updatedAt })).toThrow('Unknown article field: updatedAt')
  })

  test('publish and unpublish take updatedAt or no body at all (T3.24)', () => {
    const run = body => {
      const res = { locals: {} }
      const next = jest.fn()
      validateArticleVersion({ body }, res, next)
      return [res.locals.articleVersion, next.mock.calls[0][0]?.status]
    }

    expect(run(undefined)).toEqual([undefined, undefined])
    expect(run({})).toEqual([undefined, undefined])
    expect(run({ updatedAt: '2026-12-23T01:02:03.456Z' }))
      .toEqual([new Date('2026-12-23T01:02:03.456Z'), undefined])

    for (const body of [{ updatedAt: null }, { updatedAt: 'yesterday' }, { title: 'New' }, []]) {
      expect(run(body)).toEqual([undefined, 400])
    }
  })
})
