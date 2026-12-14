const mongoose = require('mongoose')

const {
  buildArticleChanges,
} = require('../src/services/articleEditing')

const categoryId = new mongoose.Types.ObjectId()
const imageId = new mongoose.Types.ObjectId()

function makeArticle(overrides = {}) {
  return {
    title: 'Original title',
    summary: 'Original summary',
    content: '<p>Original content</p>',
    category: categoryId,
    image: imageId,
    isBreaking: false,
    status: 'draft',
    ...overrides,
  }
}

describe('Article editing changes (T2.10)', () => {
  test('identifies a changed title', () => {
    expect(
      buildArticleChanges(makeArticle(), {
        title: 'Updated title',
      }),
    ).toEqual({
      title: 'Updated title',
    })
  })

  test('identifies multiple changed fields', () => {
    expect(
      buildArticleChanges(makeArticle(), {
        title: 'Updated title',
        summary: 'Updated summary',
        isBreaking: true,
      }),
    ).toEqual({
      title: 'Updated title',
      summary: 'Updated summary',
      isBreaking: true,
    })
  })

  test('ignores unchanged values', () => {
    expect(
      buildArticleChanges(makeArticle(), {
        title: 'Original title',
        isBreaking: false,
      }),
    ).toEqual({})
  })

  test('compares ObjectIds with equivalent strings', () => {
    expect(
      buildArticleChanges(makeArticle(), {
        category: String(categoryId),
        image: String(imageId),
      }),
    ).toEqual({})
  })

  test('recognises removal of an image', () => {
    expect(
      buildArticleChanges(makeArticle(), {
        image: null,
      }),
    ).toEqual({
      image: null,
    })
  })

  test('recognises assignment of a new image', () => {
    expect(
      buildArticleChanges(
        makeArticle({ image: null }),
        { image: String(imageId) },
      ),
    ).toEqual({
      image: String(imageId),
    })
  })

  test('recognises replacement of an image', () => {
    const replacement = new mongoose.Types.ObjectId()

    expect(
      buildArticleChanges(makeArticle(), {
        image: String(replacement),
      }),
    ).toEqual({
      image: String(replacement),
    })
  })

  test('ignores protected fields', () => {
    expect(
      buildArticleChanges(makeArticle(), {
        author: 'unauthorised-user',
        status: 'published',
        lastEditedBy: 'unauthorised-user',
        editHistory: [],
        publishedAt: new Date(),
        scheduledFor: new Date(),
      }),
    ).toEqual({})
  })

  test('supports removing an already absent image', () => {
    expect(
      buildArticleChanges(
        makeArticle({ image: undefined }),
        { image: null },
      ),
    ).toEqual({})
  })

  test('does not mutate the article or request body', () => {
    const article = Object.freeze(makeArticle())

    const body = Object.freeze({
      title: 'Updated title',
    })

    buildArticleChanges(article, body)

    expect(article.title).toBe('Original title')
    expect(body.title).toBe('Updated title')
  })
})
