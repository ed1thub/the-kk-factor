const {
  buildPublishTransition,
  buildUnpublishTransition,
  getChangedWorkflowFields,
} = require('../src/services/articleWorkflow')

describe('Article publishing workflow (T2.10)', () => {
  test('allows publishing drafts and republishing unpublished articles', () => {
    const transition = buildPublishTransition()

    expect(transition.filter).toEqual({
      status: {
        $in: ['draft', 'unpublished'],
      },
    })
  })

  test('changes article status to published', () => {
    const transition = buildPublishTransition()

    expect(transition.update.$set.status)
      .toBe('published')
  })

  test('records the publication timestamp', () => {
    const now = new Date(
      '2026-12-11T00:00:00.000Z',
    )

    const transition = buildPublishTransition(now)

    expect(transition.update.$set.publishedAt)
      .toEqual(now)
  })

  test('uses the current date by default', () => {
    const transition = buildPublishTransition()

    expect(transition.update.$set.publishedAt)
      .toBeInstanceOf(Date)
  })

  test('clears any scheduled publication time', () => {
    const transition = buildPublishTransition()

    expect(transition.update.$set.scheduledFor)
      .toBeNull()
  })

  test('does not modify unrelated article fields', () => {
    const transition = buildPublishTransition()

    expect(Object.keys(transition.update.$set))
      .toEqual([
        'status',
        'publishedAt',
        'scheduledFor',
      ])
  })
})

describe('Article unpublishing workflow (T2.10)', () => {
  test('only targets published articles', () => {
    const transition = buildUnpublishTransition()

    expect(transition.filter).toEqual({
      status: 'published',
    })
  })

  test('changes article status to unpublished', () => {
    const transition = buildUnpublishTransition()

    expect(transition.update.$set.status)
      .toBe('unpublished')
  })

  test('preserves the previous publication timestamp', () => {
    const transition = buildUnpublishTransition()

    expect(transition.update.$set)
      .not.toHaveProperty('publishedAt')
  })

  test('clears any scheduled publication time', () => {
    const transition = buildUnpublishTransition()

    expect(transition.update.$set.scheduledFor)
      .toBeNull()
  })

  test('does not modify article content or references', () => {
    const transition = buildUnpublishTransition()

    expect(Object.keys(transition.update.$set))
      .toEqual([
        'status',
        'scheduledFor',
      ])
  })
})

describe('Article workflow history fields (T2.10)', () => {
  test('records publication status and timestamp changes', () => {
    const now = new Date()

    const fields = getChangedWorkflowFields(
      {
        status: 'draft',
        publishedAt: null,
        scheduledFor: null,
      },
      {
        status: 'published',
        publishedAt: now,
        scheduledFor: null,
      },
    )

    expect(fields).toEqual([
      'status',
      'publishedAt',
    ])
  })

  test('records only the changed status when unpublishing', () => {
    const fields = getChangedWorkflowFields(
      {
        status: 'published',
        scheduledFor: null,
      },
      {
        status: 'unpublished',
        scheduledFor: null,
      },
    )

    expect(fields).toEqual(['status'])
  })

  test('compares equivalent dates correctly', () => {
    const now = new Date()

    const fields = getChangedWorkflowFields(
      {
        publishedAt: now,
      },
      {
        publishedAt: new Date(now.getTime()),
      },
    )

    expect(fields).toEqual([])
  })

  test('records removal of a scheduled publication date', () => {
    const fields = getChangedWorkflowFields(
      {
        scheduledFor: new Date(),
      },
      {
        scheduledFor: null,
      },
    )

    expect(fields).toEqual(['scheduledFor'])
  })
})
