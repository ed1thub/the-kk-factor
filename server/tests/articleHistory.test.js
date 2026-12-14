const mongoose = require('mongoose')
const Article = require('../src/models/Article')

const userId = new mongoose.Types.ObjectId()
const categoryId = new mongoose.Types.ObjectId()

function makeArticle(overrides = {}) {
  return new Article({
    title: 'Example news article',
    summary: 'Example article summary',
    content: '<p>Example article content</p>',
    category: categoryId,
    author: userId,
    ...overrides,
  })
}

function makeHistoryEntry(overrides = {}) {
  return {
    user: userId,
    action: 'edited',
    at: new Date(),
    fields: ['title', 'content'],
    ...overrides,
  }
}

describe('Article editorial history (T2.10)', () => {
  test('existing articles remain valid without history', async () => {
    const article = makeArticle()

    expect(article.lastEditedBy).toBeNull()
    expect(article.editHistory).toHaveLength(0)

    await expect(article.validate()).resolves.toBeUndefined()
  })

  test('accepts valid editorial history', async () => {
    const article = makeArticle({
      lastEditedBy: userId,
      editHistory: [makeHistoryEntry()],
    })

    await expect(article.validate()).resolves.toBeUndefined()

    const entry = article.editHistory[0]

    expect(String(entry.user)).toBe(String(userId))
    expect(entry.action).toBe('edited')
    expect(entry.at).toBeInstanceOf(Date)
    expect(entry.fields).toEqual(['title', 'content'])
    expect(entry._id).toBeUndefined()
  })

  test.each([
    'created',
    'edited',
    'published',
    'scheduled',
    'unpublished',
  ])('accepts the %s history action', async action => {
    const article = makeArticle({
      editHistory: [makeHistoryEntry({ action })],
    })

    await expect(article.validate()).resolves.toBeUndefined()
  })

  test('rejects unsupported history actions', async () => {
    const article = makeArticle({
      editHistory: [
        makeHistoryEntry({ action: 'archived' }),
      ],
    })

    await expect(article.validate()).rejects.toMatchObject({
      name: 'ValidationError',
    })
  })

  test('rejects history entries without a user', async () => {
    const article = makeArticle({
      editHistory: [
        makeHistoryEntry({ user: null }),
      ],
    })

    await expect(article.validate()).rejects.toMatchObject({
      name: 'ValidationError',
    })
  })

  test('rejects history entries without a timestamp', async () => {
    const article = makeArticle({
      editHistory: [
        makeHistoryEntry({ at: null }),
      ],
    })

    await expect(article.validate()).rejects.toMatchObject({
      name: 'ValidationError',
    })
  })

  test('rejects unsupported changed fields', async () => {
    const article = makeArticle({
      editHistory: [
        makeHistoryEntry({
          fields: ['password'],
        }),
      ],
    })

    await expect(article.validate()).rejects.toMatchObject({
      name: 'ValidationError',
    })
  })

  test('accepts exactly 50 history entries', async () => {
    const article = makeArticle({
      editHistory: Array.from(
        { length: 50 },
        () => makeHistoryEntry(),
      ),
    })

    await expect(article.validate()).resolves.toBeUndefined()
    expect(article.editHistory).toHaveLength(50)
  })

  test('rejects more than 50 history entries', async () => {
    const article = makeArticle({
      editHistory: Array.from(
        { length: 51 },
        () => makeHistoryEntry(),
      ),
    })

    await expect(article.validate()).rejects.toMatchObject({
      name: 'ValidationError',
    })
  })
})
