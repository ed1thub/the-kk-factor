const request = require('supertest')
const mongoose = require('mongoose')
const app = require('../src/app')
const Article = require('../src/models/Article')
const Category = require('../src/models/Category')
const ExternalArticle = require('../src/models/ExternalArticle')

// Keyword search with filters (T2.14, US-09) on GET /api/articles and GET /api/external-news.
// MongoDB is mocked here; real matching and the 1,000 article timing are in
// integration/newsSearch.integration.cjs.

const DAY_MS = 24 * 60 * 60 * 1000
const categoryId = new mongoose.Types.ObjectId()

// Stand-in for a Mongoose query: every chained call returns itself, awaiting gives `result`.
function fakeQuery(result) {
  const query = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) }
  for (const method of ['sort', 'skip', 'limit', 'select', 'lean', 'populate']) {
    query[method] = jest.fn(() => query)
  }
  return query
}

let articleQuery
beforeEach(() => {
  articleQuery = fakeQuery([])
  jest.spyOn(Article, 'find').mockReturnValue(articleQuery)
  jest.spyOn(Article, 'countDocuments').mockResolvedValue(0)
  jest.spyOn(ExternalArticle, 'find').mockReturnValue(fakeQuery([]))
  jest.spyOn(Category, 'findOne').mockReturnValue(fakeQuery({ _id: categoryId }))
})

afterEach(() => {
  jest.restoreAllMocks()
})

const portalFilter = () => Article.find.mock.calls[0][0]
const guardianFilter = () => ExternalArticle.find.mock.calls[0][0]

describe.each([
  ['/api/articles', portalFilter],
  ['/api/external-news', guardianFilter],
])('Keyword search on %s', (path, filterUsed) => {
  test('asks for stories that contain every word', async () => {
    const res = await request(app).get(path).query({ q: ' climate   change ' })

    expect(res.status).toBe(200)
    expect(filterUsed().$text).toEqual({ $search: '"climate" "change"' })
  })

  test.each([
    ['"climate change" -sport', '"climate" "change" "sport"'],
    ["Australia's covid-19", '"Australia" "s" "covid" "19"'],
    ['Café São', '"Café" "São"'],
  ])('treats %s as plain words, so search operators have no effect', async (q, expected) => {
    await request(app).get(path).query({ q })

    expect(filterUsed().$text).toEqual({ $search: expected })
  })

  test('keeps only stories published in the last days', async () => {
    const before = Date.now()
    const res = await request(app).get(path).query({ days: '7' })

    expect(res.status).toBe(200)
    const since = filterUsed().publishedAt.$gte.getTime()
    expect(since).toBeGreaterThanOrEqual(before - 7 * DAY_MS)
    expect(since).toBeLessThanOrEqual(Date.now() - 7 * DAY_MS)
    expect(filterUsed().$text).toBeUndefined()
  })

  test.each([
    ['q='],
    ['q=%20%20'],
    ['q=---'],
    [`q=${'a'.repeat(101)}`],
    ['q=a&q=b'],
  ])('refuses the search text %s', async (query) => {
    const res = await request(app).get(`${path}?${query}`)

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('q must be text of 1 to 100 characters with at least one letter or number')
  })

  test.each(['0', '366', '1.5', 'week', '-1'])('refuses days=%s', async (days) => {
    const res = await request(app).get(path).query({ days })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('days must be a whole number from 1 to 365')
  })
})

test('combines keyword, category and time on portal articles, published only (TC-09-02)', async () => {
  const res = await request(app).get('/api/articles?q=budget&category=business&days=30&page=2&limit=5')

  expect(res.status).toBe(200)
  const filter = {
    status: 'published',
    category: categoryId,
    $text: { $search: '"budget"' },
    publishedAt: { $gte: expect.any(Date) },
  }
  expect(Article.find).toHaveBeenCalledWith(filter, '-content')
  expect(Article.countDocuments).toHaveBeenCalledWith(filter)
  expect(articleQuery.sort).toHaveBeenCalledWith({ publishedAt: -1, _id: -1 })
  expect(articleQuery.skip).toHaveBeenCalledWith(5)
})

test('combines keyword, category and time on Guardian stories, current ones only (TC-09-02)', async () => {
  const res = await request(app).get('/api/external-news?q=budget&category=business&days=30')

  expect(res.status).toBe(200)
  expect(ExternalArticle.find).toHaveBeenCalledWith({
    category: { $eq: 'business' },
    $text: { $search: '"budget"' },
    publishedAt: { $gte: expect.any(Date) },
    expiresAt: { $gt: expect.any(Date) },
  })
})

test('has the text indexes from the data model', () => {
  const textFields = (model) => model.schema.indexes()
    .map(([fields]) => fields)
    .filter((fields) => Object.values(fields).includes('text'))

  expect(textFields(Article)).toEqual([{ title: 'text', summary: 'text', content: 'text' }])
  expect(textFields(ExternalArticle)).toEqual([{ title: 'text', summary: 'text' }])
})
