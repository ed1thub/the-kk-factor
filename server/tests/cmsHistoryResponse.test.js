const {
  toCmsArticleResponse,
} = require('../src/controllers/cmsController')

const articleId = '507f1f77bcf86cd799439013'
const userId = '507f1f77bcf86cd799439011'
const now = new Date('2026-12-13T00:00:00.000Z')

function makeArticle(overrides = {}) {
  return {
    _id: articleId,
    title: 'Example article',
    summary: 'Example summary',
    content: '<p>Article content</p>',
    status: 'draft',
    publishedAt: null,
    scheduledFor: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('CMS editorial history response (T2.10)', () => {
  test('supports older articles without history', () => {
    const response = toCmsArticleResponse(makeArticle())

    expect(response.lastEditedBy).toBeNull()
    expect(response.editHistory).toEqual([])
  })

  test('returns editorial history and latest editor', () => {
    const article = makeArticle({
      lastEditedBy: userId,
      editHistory: [
        {
          user: userId,
          action: 'edited',
          at: now,
          fields: ['title', 'content'],
        },
      ],
    })

    const response = toCmsArticleResponse(article)

    expect(response.lastEditedBy).toBe(userId)

    expect(response.editHistory).toEqual([
      {
        user: userId,
        action: 'edited',
        at: now.toISOString(),
        fields: ['title', 'content'],
      },
    ])
  })

  test('returns only approved history properties', () => {
    const article = makeArticle({
      editHistory: [
        {
          user: userId,
          action: 'edited',
          at: now,
          fields: ['content'],
          previousContent: 'Old article content',
          internalField: 'Private value',
        },
      ],
    })

    const response = toCmsArticleResponse(article)

    expect(response.editHistory[0]).not
      .toHaveProperty('previousContent')

    expect(response.editHistory[0]).not
      .toHaveProperty('internalField')
  })

  test('preserves the order of editorial history', () => {
    const article = makeArticle({
      editHistory: [
        {
          user: userId,
          action: 'created',
          at: now,
          fields: ['title'],
        },
        {
          user: userId,
          action: 'published',
          at: new Date(now.getTime() + 1000),
          fields: ['status', 'publishedAt'],
        },
      ],
    })

    const response = toCmsArticleResponse(article)

    expect(
      response.editHistory.map(entry => entry.action),
    ).toEqual(['created', 'published'])
  })
})
