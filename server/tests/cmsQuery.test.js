const {
  validateCmsQuery,
  validateArticleListQuery,
} = require('../src/middleware/validateCmsQuery')

const categoryId = '507f1f77bcf86cd799439012'

describe('CMS article query validation (T2.10)', () => {
  test('uses default pagination', () => {
    expect(validateCmsQuery({})).toEqual({
      page: 1,
      limit: 10,
    })
  })

  test('accepts valid pagination', () => {
    expect(validateCmsQuery({
      page: '3',
      limit: '20',
    })).toEqual({
      page: 3,
      limit: 20,
    })
  })

  test('accepts maximum pagination limits', () => {
    expect(validateCmsQuery({
      page: '1000',
      limit: '100',
    })).toEqual({
      page: 1000,
      limit: 100,
    })
  })

  test.each([
    'draft',
    'scheduled',
    'published',
    'unpublished',
  ])('accepts article status %s', status => {
    expect(validateCmsQuery({ status })).toEqual({
      page: 1,
      limit: 10,
      status,
    })
  })

  test('accepts a valid category ID', () => {
    expect(validateCmsQuery({
      category: categoryId,
    })).toEqual({
      page: 1,
      limit: 10,
      category: categoryId,
    })
  })

  test('trims search text', () => {
    expect(validateCmsQuery({
      search: '  technology  ',
    })).toEqual({
      page: 1,
      limit: 10,
      search: 'technology',
    })
  })

  test('accepts combined filters', () => {
    expect(validateCmsQuery({
      status: 'draft',
      category: categoryId,
      search: 'technology',
      page: '2',
      limit: '5',
    })).toEqual({
      status: 'draft',
      category: categoryId,
      search: 'technology',
      page: 2,
      limit: 5,
    })
  })

  test.each([
    ['0'],
    ['-1'],
    ['1.5'],
    ['abc'],
    ['1001'],
    ['999999999999999999999'],
    [['1', '2']],
  ])('rejects invalid page %p', page => {
    expect(() => validateCmsQuery({ page }))
      .toThrow('Invalid page')
  })

  test.each([
    ['0'],
    ['-1'],
    ['1.5'],
    ['abc'],
    ['101'],
    [['5', '10']],
  ])('rejects invalid limit %p', limit => {
    expect(() => validateCmsQuery({ limit }))
      .toThrow('Invalid limit')
  })

  test.each([
    [''],
    ['archived'],
    ['Published'],
    [['draft', 'published']],
  ])('rejects invalid status %p', status => {
    expect(() => validateCmsQuery({ status }))
      .toThrow('Invalid article status')
  })

  test.each([
    [''],
    ['technology'],
    ['invalid-id'],
    [[categoryId, categoryId]],
  ])('rejects invalid category %p', category => {
    expect(() => validateCmsQuery({ category }))
      .toThrow('Invalid category ID')
  })

  test.each([
    [''],
    ['   '],
    ['a'.repeat(101)],
    ['bad\u0000search'],
    [['news', 'sports']],
  ])('rejects invalid search %p', search => {
    expect(() => validateCmsQuery({ search }))
      .toThrow('Invalid search')
  })

  test('accepts regex characters as search text', () => {
    expect(validateCmsQuery({
      search: '.*',
    }).search).toBe('.*')
  })

  test.each([
    'author',
    'sort',
    '$where',
    'status[$ne]',
    'unknown',
  ])('rejects unknown query field %s', field => {
    expect(() => validateCmsQuery({
      [field]: 'value',
    })).toThrow(`Unknown query field: ${field}`)
  })
})

describe('CMS query middleware (T2.10)', () => {
  test('stores validated query parameters', () => {
    const req = {
      query: {
        status: 'draft',
        page: '2',
      },
    }

    const res = { locals: {} }
    const next = jest.fn()

    validateArticleListQuery(req, res, next)

    expect(res.locals.cmsQuery).toEqual({
      page: 2,
      limit: 10,
      status: 'draft',
    })

    expect(next).toHaveBeenCalledWith()
  })

  test('passes invalid query errors to next', () => {
    const req = {
      query: {
        status: 'invalid',
      },
    }

    const res = { locals: {} }
    const next = jest.fn()

    validateArticleListQuery(req, res, next)

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 400,
      }),
    )
  })
})
