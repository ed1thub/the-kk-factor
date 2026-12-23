const request = require('supertest')
const app = require('../src/app')
const env = require('../src/config/env')
const ExternalArticle = require('../src/models/ExternalArticle')
const guardian = require('../src/services/guardianClient')
const { refreshExternalNews } = require('../src/services/externalNewsRefresh')
const { resetOnDemandBudget } = require('../src/controllers/externalNewsController')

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
      body: '<p>First paragraph.</p><figure><img src="https://i.guim.co.uk/img/a.jpg" alt="A photo" width="1000" height="600"><figcaption>Caption</figcaption></figure>',
    },
    ...overrides,
  }
}

function okResponse(results) {
  return { ok: true, status: 200, json: async () => ({ response: { status: 'ok', results } }) }
}

beforeEach(() => {
  env.guardianApiKey = TEST_KEY
  env.externalNewsOnDemandDailyLimit = 150
  resetOnDemandBudget()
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
      body: '<p>First paragraph.</p><figure><img src="https://i.guim.co.uk/img/a.jpg" alt="A photo" width="1000" height="600"><figcaption>Caption</figcaption></figure>',
      url: 'https://www.theguardian.com/technology/2026/dec/09/example-headline',
      publishedAt: new Date('2026-12-09T08:30:00Z'),
    })
  })

  test('sanitises the body: no scripts, frames, handlers, styles, http images or unsafe links', () => {
    const dirty = [
      '<p onclick="steal()" style="color:red">Safe <strong>text</strong></p>',
      '<script>alert(1)</script>',
      '<iframe src="https://evil.example"></iframe>',
      '<img src="http://insecure.example/x.jpg" onerror="alert(1)">',
      '<img src="//cdn.example/x.jpg">',
      '<a href="javascript:alert(1)">bad</a>',
      '<a href="https://www.theguardian.com/x" target="_blank">good</a>',
      '<div class="element-rich-link"><span>kept words</span></div>',
    ].join('')

    const clean = guardian.sanitizeBody(dirty)

    expect(clean).toBe('<p>Safe <strong>text</strong></p><a>bad</a><a href="https://www.theguardian.com/x">good</a>kept words')
    expect(clean).not.toMatch(/script|iframe|onclick|onerror|style|javascript|http:|\/\/cdn/)
  })

  test('treats an empty body as no body', () => {
    expect(guardian.sanitizeBody('   ')).toBeNull()
    expect(guardian.sanitizeBody('<script>x</script>')).toBeNull()
    expect(guardian.sanitizeBody(undefined)).toBeNull()
  })

  test('leaves no tag in the trail text, even with nested angle brackets', () => {
    const item = guardian.mapResult(
      guardianResult({ fields: { trailText: 'Safe <<b>script>alert(1)<</b>/script> text' } }),
      'technology',
    )
    expect(item.summary).not.toMatch(/<[^>]*>/)
    expect(item.summary).toBe('Safe script>alert(1)/script> text')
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
    ['an ID that is not a content path', { id: '../../etc/passwd' }],
  ])('rejects a result with %s', (_label, overrides) => {
    expect(guardian.mapResult(guardianResult(overrides), 'technology')).toBeNull()
  })

  test('adds the world and australia home-page feeds without making them portal categories', () => {
    expect(guardian.FEEDS).toEqual([...guardian.CATEGORIES, 'world', 'australia'])
    expect(guardian.CATEGORY_QUERIES.world).toEqual({ section: 'world' })
    expect(guardian.CATEGORY_QUERIES.australia).toEqual({ section: 'australia-news' })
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
    expect(url.searchParams.get('show-fields')).toBe('trailText,byline,thumbnail,body')
    expect(url.searchParams.get('api-key')).toBe(TEST_KEY)
    expect(items).toHaveLength(1)
    expect(items[0].category).toBe('health')
  })

  test('leaves out items with no readable body, such as live blogs', async () => {
    const liveBlog = guardianResult({ id: 'sport/live/2026/dec/09/match-live', fields: { trailText: 'Live' } })
    const fetchImpl = jest.fn(async () => okResponse([liveBlog, guardianResult()]))

    const items = await guardian.fetchCategory('sports', fetchImpl)

    expect(items.map((item) => item.externalId)).toEqual(['technology/2026/dec/09/example-headline'])
  })

  test('refuses to call the provider without a key', async () => {
    env.guardianApiKey = ''
    const fetchImpl = jest.fn()

    await expect(guardian.fetchCategory('sports', fetchImpl)).rejects.toThrow('GUARDIAN_API_KEY is not set')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  test('reports an HTTP error without the key or the request URL', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }))

    const error = await guardian.fetchCategory('sports', fetchImpl).catch((err) => err)

    expect(error).toBeInstanceOf(guardian.GuardianError)
    expect(error.message).toBe('Request for sports returned HTTP 500')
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

describe('Guardian client: one article by ID', () => {
  function itemResponse(content) {
    return { ok: true, status: 200, json: async () => ({ response: { status: 'ok', content } }) }
  }

  test('fetches the article by its content ID and maps its section to a portal category', async () => {
    const fetchImpl = jest.fn(async () => itemResponse(guardianResult({ sectionId: 'film' })))

    const item = await guardian.fetchArticle('technology/2026/dec/09/example-headline', fetchImpl)

    const url = new URL(fetchImpl.mock.calls[0][0])
    expect(url.origin + url.pathname).toBe('https://content.guardianapis.com/technology/2026/dec/09/example-headline')
    expect(url.searchParams.get('show-fields')).toBe('trailText,byline,thumbnail,body')
    expect(item.category).toBe('entertainment')
    expect(item.body).toContain('<p>First paragraph.</p>')
  })

  test('stores an article from the Guardian Australia section as "australia"', async () => {
    const fetchImpl = jest.fn(async () => itemResponse(guardianResult({ sectionId: 'australia-news' })))

    const item = await guardian.fetchArticle('australia-news/2026/dec/09/example-headline', fetchImpl)

    expect(item.category).toBe('australia')
  })

  test('stores an article from another section as "other"', async () => {
    const fetchImpl = jest.fn(async () => itemResponse(guardianResult({ sectionId: 'environment' })))

    const item = await guardian.fetchArticle('technology/2026/dec/09/example-headline', fetchImpl)

    expect(item.category).toBe('other')
  })

  test('reports a missing article or one with no body as not found', async () => {
    const missing = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }))
    const noBody = jest.fn(async () => itemResponse(guardianResult({ fields: { trailText: 'Live' } })))

    await expect(guardian.fetchArticle('sport/2026/dec/09/x', missing)).rejects.toBeInstanceOf(guardian.GuardianNotFoundError)
    await expect(guardian.fetchArticle('sport/2026/dec/09/x', noBody)).rejects.toBeInstanceOf(guardian.GuardianNotFoundError)
  })

  test('reports a tier refusal (HTTP 403) separately from other errors', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: false, status: 403, json: async () => ({}) }))

    const error = await guardian.fetchArticle('technology/2026/nov/24/older-article', fetchImpl).catch((err) => err)

    expect(error).toBeInstanceOf(guardian.GuardianTierError)
    expect(error.message).toBe("article is not available on this key's tier (HTTP 403)")
    expect(error.message).not.toContain(TEST_KEY)
  })

  test('never requests an invalid ID', async () => {
    const fetchImpl = jest.fn()

    await expect(guardian.fetchArticle('https://evil.example/x', fetchImpl)).rejects.toBeInstanceOf(guardian.GuardianNotFoundError)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('Scheduled refresh', () => {
  test('saves every category, replacing items and expiring them within 24 hours', async () => {
    const bulkWrite = jest.spyOn(ExternalArticle, 'bulkWrite').mockResolvedValue({})
    const fetchImpl = jest.fn(async () => okResponse([guardianResult()]))
    const before = Date.now()

    const summary = await refreshExternalNews({ fetchImpl, pauseMs: 0 })

    expect(summary).toEqual({ saved: 8, failed: [] })
    expect(fetchImpl).toHaveBeenCalledTimes(8)
    expect(bulkWrite).toHaveBeenCalledTimes(8)
    const sections = fetchImpl.mock.calls.map(([url]) => new URL(url).searchParams.get('section'))
    expect(sections).toContain('australia-news')
    expect(sections).toContain('world')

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

    expect(summary.saved).toBe(7)
    expect(summary.failed).toEqual([{ category: 'business', reason: 'Request for business returned HTTP 429' }])
    expect(JSON.stringify(summary)).not.toContain(TEST_KEY)
  })

  test('reports a database failure as a storage error without details', async () => {
    jest.spyOn(ExternalArticle, 'bulkWrite').mockRejectedValue(new Error('connection string mongodb+srv://secret'))
    const fetchImpl = jest.fn(async () => okResponse([guardianResult()]))

    const summary = await refreshExternalNews({ fetchImpl, pauseMs: 0 })

    expect(summary.saved).toBe(0)
    expect(summary.failed).toHaveLength(8)
    expect(summary.failed[0]).toEqual({ category: 'sports', reason: 'storage error' })
  })
})

describe('GET /api/external-news', () => {
  // A stand-in for a Mongoose query that records the chained calls.
  function mockFind(result) {
    const calls = {}
    const query = {
      select: jest.fn((arg) => ((calls.select = arg), query)),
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
    expect(calls.filter.category).toEqual({ $eq: 'sports' })
    expect(calls.filter.expiresAt.$gt).toBeInstanceOf(Date)
    expect(calls.select).toBe('-body')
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
    expect(calls.filter.category).toEqual({
      $in: ['sports', 'business', 'health', 'technology', 'entertainment', 'travel'],
    })
    expect(calls.limit).toBe(10)
    expect(res.body.items).toEqual([])
    expect(res.body.updatedAt).toBeNull()
  })

  test.each(['world', 'australia'])('returns the %s home-page feed', async (feed) => {
    const { calls } = mockFind([])

    const res = await request(app).get(`/api/external-news?category=${feed}`)

    expect(res.status).toBe(200)
    expect(calls.filter.category).toEqual({ $eq: feed })
  })

  test.each([
    ['an unknown category (europe)', 'category=europe'],
    ['an unknown category (weather)', 'category=weather'],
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

describe('GET /api/external-news/article', () => {
  const ID = 'technology/2026/dec/09/example-headline'

  function mockFindOne(result) {
    const query = { sort: jest.fn(() => query), lean: jest.fn(() => Promise.resolve(result)) }
    return jest.spyOn(ExternalArticle, 'findOne').mockReturnValue(query)
  }

  const storedArticle = {
    source: 'guardian',
    externalId: ID,
    category: 'technology',
    title: 'Example headline',
    summary: 'Trail',
    byline: 'Jane Reporter',
    imageUrl: null,
    body: '<p>Stored body</p>',
    url: 'https://www.theguardian.com/' + ID,
    publishedAt: new Date('2026-12-09T08:30:00Z'),
    fetchedAt: new Date(),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  }

  test('serves a current stored copy without calling the provider', async () => {
    const findOne = mockFindOne(storedArticle)
    const fetchArticle = jest.spyOn(guardian, 'fetchArticle')

    const res = await request(app).get(`/api/external-news/article?id=${encodeURIComponent(ID)}`)

    expect(res.status).toBe(200)
    expect(findOne.mock.calls[0][0]).toMatchObject({ source: 'guardian', externalId: { $eq: ID }, body: { $ne: null } })
    expect(fetchArticle).not.toHaveBeenCalled()
    expect(res.body.source.attribution).toBe('Powered by The Guardian')
    expect(res.body.article).toMatchObject({ id: ID, title: 'Example headline', body: '<p>Stored body</p>' })
    expect(res.body.article).not.toHaveProperty('expiresAt')
  })

  test('fetches an article that is no longer stored and keeps it for less than 24 hours', async () => {
    mockFindOne(null)
    const item = guardian.mapResult(guardianResult(), 'technology')
    jest.spyOn(guardian, 'fetchArticle').mockResolvedValue(item)
    const updateOne = jest.spyOn(ExternalArticle, 'updateOne').mockResolvedValue({})

    const res = await request(app).get(`/api/external-news/article?id=${encodeURIComponent(ID)}`)

    expect(res.status).toBe(200)
    expect(res.body.article.body).toContain('First paragraph')
    const [filter, update, options] = updateOne.mock.calls[0]
    expect(filter).toEqual({ source: 'guardian', externalId: ID, category: 'technology' })
    expect(options).toEqual({ upsert: true })
    expect(update.$set.expiresAt - update.$set.fetchedAt).toBeLessThan(24 * 60 * 60 * 1000)
    expect(JSON.stringify(res.body)).not.toContain(TEST_KEY)
  })

  test('returns 404 when the provider has no such article', async () => {
    mockFindOne(null)
    jest.spyOn(guardian, 'fetchArticle').mockRejectedValue(new guardian.GuardianNotFoundError('missing'))

    const res = await request(app).get(`/api/external-news/article?id=${encodeURIComponent(ID)}`)

    expect(res.status).toBe(404)
  })

  test('returns 503 without details when the provider fails', async () => {
    mockFindOne(null)
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    jest.spyOn(guardian, 'fetchArticle').mockRejectedValue(new guardian.GuardianError('Request for article returned HTTP 500'))

    const res = await request(app).get(`/api/external-news/article?id=${encodeURIComponent(ID)}`)

    expect(res.status).toBe(503)
    expect(res.body).toEqual({ error: 'This article is not available right now' })
  })

  test('returns 403 for an article outside the key tier, and does not ask again the same day', async () => {
    mockFindOne(null)
    const fetchArticle = jest.spyOn(guardian, 'fetchArticle').mockRejectedValue(new guardian.GuardianTierError('tier'))

    const first = await request(app).get(`/api/external-news/article?id=${encodeURIComponent(ID)}`)
    const second = await request(app).get(`/api/external-news/article?id=${encodeURIComponent(ID)}`)

    expect(first.status).toBe(403)
    expect(first.body).toEqual({ error: 'This article can only be read on The Guardian' })
    expect(second.status).toBe(403)
    expect(fetchArticle).toHaveBeenCalledTimes(1)
  })

  test('stops fetching once the daily limit is used up', async () => {
    env.externalNewsOnDemandDailyLimit = 2
    mockFindOne(null)
    const item = guardian.mapResult(guardianResult(), 'technology')
    const fetchArticle = jest.spyOn(guardian, 'fetchArticle').mockResolvedValue(item)
    jest.spyOn(ExternalArticle, 'updateOne').mockResolvedValue({})

    const statuses = []
    for (let i = 0; i < 3; i += 1) {
      statuses.push((await request(app).get(`/api/external-news/article?id=${encodeURIComponent(ID)}`)).status)
    }

    expect(statuses).toEqual([200, 200, 503])
    expect(fetchArticle).toHaveBeenCalledTimes(2)
  })

  test('one address cannot use up the daily limit for everyone (T1.20)', async () => {
    env.externalNewsOnDemandDailyLimit = 150
    mockFindOne(null)
    const fetchArticle = jest.spyOn(guardian, 'fetchArticle').mockRejectedValue(new guardian.GuardianNotFoundError('Not found'))
    const { getExternalArticle } = require('../src/controllers/externalNewsController')
    const open = async (ip) => {
      const res = { locals: { externalArticleQuery: { id: ID } }, status: jest.fn(() => res), json: jest.fn() }
      await getExternalArticle({ ip, headers: {}, socket: {}, get: () => undefined }, res)
      return res.status.mock.calls[0]?.[0]
    }

    for (let i = 0; i < 30; i += 1) expect(await open('203.0.113.1')).toBe(404)
    expect(await open('203.0.113.1')).toBe(503)
    expect(await open('203.0.113.2')).toBe(404)
    expect(fetchArticle).toHaveBeenCalledTimes(31)
  })

  test('returns 503 without calling the provider when no key is set', async () => {
    env.guardianApiKey = ''
    mockFindOne(null)
    const fetchArticle = jest.spyOn(guardian, 'fetchArticle')

    const res = await request(app).get(`/api/external-news/article?id=${encodeURIComponent(ID)}`)

    expect(res.status).toBe(503)
    expect(fetchArticle).not.toHaveBeenCalled()
  })

  test.each([
    ['no id', ''],
    ['a path traversal', 'id=..%2F..%2Fetc%2Fpasswd'],
    ['a full URL', `id=${encodeURIComponent('https://evil.example/a/b')}`],
    ['upper case', 'id=Technology%2F2026'],
    ['a single segment', 'id=technology'],
    ['a repeated id', `id=${encodeURIComponent(ID)}&id=${encodeURIComponent(ID)}`],
  ])('rejects %s with 400', async (_label, query) => {
    const findOne = mockFindOne(null)

    const res = await request(app).get(`/api/external-news/article?${query}`)

    expect(res.status).toBe(400)
    expect(findOne).not.toHaveBeenCalled()
  })
})
