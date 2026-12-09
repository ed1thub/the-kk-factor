const request = require('supertest')
const app = require('../src/app')
const env = require('../src/config/env')
const ExternalArticle = require('../src/models/ExternalArticle')
const guardian = require('../src/services/guardianClient')
const { refreshExternalNews } = require('../src/services/externalNewsRefresh')

// Tests for external news (T2.22): the Guardian client, the scheduled refresh and
// GET /api/external-news. The provider and the database are replaced by Jest mocks,
// so no test calls the real API or needs a key.

const TEST_KEY = 'test-key-that-must-never-leak'

function guardianResult(overrides = {}) {
  return {
    id: 'technology/2026/dec/09/example-headline',
    sectionId: 'technology',
    webTitle: 'Example headline',
    webUrl: 'https://www.theguardian.com/technology/2026/dec/09/example-headline',
    webPublicationDate: '2026-12-09T08:30:00Z',
    fields: {
      trailText: 'A <strong>short</strong> trail &amp; summary',
      byline: 'Jane Reporter',
      thumbnail: 'https://media.guim.co.uk/example/500.jpg',
    },
    ...overrides,
  }
}

function okResponse(results) {
  return { ok: true, status: 200, json: async () => ({ response: { status: 'ok', results } }) }
}

beforeEach(() => {
  env.guardianApiKey = TEST_KEY
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('Guardian client: mapping', () => {
  test('keeps only the permitted fields and turns the trail text into plain text', () => {
    const item = guardian.mapResult(guardianResult(), 'technology')

    expect(item).toEqual({
      source: 'guardian',
      externalId: 'technology/2026/dec/09/example-headline',
      category: 'technology',
      title: 'Example headline',
      summary: 'A short trail & summary',
      byline: 'Jane Reporter',
      imageUrl: 'https://media.guim.co.uk/example/500.jpg',
      url: 'https://www.theguardian.com/technology/2026/dec/09/example-headline',
      publishedAt: new Date('2026-12-09T08:30:00Z'),
    })
    expect(item).not.toHaveProperty('body')
  })

  test('drops an http thumbnail but keeps the item', () => {
    const item = guardian.mapResult(
      guardianResult({ fields: { thumbnail: 'http://media.guim.co.uk/x.jpg' } }),
      'technology',
    )
    expect(item.imageUrl).toBeNull()
    expect(item.summary).toBeNull()
    expect(item.byline).toBeNull()
  })

  test.each([
    ['an http article link', { webUrl: 'http://www.theguardian.com/x' }],
    ['a javascript link', { webUrl: 'javascript:alert(1)' }],
    ['no headline', { webTitle: '' }],
    ['no id', { id: undefined }],
    ['an invalid date', { webPublicationDate: 'not a date' }],
  ])('rejects a result with %s', (_label, overrides) => {
    expect(guardian.mapResult(guardianResult(overrides), 'technology')).toBeNull()
  })

  test('maps every portal category to a Guardian section or tag', () => {
    expect(guardian.CATEGORIES).toEqual(['sports', 'business', 'health', 'technology', 'entertainment', 'travel'])
    for (const category of guardian.CATEGORIES) {
      const query = guardian.CATEGORY_QUERIES[category]
      expect(Boolean(query.section) !== Boolean(query.tag)).toBe(true)
    }
  })
})

describe('Guardian client: requests', () => {
  test('asks for the newest items in the mapped section with only the needed fields', async () => {
    const fetchImpl = jest.fn(async () => okResponse([guardianResult()]))

    const items = await guardian.fetchCategory('health', fetchImpl)

    const url = new URL(fetchImpl.mock.calls[0][0])
    expect(url.origin + url.pathname).toBe('https://content.guardianapis.com/search')
    expect(url.searchParams.get('tag')).toBe('society/health')
    expect(url.searchParams.get('order-by')).toBe('newest')
    expect(url.searchParams.get('show-fields')).toBe('trailText,byline,thumbnail')
    expect(url.searchParams.get('api-key')).toBe(TEST_KEY)
    expect(items).toHaveLength(1)
    expect(items[0].category).toBe('health')
  })

  test('refuses to call the provider without a key', async () => {
    env.guardianApiKey = ''
    const fetchImpl = jest.fn()

    await expect(guardian.fetchCategory('sports', fetchImpl)).rejects.toThrow('GUARDIAN_API_KEY is not set')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  test('reports an HTTP error without the key or the request URL', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: false, status: 403, json: async () => ({}) }))

    const error = await guardian.fetchCategory('sports', fetchImpl).catch((err) => err)

    expect(error).toBeInstanceOf(guardian.GuardianError)
    expect(error.message).toBe('Request for sports returned HTTP 403')
    expect(error.message).not.toContain(TEST_KEY)
  })

  test('reports a network error without the key or the request URL', async () => {
    const fetchImpl = jest.fn(async (url) => {
      const err = new TypeError(`fetch failed for ${url}`)
      throw err
    })

    const error = await guardian.fetchCategory('sports', fetchImpl).catch((err) => err)

    expect(error.message).toBe('Request for sports failed (TypeError)')
    expect(error.message).not.toContain(TEST_KEY)
    expect(error.message).not.toContain('guardianapis')
  })

  test('rejects a response with no results list', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ response: { status: 'error' } }) }))

    await expect(guardian.fetchCategory('sports', fetchImpl)).rejects.toThrow('had no results list')
  })
})

describe('Scheduled refresh', () => {
  test('saves every category, replacing items and expiring them within 24 hours', async () => {
    const bulkWrite = jest.spyOn(ExternalArticle, 'bulkWrite').mockResolvedValue({})
    const fetchImpl = jest.fn(async () => okResponse([guardianResult()]))
    const before = Date.now()

    const summary = await refreshExternalNews({ fetchImpl, pauseMs: 0 })

    expect(summary).toEqual({ saved: 6, failed: [] })
    expect(fetchImpl).toHaveBeenCalledTimes(6)
    expect(bulkWrite).toHaveBeenCalledTimes(6)

    const [operations] = bulkWrite.mock.calls[0]
    const { filter, update, upsert } = operations[0].updateOne
    expect(upsert).toBe(true)
    expect(filter).toEqual({ source: 'guardian', externalId: guardianResult().id, category: 'sports' })
    const lifetime = update.$set.expiresAt.getTime() - update.$set.fetchedAt.getTime()
    expect(lifetime).toBeLessThan(24 * 60 * 60 * 1000)
    expect(update.$set.fetchedAt.getTime()).toBeGreaterThanOrEqual(before)
  })

  test('carries on when one category fails, and the summary holds no key', async () => {
    jest.spyOn(ExternalArticle, 'bulkWrite').mockResolvedValue({})
    const fetchImpl = jest.fn(async (url) =>
      url.includes('section=business') ? { ok: false, status: 429, json: async () => ({}) } : okResponse([guardianResult()]),
    )

    const summary = await refreshExternalNews({ fetchImpl, pauseMs: 0 })

    expect(summary.saved).toBe(5)
    expect(summary.failed).toEqual([{ category: 'business', reason: 'Request for business returned HTTP 429' }])
    expect(JSON.stringify(summary)).not.toContain(TEST_KEY)
  })

  test('reports a database failure as a storage error without details', async () => {
    jest.spyOn(ExternalArticle, 'bulkWrite').mockRejectedValue(new Error('connection string mongodb+srv://secret'))
    const fetchImpl = jest.fn(async () => okResponse([guardianResult()]))

    const summary = await refreshExternalNews({ fetchImpl, pauseMs: 0 })

    expect(summary.saved).toBe(0)
    expect(summary.failed).toHaveLength(6)
    expect(summary.failed[0]).toEqual({ category: 'sports', reason: 'storage error' })
  })
})

describe('GET /api/external-news', () => {
  // A stand-in for a Mongoose query that records the chained calls.
  function mockFind(result) {
    const calls = {}
    const query = {
      sort: jest.fn((arg) => ((calls.sort = arg), query)),
      limit: jest.fn((arg) => ((calls.limit = arg), query)),
      lean: jest.fn(() => Promise.resolve(result)),
    }
    const find = jest.spyOn(ExternalArticle, 'find').mockImplementation((filter) => {
      calls.filter = filter
      return query
    })
    return { find, calls }
  }

  const stored = {
    _id: 'abc',
    source: 'guardian',
    externalId: 'sport/2026/dec/09/match-report',
    category: 'sports',
    title: 'Match report',
    summary: 'Late winner',
    byline: 'Sam Writer',
    imageUrl: null,
    url: 'https://www.theguardian.com/sport/2026/dec/09/match-report',
    publishedAt: new Date('2026-12-09T07:00:00Z'),
    fetchedAt: new Date('2026-12-09T09:00:00Z'),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  }

  test('returns current items for a category with the source and attribution', async () => {
    const { calls } = mockFind([stored])

    const res = await request(app).get('/api/external-news?category=sports&limit=5')

    expect(res.status).toBe(200)
    expect(calls.filter.category).toBe('sports')
    expect(calls.filter.expiresAt.$gt).toBeInstanceOf(Date)
    expect(calls.sort).toEqual({ publishedAt: -1, _id: -1 })
    expect(calls.limit).toBe(5)
    expect(res.body).toEqual({
      source: { name: 'The Guardian', url: 'https://www.theguardian.com', attribution: 'Powered by The Guardian' },
      items: [
        {
          id: 'sport/2026/dec/09/match-report',
          category: 'sports',
          title: 'Match report',
          summary: 'Late winner',
          byline: 'Sam Writer',
          imageUrl: null,
          url: 'https://www.theguardian.com/sport/2026/dec/09/match-report',
          publishedAt: '2026-12-09T07:00:00.000Z',
        },
      ],
      updatedAt: '2026-12-09T09:00:00.000Z',
    })
    expect(JSON.stringify(res.body)).not.toContain(TEST_KEY)
  })

  test('returns the newest items across all categories when no category is given', async () => {
    const { calls } = mockFind([])

    const res = await request(app).get('/api/external-news')

    expect(res.status).toBe(200)
    expect(calls.filter).not.toHaveProperty('category')
    expect(calls.limit).toBe(10)
    expect(res.body.items).toEqual([])
    expect(res.body.updatedAt).toBeNull()
  })

  test.each([
    ['an unknown category', 'category=weather'],
    ['a repeated category', 'category=sports&category=travel'],
    ['a limit of 0', 'limit=0'],
    ['a limit above 50', 'limit=51'],
    ['a non-numeric limit', 'limit=ten'],
  ])('rejects %s with 400', async (_label, query) => {
    const { find } = mockFind([])

    const res = await request(app).get(`/api/external-news?${query}`)

    expect(res.status).toBe(400)
    expect(find).not.toHaveBeenCalled()
  })
})
