const {
  buildHistoryEntry,
  withArticleHistory,
} = require('../src/services/articleHistory')

const userId = '507f1f77bcf86cd799439011'
const now = new Date('2026-12-13T00:00:00.000Z')

describe('Article history service (T2.10)', () => {
  test('records who, what, when and changed fields', () => {
    const entry = buildHistoryEntry(
      userId,
      'edited',
      ['title', 'content'],
      now,
    )

    expect(entry).toEqual({
      user: userId,
      action: 'edited',
      at: now,
      fields: ['title', 'content'],
    })
  })

  test('removes duplicate changed fields', () => {
    const entry = buildHistoryEntry(
      userId,
      'edited',
      ['title', 'title', 'content'],
      now,
    )

    expect(entry.fields).toEqual(['title', 'content'])
  })

  test('defaults to an empty changed-fields array', () => {
    const entry = buildHistoryEntry(userId, 'created')

    expect(entry.fields).toEqual([])
    expect(entry.at).toBeInstanceOf(Date)
  })

  test('does not modify the supplied fields array', () => {
    const fields = ['title', 'title']

    buildHistoryEntry(userId, 'edited', fields, now)

    expect(fields).toEqual(['title', 'title'])
  })

  test('combines article updates and history', () => {
    const entry = buildHistoryEntry(
      userId,
      'edited',
      ['title'],
      now,
    )

    const update = withArticleHistory({
      $set: {
        title: 'Updated article title',
      },
    }, entry)

    expect(update).toEqual({
      $set: {
        title: 'Updated article title',
        lastEditedBy: userId,
      },
      $push: {
        editHistory: {
          $each: [entry],
          $slice: -50,
        },
      },
    })
  })

  test('preserves existing update operators', () => {
    const entry = buildHistoryEntry(
      userId,
      'published',
      ['status', 'publishedAt'],
      now,
    )

    const update = withArticleHistory({
      $set: {
        status: 'published',
        publishedAt: now,
      },
      $unset: {
        scheduledFor: '',
      },
    }, entry)

    expect(update.$set.status).toBe('published')
    expect(update.$set.publishedAt).toBe(now)
    expect(update.$unset).toEqual({
      scheduledFor: '',
    })
    expect(update.$set.lastEditedBy).toBe(userId)
    expect(update.$push.editHistory.$slice).toBe(-50)
  })

  test('does not mutate the original article update', () => {
    const original = {
      $set: {
        title: 'Updated title',
      },
    }

    const entry = buildHistoryEntry(
      userId,
      'edited',
      ['title'],
      now,
    )

    withArticleHistory(original, entry)

    expect(original).toEqual({
      $set: {
        title: 'Updated title',
      },
    })
  })
})
