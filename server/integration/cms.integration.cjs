const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const mongoose = require('mongoose')
const request = require('supertest')

process.env.NODE_ENV = 'test'

const app = require('../src/app')
const env = require('../src/config/env')

const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const Article = require('../src/models/Article')
const Category = require('../src/models/Category')
const Media = require('../src/models/Media')
const {
  prepareMediaDeletion,
} = require('../src/services/mediaDeletion')
const {
  deleteArticle,
} = require('../src/services/articleDeletion')
const {
  publishArticle,
  unpublishArticle,
} = require('../src/services/articleWorkflow')
const {
  buildDraftArticle,
  persistSanitisedDraft,
} = require('../src/services/articleService')

const {
  buildHistoryEntry,
  withArticleHistory,
} = require('../src/services/articleHistory')
const {
  generateAccessToken,
} = require('../src/utils/tokens')

const {
  updateSanitisedArticle,
} = require('../src/services/articleEditing')
env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const dbName = `kkfactor_cms_test_${crypto.randomUUID().replaceAll('-', '')}`

const mongoUri =
  'mongodb://127.0.0.1:27018/?replicaSet=kkfactor-rs&directConnection=true'

const basePath = '/api/admin/articles'
const publicPath = '/api/articles'

const users = {}
const tokens = {}
const articles = {}

let category

function authenticatedGet(path, role) {
  return request(app)
    .get(path)
    .set('Cookie', `accessToken=${tokens[role]}`)
}

async function createSession(userId, revokedAt = null) {
  const sessionId = new mongoose.Types.ObjectId()

  await RefreshSession.collection.insertOne({
    _id: sessionId,
    userId,
    tokenHash: crypto.randomBytes(32).toString('hex'),
    revokedAt,
    expiresAt: new Date(Date.now() + 3600000),
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  return generateAccessToken(
    String(userId),
    String(sessionId),
  )
}

before(async () => {
  await mongoose.connect(mongoUri, {
    dbName,
    serverSelectionTimeoutMS: 5000,
  })

  assert.equal(mongoose.connection.name, dbName)

  await Promise.all([
    User.init(),
    RefreshSession.init(),
    Article.init(),
    Category.init(),
    Media.init(),
  ])

  for (const role of ['admin', 'editor', 'reader']) {
    const userId = new mongoose.Types.ObjectId()

    await User.collection.insertOne({
      _id: userId,
      name: `Test ${role}`,
      email: `${role}@example.invalid`,
      passwordHash: 'unused-test-fixture',
      role,
      createdAt: new Date(),
      updatedAt: new Date(),
    })

    users[role] = userId
    tokens[role] = await createSession(userId)
  }

  tokens.revoked = await createSession(
    users.editor,
    new Date(),
  )

  category = await Category.create({
    name: 'Technology',
    slug: 'technology',
    sortOrder: 1,
  })

  const fixtures = [
    {
      status: 'draft',
      title: 'Tech.* briefing',
    },
    {
      status: 'scheduled',
      title: 'Scheduled technology article',
      scheduledFor: new Date('2030-01-01T00:00:00Z'),
    },
    {
      status: 'published',
      title: 'Published technology article',
      publishedAt: new Date(),
      isBreaking: true,
    },
    {
      status: 'unpublished',
      title: 'Unpublished technology article',
      publishedAt: new Date(),
    },
  ]

  for (const fixture of fixtures) {
    const article = await Article.create({
      summary: 'Synthetic CMS integration test',
      content: '<p>Integration test article.</p>',
      category: category._id,
      author: users.editor,
      image: null,
      ...fixture,
    })

    articles[fixture.status] = article
  }
})

after(async () => {
  try {
    if (
      mongoose.connection.readyState === 1 &&
      mongoose.connection.name === dbName
    ) {
      await mongoose.connection.dropDatabase()
    }
  } finally {
    await mongoose.disconnect()
  }
})

test('Editor can retrieve a real draft article', async () => {
  const response = await authenticatedGet(
    `${basePath}/${articles.draft._id}`,
    'editor',
  )

  assert.equal(response.status, 200)
  assert.equal(response.body.status, 'draft')
  assert.equal(response.body.publishedAt, null)
  assert.equal(response.body.category.slug, 'technology')
  assert.equal(response.body.author.name, 'Test editor')
  assert.equal(response.headers['cache-control'], 'no-store')
})

test('Reading a draft does not publish it', async () => {
  const response = await authenticatedGet(
    `${basePath}/${articles.draft._id}`,
    'admin',
  )

  assert.equal(response.status, 200)
  assert.equal(response.body.status, 'draft')

  const stored = await Article.findById(
    articles.draft._id,
  ).lean()

  assert.equal(stored.status, 'draft')
  assert.equal(stored.publishedAt, null)
})

test('Reader cannot access protected CMS routes', async () => {
  const paths = [
    basePath,
    `${basePath}/${articles.draft._id}`,
  ]

  for (const path of paths) {
    const response = await authenticatedGet(
      path,
      'reader',
    )

    assert.equal(response.status, 403)
  }
})

test('Unauthenticated visitors cannot access CMS', async () => {
  const response = await request(app).get(basePath)

  assert.equal(response.status, 401)
})

test('Private articles are hidden from the public detail API', async () => {
  for (const status of ['draft', 'scheduled', 'unpublished']) {
    const response = await request(app).get(
      `${publicPath}/${articles[status]._id}`,
    )

    assert.equal(response.status, 404)
    assert.equal(response.body.error, 'Not found')
  }
})

test('Published articles are publicly accessible', async () => {
  const response = await request(app).get(
    `${publicPath}/${articles.published._id}`,
  )

  assert.equal(response.status, 200)

  assert.equal(
    response.body.id,
    String(articles.published._id),
  )

  assert.equal(response.body.isBreaking, true)

  // Editorial history must not appear in the public API.
  assert.equal(
    Object.hasOwn(response.body, 'editHistory'),
    false,
  )

  assert.equal(
    Object.hasOwn(response.body, 'lastEditedBy'),
    false,
  )
})

test('Public article listings contain only published articles', async () => {
  const response = await request(app).get(publicPath)

  assert.equal(response.status, 200)
  assert.equal(response.body.articles.length, 1)
  assert.equal(response.body.pagination.total, 1)

  assert.equal(
    response.body.articles[0].id,
    String(articles.published._id),
  )
})

test('CMS filtering works for all editorial statuses', async () => {
  for (const status of [
    'draft',
    'scheduled',
    'published',
    'unpublished',
  ]) {
    const response = await authenticatedGet(
      basePath,
      'editor',
    ).query({
      status,
      category: String(category._id),
    })

    assert.equal(response.status, 200)
    assert.equal(response.body.articles.length, 1)
    assert.equal(response.body.articles[0].status, status)

    assert.equal(
      response.body.articles[0].id,
      String(articles[status]._id),
    )
  }
})

test('CMS pagination returns distinct article records', async () => {
  const first = await authenticatedGet(
    basePath,
    'editor',
  ).query({
    page: '1',
    limit: '2',
  })

  const second = await authenticatedGet(
    basePath,
    'editor',
  ).query({
    page: '2',
    limit: '2',
  })

  assert.equal(first.status, 200)
  assert.equal(second.status, 200)

  assert.deepEqual(first.body.pagination, {
    page: 1,
    limit: 2,
    total: 4,
    totalPages: 2,
  })

  assert.deepEqual(first.body.counts, { draft: 1, scheduled: 1, published: 1, unpublished: 1 })
  assert.equal(first.body.articles.length, 2)
  assert.equal(second.body.articles.length, 2)

  const ids = [
    ...first.body.articles,
    ...second.body.articles,
  ].map(article => article.id)

  assert.equal(new Set(ids).size, 4)
})

test('CMS search treats regex characters as literal text', async () => {
  const response = await authenticatedGet(
    basePath,
    'editor',
  ).query({
    search: 'tech.*',
  })

  assert.equal(response.status, 200)
  assert.equal(response.body.articles.length, 1)

  assert.equal(
    response.body.articles[0].id,
    String(articles.draft._id),
  )
})

test('Revoked sessions cannot access private CMS content', async () => {
  const response = await authenticatedGet(
    `${basePath}/${articles.draft._id}`,
    'revoked',
  )

  assert.equal(response.status, 401)
  assert.equal(response.body.error, 'Session has ended')
})

test('New drafts persist their creation history', async () => {
  const now = new Date()

  const article = await Article.create(
    buildDraftArticle({
      title: 'History integration article',
      summary: 'Synthetic integration test',
      content: '<p>Test article content.</p>',
      category: category._id,
    }, users.editor, now),
  )

  try {
    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.status, 'draft')

    assert.equal(
      String(stored.lastEditedBy),
      String(users.editor),
    )

    assert.equal(stored.editHistory.length, 1)
    assert.equal(stored.editHistory[0].action, 'created')

    assert.equal(
      String(stored.editHistory[0].user),
      String(users.editor),
    )

    assert.equal(
      stored.editHistory[0].at.toISOString(),
      now.toISOString(),
    )

    // Verify editorial history through the protected CMS API.
    const cmsResponse = await authenticatedGet(
      `${basePath}/${article._id}`,
      'editor',
    )

    assert.equal(cmsResponse.status, 200)

    assert.equal(
      cmsResponse.body.lastEditedBy,
      String(users.editor),
    )

    assert.equal(cmsResponse.body.editHistory.length, 1)

    assert.equal(
      cmsResponse.body.editHistory[0].action,
      'created',
    )

    assert.equal(
      cmsResponse.body.editHistory[0].user,
      String(users.editor),
    )

    assert.equal(
      cmsResponse.body.editHistory[0].at,
      now.toISOString(),
    )

    // Verify the draft remains hidden from the public API.
    const response = await request(app).get(
      `${publicPath}/${article._id}`,
    )

    assert.equal(response.status, 404)
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Atomic updates retain only the latest 50 history entries', async () => {
  const article = await Article.create(
    buildDraftArticle({
      title: 'History retention test',
      summary: 'Synthetic integration test',
      content: '<p>Test content.</p>',
      category: category._id,
    }, users.editor),
  )

  const start = Date.now()

  try {
    for (let index = 0; index < 55; index++) {
      const entry = buildHistoryEntry(
        users.admin,
        'edited',
        ['title'],
        new Date(start + index),
      )

      const result = await Article.updateOne(
        { _id: article._id },
        withArticleHistory({
          $set: {
            title: `Updated title ${index}`,
          },
        }, entry),
        { runValidators: true },
      )

      assert.equal(result.matchedCount, 1)
    }

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.editHistory.length, 50)
    assert.equal(stored.title, 'Updated title 54')

    assert.equal(
      String(stored.lastEditedBy),
      String(users.admin),
    )

    assert.equal(
      stored.editHistory[0].at.getTime(),
      start + 5,
    )

    assert.equal(
      stored.editHistory[49].at.getTime(),
      start + 54,
    )

    assert.ok(
      stored.editHistory.every(
        entry => entry.action === 'edited',
      ),
    )
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})
function validDraftBody(overrides = {}) {
  return {
    title: 'Transactional creation test',
    summary: 'Synthetic CMS integration test',
    content: '<p>Safe test article content.</p>',
    category: category._id,
    ...overrides,
  }
}

async function createTestMedia(overrides = {}) {
  return Media.create({
    blobName: crypto.randomUUID(),
    originalName: 'test-image.png',
    kind: 'image',
    contentType: 'image/png',
    sizeBytes: 1024,
    uploadedBy: users.editor,
    ...overrides,
  })
}

async function readReferenceVersion(mediaId) {
  const media = await Media.findById(mediaId)
    .select('+referenceVersion')
    .lean()

  return media.referenceVersion
}

test('Persists a draft without an image', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    const stored = await Article.findById(article._id).lean()

    assert.equal(stored.status, 'draft')
    assert.equal(stored.image, null)

    assert.equal(
      String(stored.author),
      String(users.editor),
    )

    assert.equal(
      String(stored.lastEditedBy),
      String(users.editor),
    )

    assert.equal(stored.editHistory.length, 1)
    assert.equal(stored.editHistory[0].action, 'created')
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Persists a draft with an active image transactionally', async () => {
  const media = await createTestMedia()
  const versionBefore = await readReferenceVersion(media._id)

  try {
    const article = await persistSanitisedDraft(
      validDraftBody({
        image: media._id,
      }),
      users.editor,
    )

    const stored = await Article.findById(article._id).lean()

    assert.equal(
      String(stored.image),
      String(media._id),
    )

    assert.equal(stored.status, 'draft')
    assert.equal(stored.editHistory.length, 1)

    assert.equal(
      await readReferenceVersion(media._id),
      versionBefore + 1,
    )
  } finally {
    await Article.deleteMany({ image: media._id })
    await Media.deleteOne({ _id: media._id })
  }
})

test('Rejects missing, audio and deleting image references', async () => {
  const audio = await createTestMedia({
    originalName: 'test-audio.mp3',
    kind: 'audio',
    contentType: 'audio/mpeg',
  })

  const deletingImage = await createTestMedia({
    deletionState: 'deleting',
  })

  const invalidImages = [
    new mongoose.Types.ObjectId(),
    audio._id,
    deletingImage._id,
  ]

  try {
    const countBefore = await Article.countDocuments()

    for (const image of invalidImages) {
      await assert.rejects(
        persistSanitisedDraft(
          validDraftBody({ image }),
          users.editor,
        ),
        {
          status: 400,
          message: 'Invalid or unavailable media reference',
        },
      )
    }

    assert.equal(
      await Article.countDocuments(),
      countBefore,
    )

    assert.equal(
      await readReferenceVersion(audio._id),
      0,
    )

    assert.equal(
      await readReferenceVersion(deletingImage._id),
      0,
    )
  } finally {
    await Media.deleteMany({
      _id: {
        $in: [audio._id, deletingImage._id],
      },
    })
  }
})

test('Invalid categories prevent draft creation and roll back image guards', async () => {
  const media = await createTestMedia()
  const invalidCategory = new mongoose.Types.ObjectId()

  try {
    const countBefore = await Article.countDocuments()
    const versionBefore = await readReferenceVersion(media._id)

    for (const image of [null, media._id]) {
      await assert.rejects(
        persistSanitisedDraft(
          validDraftBody({
            category: invalidCategory,
            image,
          }),
          users.editor,
        ),
        {
          status: 400,
          message: 'Invalid article category',
        },
      )
    }

    assert.equal(
      await Article.countDocuments(),
      countBefore,
    )

    assert.equal(
      await readReferenceVersion(media._id),
      versionBefore,
    )
  } finally {
    await Article.deleteMany({ image: media._id })
    await Media.deleteOne({ _id: media._id })
  }
})

test('Failed article validation rolls back the media reference guard', async () => {
  const media = await createTestMedia()

  try {
    const versionBefore = await readReferenceVersion(media._id)
    const countBefore = await Article.countDocuments()

    await assert.rejects(
      persistSanitisedDraft(
        validDraftBody({
          title: '',
          image: media._id,
        }),
        users.editor,
      ),
      {
        name: 'ValidationError',
      },
    )

    assert.equal(
      await Article.countDocuments(),
      countBefore,
    )

    assert.equal(
      await readReferenceVersion(media._id),
      versionBefore,
    )
  } finally {
    await Article.deleteMany({ image: media._id })
    await Media.deleteOne({ _id: media._id })
  }
})

test('A save from an older copy is refused and changes nothing (T1.20)', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    const opened = article.updatedAt
    const save = (title, updatedAt, user) => updateSanitisedArticle(
      article._id,
      { title, updatedAt },
      user,
    )

    const first = await save('First editor', opened, users.editor)

    await assert.rejects(
      save('Second editor', opened, users.admin),
      { status: 409 },
    )

    // The same save sent again after a lost answer is not a conflict.
    await save('First editor', opened, users.editor)

    const stored = await Article.findById(article._id).lean()
    assert.equal(stored.title, 'First editor')
    assert.equal(stored.editHistory.length, 2)

    // Two saves from the same copy at the same moment: only one gets through.
    const results = await Promise.allSettled([
      save('Left', first.updatedAt, users.editor),
      save('Right', first.updatedAt, users.admin),
    ])
    assert.deepEqual(
      results.map(({ status }) => status).sort(),
      ['fulfilled', 'rejected'],
    )
    assert.equal(
      results.find(({ status }) => status === 'rejected').reason.status,
      409,
    )
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Another authorised user can edit an article without changing its author', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    const updated = await updateSanitisedArticle(
      article._id,
      {
        title: 'Updated article title',
        summary: 'Updated article summary',
      },
      users.admin,
    )

    assert.equal(updated.title, 'Updated article title')
    assert.equal(updated.summary, 'Updated article summary')
    assert.equal(updated.status, 'draft')

    assert.equal(
      String(updated.author),
      String(users.editor),
    )

    assert.equal(
      String(updated.lastEditedBy),
      String(users.admin),
    )

    assert.equal(updated.editHistory.length, 2)
    assert.equal(updated.editHistory[1].action, 'edited')

    assert.deepEqual(
      updated.editHistory[1].fields,
      ['title', 'summary'],
    )
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Unchanged article updates do not create history entries', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    const updated = await updateSanitisedArticle(
      article._id,
      {
        title: article.title,
        category: String(category._id),
        image: null,
      },
      users.admin,
    )

    assert.equal(updated.editHistory.length, 1)

    assert.equal(
      String(updated.lastEditedBy),
      String(users.editor),
    )

    assert.equal(
      updated.updatedAt.getTime(),
      article.updatedAt.getTime(),
    )
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Rejects invalid category changes and missing articles', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    await assert.rejects(
      updateSanitisedArticle(
        article._id,
        {
          category: new mongoose.Types.ObjectId(),
        },
        users.admin,
      ),
      {
        status: 400,
        message: 'Invalid article category',
      },
    )

    await assert.rejects(
      updateSanitisedArticle(
        new mongoose.Types.ObjectId(),
        {
          title: 'Updated title',
        },
        users.admin,
      ),
      {
        status: 404,
        message: 'Not found',
      },
    )

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.editHistory.length, 1)

    assert.equal(
      String(stored.category),
      String(category._id),
    )
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Assigns, replaces and removes article images transactionally', async () => {
  const firstImage = await createTestMedia()
  const secondImage = await createTestMedia()

  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    // Assign the first image.
    const assigned = await updateSanitisedArticle(
      article._id,
      { image: firstImage._id },
      users.editor,
    )

    assert.equal(
      String(assigned.image),
      String(firstImage._id),
    )

    assert.equal(
      await readReferenceVersion(firstImage._id),
      1,
    )

    // Replace the first image with the second image.
    const replaced = await updateSanitisedArticle(
      article._id,
      { image: secondImage._id },
      users.admin,
    )

    assert.equal(
      String(replaced.image),
      String(secondImage._id),
    )

    assert.equal(
      await readReferenceVersion(firstImage._id),
      2,
    )

    assert.equal(
      await readReferenceVersion(secondImage._id),
      1,
    )

    // Remove the second image reference.
    const removed = await updateSanitisedArticle(
      article._id,
      { image: null },
      users.admin,
    )

    assert.equal(removed.image, null)
    assert.equal(removed.editHistory.length, 4)

    assert.equal(
      await readReferenceVersion(secondImage._id),
      2,
    )

    // Removing references must not delete media.
    assert.ok(await Media.exists({ _id: firstImage._id }))
    assert.ok(await Media.exists({ _id: secondImage._id }))

    for (const entry of removed.editHistory.slice(1)) {
      assert.equal(entry.action, 'edited')
      assert.deepEqual(entry.fields, ['image'])
    }
  } finally {
    await Article.deleteOne({ _id: article._id })

    await Media.deleteMany({
      _id: {
        $in: [firstImage._id, secondImage._id],
      },
    })
  }
})

test('Invalid replacement images leave the article unchanged', async () => {
  const originalImage = await createTestMedia()

  const audio = await createTestMedia({
    originalName: 'test-audio.mp3',
    kind: 'audio',
    contentType: 'audio/mpeg',
  })

  const deletingImage = await createTestMedia({
    deletionState: 'deleting',
  })

  const article = await persistSanitisedDraft(
    validDraftBody({
      image: originalImage._id,
    }),
    users.editor,
  )

  try {
    const versionBefore = await readReferenceVersion(
      originalImage._id,
    )

    for (const image of [
      new mongoose.Types.ObjectId(),
      audio._id,
      deletingImage._id,
    ]) {
      await assert.rejects(
        updateSanitisedArticle(
          article._id,
          {
            title: 'This change must not persist',
            image,
          },
          users.admin,
        ),
        {
          status: 400,
          message: 'Invalid or unavailable media reference',
        },
      )
    }

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.title, article.title)

    assert.equal(
      String(stored.image),
      String(originalImage._id),
    )

    assert.equal(stored.editHistory.length, 1)

    assert.equal(
      await readReferenceVersion(originalImage._id),
      versionBefore,
    )

    assert.equal(await readReferenceVersion(audio._id), 0)

    assert.equal(
      await readReferenceVersion(deletingImage._id),
      0,
    )
  } finally {
    await Article.deleteOne({ _id: article._id })

    await Media.deleteMany({
      _id: {
        $in: [
          originalImage._id,
          audio._id,
          deletingImage._id,
        ],
      },
    })
  }
})

test('Failed article edits roll back both image guards', async () => {
  const originalImage = await createTestMedia()
  const replacementImage = await createTestMedia()

  const article = await persistSanitisedDraft(
    validDraftBody({
      image: originalImage._id,
    }),
    users.editor,
  )

  try {
    const originalVersion = await readReferenceVersion(
      originalImage._id,
    )

    const replacementVersion = await readReferenceVersion(
      replacementImage._id,
    )

    await assert.rejects(
      updateSanitisedArticle(
        article._id,
        {
          title: '',
          image: replacementImage._id,
        },
        users.admin,
      ),
      {
        name: 'ValidationError',
      },
    )

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.title, article.title)
    assert.equal(stored.editHistory.length, 1)

    assert.equal(
      String(stored.image),
      String(originalImage._id),
    )

    assert.equal(
      await readReferenceVersion(originalImage._id),
      originalVersion,
    )

    assert.equal(
      await readReferenceVersion(replacementImage._id),
      replacementVersion,
    )
  } finally {
    await Article.deleteOne({ _id: article._id })

    await Media.deleteMany({
      _id: {
        $in: [
          originalImage._id,
          replacementImage._id,
        ],
      },
    })
  }
})

test('Concurrent edits preserve both changes and history entries', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    await Promise.all([
      updateSanitisedArticle(
        article._id,
        { title: 'Concurrent title update' },
        users.editor,
      ),

      updateSanitisedArticle(
        article._id,
        { summary: 'Concurrent summary update' },
        users.admin,
      ),
    ])

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.title, 'Concurrent title update')
    assert.equal(stored.summary, 'Concurrent summary update')
    assert.equal(stored.editHistory.length, 3)

    const editedEntries = stored.editHistory.slice(1)

    assert.deepEqual(
      editedEntries.flatMap(entry => entry.fields).sort(),
      ['summary', 'title'],
    )

    assert.ok(
      editedEntries.every(
        entry => entry.action === 'edited',
      ),
    )

    assert.equal(
      String(stored.lastEditedBy),
      String(stored.editHistory[2].user),
    )
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Concurrent identical edits create only one history entry', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    await Promise.all([
      updateSanitisedArticle(
        article._id,
        { title: 'Identical concurrent update' },
        users.editor,
      ),

      updateSanitisedArticle(
        article._id,
        { title: 'Identical concurrent update' },
        users.admin,
      ),
    ])

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(
      stored.title,
      'Identical concurrent update',
    )

    assert.equal(stored.editHistory.length, 2)
    assert.equal(stored.editHistory[1].action, 'edited')

    assert.deepEqual(
      stored.editHistory[1].fields,
      ['title'],
    )

    assert.equal(
      String(stored.lastEditedBy),
      String(stored.editHistory[1].user),
    )
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Publishing a draft makes it publicly accessible and records history', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  const now = new Date()

  try {
    const published = await publishArticle(
      article._id,
      users.editor,
      now,
    )

    assert.equal(published.status, 'published')

    assert.equal(
      published.publishedAt.getTime(),
      now.getTime(),
    )

    assert.equal(published.scheduledFor, null)
    assert.equal(published.editHistory.length, 2)

    const entry = published.editHistory[1]

    assert.equal(entry.action, 'published')

    assert.deepEqual(
      entry.fields,
      ['status', 'publishedAt'],
    )

    assert.equal(
      String(published.lastEditedBy),
      String(users.editor),
    )

    const response = await request(app).get(
      `${publicPath}/${article._id}`,
    )

    assert.equal(response.status, 200)

    assert.equal(
      Object.hasOwn(response.body, 'editHistory'),
      false,
    )

    assert.equal(
      Object.hasOwn(response.body, 'lastEditedBy'),
      false,
    )
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Unpublishes and republishes an article while preserving editorial history', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  const firstPublication = new Date(
    '2026-12-13T00:00:00.000Z',
  )

  const unpublication = new Date(
    '2026-12-13T00:01:00.000Z',
  )

  const republication = new Date(
    '2026-12-13T00:02:00.000Z',
  )

  try {
    await publishArticle(
      article._id,
      users.editor,
      firstPublication,
    )

    const unpublished = await unpublishArticle(
      article._id,
      users.admin,
      unpublication,
    )

    assert.equal(unpublished.status, 'unpublished')

    assert.equal(
      unpublished.publishedAt.getTime(),
      firstPublication.getTime(),
    )

    assert.equal(unpublished.editHistory.length, 3)

    assert.equal(
      unpublished.editHistory[2].action,
      'unpublished',
    )

    assert.deepEqual(
      unpublished.editHistory[2].fields,
      ['status'],
    )

    assert.equal(
      String(unpublished.lastEditedBy),
      String(users.admin),
    )

    const hidden = await request(app).get(
      `${publicPath}/${article._id}`,
    )

    assert.equal(hidden.status, 404)

    const republished = await publishArticle(
      article._id,
      users.editor,
      republication,
    )

    assert.equal(republished.status, 'published')

    assert.equal(
      republished.publishedAt.getTime(),
      republication.getTime(),
    )

    assert.equal(republished.editHistory.length, 4)

    assert.deepEqual(
      republished.editHistory.map(entry => entry.action),
      ['created', 'published', 'unpublished', 'published'],
    )

    assert.equal(
      String(republished.author),
      String(users.editor),
    )

    const visible = await request(app).get(
      `${publicPath}/${article._id}`,
    )

    assert.equal(visible.status, 200)
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Rejects invalid publication transitions and missing articles', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    // Draft articles cannot be unpublished.
    await assert.rejects(
      unpublishArticle(article._id, users.admin),
      {
        status: 409,
        message: 'Invalid article status transition',
      },
    )

    // Scheduled publication belongs to T3.07.
    await assert.rejects(
      publishArticle(
        articles.scheduled._id,
        users.editor,
      ),
      {
        status: 409,
        message: 'Invalid article status transition',
      },
    )

    await publishArticle(article._id, users.editor)

    // Published articles cannot be published again.
    await assert.rejects(
      publishArticle(article._id, users.editor),
      {
        status: 409,
        message: 'Invalid article status transition',
      },
    )

    const missingId = new mongoose.Types.ObjectId()

    await assert.rejects(
      publishArticle(missingId, users.editor),
      {
        status: 404,
        message: 'Not found',
      },
    )

    await assert.rejects(
      unpublishArticle(missingId, users.admin),
      {
        status: 404,
        message: 'Not found',
      },
    )

    const stored = await Article.findById(
      article._id,
    ).lean()

    // Rejected operations must not create history.
    assert.equal(stored.editHistory.length, 2)
    assert.equal(stored.status, 'published')
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Publish and unpublish refuse a copy that someone else has changed since (T3.24)', async () => {
  const opened = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )
  const post = (action, updatedAt) => authenticatedWrite(
    'post',
    `${basePath}/${opened._id}/${action}`,
    'admin',
  ).send({ updatedAt })

  try {
    const saved = await updateSanitisedArticle(
      opened._id,
      { title: 'Title by another editor' },
      users.admin,
    )

    const stale = await post('publish', opened.updatedAt)
    assert.equal(stale.status, 409)
    assert.equal(
      (await Article.findById(opened._id).lean()).status,
      'draft',
    )

    const published = await post('publish', saved.updatedAt)
    assert.equal(published.status, 200)

    assert.equal((await post('unpublish', saved.updatedAt)).status, 409)
    assert.equal(
      (await post('unpublish', published.body.updatedAt)).status,
      200,
    )
  } finally {
    await Article.deleteOne({ _id: opened._id })
  }
})

test('Concurrent publication attempts produce only one successful transition', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    const results = await Promise.allSettled([
      publishArticle(
        article._id,
        users.editor,
      ),
      publishArticle(
        article._id,
        users.admin,
      ),
    ])

    const successful = results.filter(
      result => result.status === 'fulfilled',
    )

    const rejected = results.filter(
      result => result.status === 'rejected',
    )

    assert.equal(successful.length, 1)
    assert.equal(rejected.length, 1)
    assert.equal(rejected[0].reason.status, 409)

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.status, 'published')
    assert.equal(stored.editHistory.length, 2)

    assert.equal(
      stored.editHistory[1].action,
      'published',
    )

    assert.equal(
      String(stored.lastEditedBy),
      String(stored.editHistory[1].user),
    )
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Permanently deletes draft, scheduled and unpublished articles', async () => {
  for (const status of [
    'draft',
    'scheduled',
    'unpublished',
  ]) {
    const article = await Article.create({
      ...buildDraftArticle(
        validDraftBody(),
        users.editor,
      ),
      status,
      scheduledFor: status === 'scheduled'
        ? new Date('2030-01-01T00:00:00Z')
        : null,
      publishedAt: status === 'unpublished'
        ? new Date()
        : null,
    })

    try {
      await deleteArticle(
        article._id,
        users.admin,
      )

      const stored = await Article.findById(
        article._id,
      ).lean()

      assert.equal(stored, null)

      const response = await authenticatedGet(
        `${basePath}/${article._id}`,
        'admin',
      )

      assert.equal(response.status, 404)
    } finally {
      await Article.deleteOne({ _id: article._id })
    }
  }
})

test('Article deletion frees the image without deleting media', async () => {
  const media = await createTestMedia()

  const article = await persistSanitisedDraft(
    validDraftBody({
      image: media._id,
    }),
    users.editor,
  )

  try {
    await deleteArticle(
      article._id,
      users.admin,
    )

    assert.equal(
      await Article.exists({ _id: article._id }),
      null,
    )

    assert.ok(
      await Media.exists({ _id: media._id }),
    )

    assert.equal(
      await Article.exists({ image: media._id }),
      null,
    )
  } finally {
    await Article.deleteOne({ _id: article._id })
    await Media.deleteOne({ _id: media._id })
  }
})

test('Rejects deletion of published articles and missing articles', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    await publishArticle(
      article._id,
      users.editor,
    )

    await assert.rejects(
      deleteArticle(
        article._id,
        users.admin,
      ),
      {
        status: 409,
        message: 'Published articles must be unpublished before deletion',
      },
    )

    await assert.rejects(
      deleteArticle(
        new mongoose.Types.ObjectId(),
        users.admin,
      ),
      {
        status: 404,
        message: 'Not found',
      },
    )

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.status, 'published')
    assert.equal(stored.editHistory.length, 2)

    await unpublishArticle(
      article._id,
      users.admin,
    )

    await deleteArticle(
      article._id,
      users.admin,
    )

    assert.equal(
      await Article.exists({ _id: article._id }),
      null,
    )
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Logs successful deletion without exposing article content', async t => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  const logger = t.mock.method(
    console,
    'info',
    () => {},
  )

  try {
    await deleteArticle(
      article._id,
      users.admin,
    )

    assert.equal(logger.mock.callCount(), 1)

    const entry = JSON.parse(
      logger.mock.calls[0].arguments[0],
    )

    assert.equal(
      entry.event,
      'cms.article.deleted',
    )

    assert.equal(
      entry.adminId,
      String(users.admin),
    )

    assert.equal(
      entry.articleId,
      String(article._id),
    )

    assert.ok(
      Number.isFinite(Date.parse(entry.at)),
    )

    assert.deepEqual(
      Object.keys(entry).sort(),
      ['adminId', 'articleId', 'at', 'event'],
    )

    await assert.rejects(
      deleteArticle(
        article._id,
        users.admin,
      ),
      { status: 404 },
    )

    // Failed deletions must not create success logs.
    assert.equal(logger.mock.callCount(), 1)
  } finally {
    logger.mock.restore()
    await Article.deleteOne({ _id: article._id })
  }
})

test('Concurrent publication and deletion cannot both succeed', async () => {
  const media = await createTestMedia()

  const article = await persistSanitisedDraft(
    validDraftBody({
      image: media._id,
    }),
    users.editor,
  )

  try {
    const [publication, deletion] = await Promise.allSettled([
      publishArticle(
        article._id,
        users.editor,
      ),
      deleteArticle(
        article._id,
        users.admin,
      ),
    ])

    const stored = await Article.findById(
      article._id,
    ).lean()

    if (publication.status === 'fulfilled') {
      assert.equal(deletion.status, 'rejected')
      assert.equal(deletion.reason.status, 409)
      assert.equal(stored.status, 'published')
      assert.equal(stored.editHistory.length, 2)
    } else {
      assert.equal(publication.reason.status, 404)
      assert.equal(deletion.status, 'fulfilled')
      assert.equal(stored, null)
    }

    // Neither operation should delete the media itself.
    assert.ok(await Media.exists({
      _id: media._id,
    }))
  } finally {
    await Article.deleteOne({ _id: article._id })
    await Media.deleteOne({ _id: media._id })
  }
})

test('Concurrent image replacement and article deletion remain consistent', async () => {
  const originalImage = await createTestMedia()
  const replacementImage = await createTestMedia()

  const article = await persistSanitisedDraft(
    validDraftBody({
      image: originalImage._id,
    }),
    users.editor,
  )

  try {
    const [editing, deletion] = await Promise.allSettled([
      updateSanitisedArticle(
        article._id,
        {
          image: replacementImage._id,
        },
        users.editor,
      ),
      deleteArticle(
        article._id,
        users.admin,
      ),
    ])

    const stored = await Article.findById(
      article._id,
    ).lean()

    if (deletion.status === 'fulfilled') {
      assert.equal(stored, null)

      if (editing.status === 'rejected') {
        assert.equal(editing.reason.status, 404)
      }
    } else {
      assert.equal(deletion.reason.status, 409)
      assert.equal(editing.status, 'fulfilled')

      assert.equal(
        String(stored.image),
        String(replacementImage._id),
      )

      assert.equal(stored.editHistory.length, 2)
    }

    assert.ok(await Media.exists({
      _id: originalImage._id,
    }))

    assert.ok(await Media.exists({
      _id: replacementImage._id,
    }))
  } finally {
    await Article.deleteOne({ _id: article._id })

    await Media.deleteMany({
      _id: {
        $in: [
          originalImage._id,
          replacementImage._id,
        ],
      },
    })
  }
})

test('Concurrent image assignment and media deletion cannot create a broken reference', async () => {
  const media = await createTestMedia()

  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    const [assignment, deletion] = await Promise.allSettled([
      updateSanitisedArticle(
        article._id,
        {
          image: media._id,
        },
        users.editor,
      ),
      prepareMediaDeletion(media._id),
    ])

    const stored = await Article.findById(
      article._id,
    ).lean()

    const storedMedia = await Media.findById(
      media._id,
    ).select('+deletionState').lean()

    if (assignment.status === 'fulfilled') {
      assert.equal(deletion.status, 'rejected')
      assert.equal(deletion.reason.status, 409)

      assert.equal(
        String(stored.image),
        String(media._id),
      )

      assert.equal(storedMedia.deletionState, 'active')
      assert.equal(stored.editHistory.length, 2)
    } else {
      assert.equal(assignment.reason.status, 400)
      assert.equal(deletion.status, 'fulfilled')
      assert.equal(stored.image, null)
      assert.equal(storedMedia.deletionState, 'deleting')
      assert.equal(stored.editHistory.length, 1)
    }
  } finally {
    await Article.deleteOne({ _id: article._id })
    await Media.deleteOne({ _id: media._id })
  }
})

function authenticatedWrite(method, path, role) {
  return request(app)[method](path)
    .set('Origin', env.clientOrigins[0])
    .set('Cookie', `accessToken=${tokens[role]}`)
}

test('Admin can unpublish and permanently delete an article through HTTP', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  const path = `${basePath}/${article._id}`

  try {
    await publishArticle(
      article._id,
      users.editor,
    )

    const unpublished = await authenticatedWrite(
      'post',
      `${path}/unpublish`,
      'admin',
    )

    assert.equal(unpublished.status, 200)
    assert.equal(unpublished.body.status, 'unpublished')

    assert.equal(
      unpublished.body.id,
      String(article._id),
    )

    assert.equal(
      unpublished.body.lastEditedBy,
      String(users.admin),
    )

    assert.equal(
      unpublished.body.author.name,
      'Test editor',
    )

    assert.equal(
      unpublished.body.category.slug,
      'technology',
    )

    assert.equal(
      unpublished.body.editHistory.length,
      3,
    )

    assert.equal(
      unpublished.body.editHistory[2].action,
      'unpublished',
    )

    assert.equal(
      unpublished.headers['cache-control'],
      'no-store',
    )

    const hidden = await request(app).get(
      `${publicPath}/${article._id}`,
    )

    assert.equal(hidden.status, 404)

    const deleted = await authenticatedWrite(
      'delete',
      path,
      'admin',
    )

    assert.equal(deleted.status, 204)
    assert.equal(deleted.text, '')

    assert.equal(
      await Article.exists({
        _id: article._id,
      }),
      null,
    )
  } finally {
    await Article.deleteOne({
      _id: article._id,
    })
  }
})

test('Editors and Readers cannot unpublish or delete articles through HTTP', async () => {
  for (const role of ['editor', 'reader']) {
    const unpublished = await authenticatedWrite(
      'post',
      `${basePath}/${articles.published._id}/unpublish`,
      role,
    )

    assert.equal(unpublished.status, 403)

    const deleted = await authenticatedWrite(
      'delete',
      `${basePath}/${articles.draft._id}`,
      role,
    )

    assert.equal(deleted.status, 403)
  }

  const published = await Article.findById(
    articles.published._id,
  ).lean()

  assert.equal(published.status, 'published')

  const draft = await Article.findById(
    articles.draft._id,
  ).lean()

  assert.equal(draft.status, 'draft')
})

test('Unauthenticated and revoked sessions cannot perform CMS deletion operations', async () => {
  const path = `${basePath}/${articles.draft._id}`

  for (const [method, endpoint] of [
    ['post', `${path}/unpublish`],
    ['delete', path],
  ]) {
    const unauthenticated = await request(app)[method](
      endpoint,
    ).set('Origin', env.clientOrigins[0])

    assert.equal(unauthenticated.status, 401)

    const revoked = await authenticatedWrite(
      method,
      endpoint,
      'revoked',
    )

    assert.equal(revoked.status, 401)
  }

  assert.ok(await Article.exists({
    _id: articles.draft._id,
  }))
})

test('CMS write endpoints reject missing and forbidden Origins', async () => {
  for (const [method, path] of [
    [
      'post',
      `${basePath}/${articles.published._id}/unpublish`,
    ],
    [
      'delete',
      `${basePath}/${articles.draft._id}`,
    ],
  ]) {
    const missingOrigin = await request(app)[method](
      path,
    ).set(
      'Cookie',
      `accessToken=${tokens.admin}`,
    )

    assert.equal(missingOrigin.status, 403)

    const forbiddenOrigin = await request(app)[method](
      path,
    ).set(
      'Cookie',
      `accessToken=${tokens.admin}`,
    ).set(
      'Origin',
      'https://untrusted.example.invalid',
    )

    assert.equal(forbiddenOrigin.status, 403)
  }

  const published = await Article.findById(
    articles.published._id,
  ).lean()

  assert.equal(published.status, 'published')

  assert.ok(await Article.exists({
    _id: articles.draft._id,
  }))
})

test('CMS write endpoints return appropriate validation and conflict errors', async () => {
  const missingId = new mongoose.Types.ObjectId()

  for (const [method, suffix] of [
    ['post', '/unpublish'],
    ['delete', ''],
  ]) {
    const invalid = await authenticatedWrite(
      method,
      `${basePath}/invalid-id${suffix}`,
      'admin',
    )

    assert.equal(invalid.status, 400)

    const missing = await authenticatedWrite(
      method,
      `${basePath}/${missingId}${suffix}`,
      'admin',
    )

    assert.equal(missing.status, 404)
  }

  const unpublishDraft = await authenticatedWrite(
    'post',
    `${basePath}/${articles.draft._id}/unpublish`,
    'admin',
  )

  assert.equal(unpublishDraft.status, 409)

  const deletePublished = await authenticatedWrite(
    'delete',
    `${basePath}/${articles.published._id}`,
    'admin',
  )

  assert.equal(deletePublished.status, 409)

  const published = await Article.findById(
    articles.published._id,
  ).lean()

  assert.equal(published.status, 'published')
})

test('Concurrent article deletions produce only one successful deletion and audit log', async t => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  const logger = t.mock.method(
    console,
    'info',
    () => {},
  )

  try {
    const results = await Promise.allSettled([
      deleteArticle(article._id, users.admin),
      deleteArticle(article._id, users.admin),
    ])

    const successful = results.filter(
      result => result.status === 'fulfilled',
    )

    const rejected = results.filter(
      result => result.status === 'rejected',
    )

    assert.equal(successful.length, 1)
    assert.equal(rejected.length, 1)
    assert.equal(rejected[0].reason.status, 404)

    assert.equal(
      await Article.exists({ _id: article._id }),
      null,
    )

    assert.equal(logger.mock.callCount(), 1)
  } finally {
    logger.mock.restore()
    await Article.deleteOne({ _id: article._id })
  }
})

test('Deleting one article preserves an image referenced by another article', async () => {
  const media = await createTestMedia()

  try {
    const firstArticle = await persistSanitisedDraft(
      validDraftBody({ image: media._id }),
      users.editor,
    )

    const secondArticle = await persistSanitisedDraft(
      validDraftBody({ image: media._id }),
      users.editor,
    )

    await deleteArticle(
      firstArticle._id,
      users.admin,
    )

    assert.equal(
      await Article.exists({ _id: firstArticle._id }),
      null,
    )

    const remaining = await Article.findById(
      secondArticle._id,
    ).lean()

    assert.equal(
      String(remaining.image),
      String(media._id),
    )

    assert.ok(await Media.exists({
      _id: media._id,
    }))

    await assert.rejects(
      prepareMediaDeletion(media._id),
      {
        status: 409,
        message: 'Media is referenced by an article',
      },
    )

    await deleteArticle(
      secondArticle._id,
      users.admin,
    )

    await prepareMediaDeletion(media._id)

    const storedMedia = await Media.findById(
      media._id,
    ).select('+deletionState').lean()

    assert.equal(storedMedia.deletionState, 'deleting')
  } finally {
    await Article.deleteMany({ image: media._id })
    await Media.deleteOne({ _id: media._id })
  }
})

test('An article whose image no longer exists can be deleted (T3.24)', async t => {
  const article = await Article.create(
    buildDraftArticle(
      validDraftBody({
        image: new mongoose.Types.ObjectId(),
      }),
      users.editor,
    ),
  )

  const logger = t.mock.method(
    console,
    'info',
    () => {},
  )

  try {
    await deleteArticle(article._id, users.admin)

    assert.equal(
      await Article.exists({ _id: article._id }),
      null,
    )
    assert.equal(logger.mock.callCount(), 1)
  } finally {
    logger.mock.restore()
    await Article.deleteOne({ _id: article._id })
  }
})

test('Editor can create a sanitised draft through HTTP', async () => {
  const response = await authenticatedWrite(
    'post',
    basePath,
    'editor',
  ).send(validDraftBody({
    content: '<p onclick="alert(1)">Safe <strong>content</strong></p><script>alert(1)</script>',
  }))

  assert.equal(response.status, 201)

  try {
    assert.equal(response.body.status, 'draft')
    assert.equal(response.body.publishedAt, null)
    assert.equal(response.body.content, '<p>Safe <strong>content</strong></p>')
    assert.equal(response.body.author.name, 'Test editor')
    assert.equal(response.body.category.slug, 'technology')
    assert.equal(response.body.editHistory.length, 1)
    assert.equal(response.body.editHistory[0].action, 'created')
    assert.equal(response.headers['cache-control'], 'no-store')

    const stored = await Article.findById(
      response.body.id,
    ).lean()

    assert.equal(stored.content, response.body.content)

    const hidden = await request(app).get(
      `${publicPath}/${response.body.id}`,
    )

    assert.equal(hidden.status, 404)
  } finally {
    await Article.deleteOne({ _id: response.body.id })
  }
})

test('Admin can edit an article through HTTP without changing its author', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    const response = await authenticatedWrite(
      'patch',
      `${basePath}/${article._id}`,
      'admin',
    ).send({
      title: 'Updated CMS article',
      content: '<p>Updated <em>content</em></p><iframe src="https://example.invalid"></iframe>',
    })

    assert.equal(response.status, 200)
    assert.equal(response.body.title, 'Updated CMS article')
    assert.equal(response.body.content, '<p>Updated <em>content</em></p>')
    assert.equal(response.body.status, 'draft')
    assert.equal(response.body.author.id, String(users.editor))
    assert.equal(response.body.lastEditedBy, String(users.admin))
    assert.equal(response.body.editHistory.length, 2)
    assert.equal(response.body.editHistory[1].action, 'edited')

    assert.deepEqual(
      response.body.editHistory[1].fields.sort(),
      ['content', 'title'],
    )

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.content, response.body.content)
    assert.equal(String(stored.author), String(users.editor))
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('CMS creation and editing reject empty sanitised content', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    const countBefore = await Article.countDocuments()

    for (const content of [
      '<script>alert(1)</script>',
      '<p><br></p>',
      '<p>&nbsp;</p>',
      '<p>\u200B</p>',
    ]) {
      const created = await authenticatedWrite(
        'post',
        basePath,
        'editor',
      ).send(validDraftBody({ content }))

      assert.equal(created.status, 400)

      const updated = await authenticatedWrite(
        'patch',
        `${basePath}/${article._id}`,
        'editor',
      ).send({ content })

      assert.equal(updated.status, 400)
    }

    assert.equal(
      await Article.countDocuments(),
      countBefore,
    )

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.content, article.content)
    assert.equal(stored.editHistory.length, 1)
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('CMS creation and editing enforce authentication roles and Origin protection', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    const countBefore = await Article.countDocuments()

    for (const [method, path, body] of [
      ['post', basePath, validDraftBody()],
      ['patch', `${basePath}/${article._id}`, {
        title: 'Unauthorised update',
      }],
    ]) {
      const reader = await authenticatedWrite(
        method,
        path,
        'reader',
      ).send(body)

      assert.equal(reader.status, 403)

      const revoked = await authenticatedWrite(
        method,
        path,
        'revoked',
      ).send(body)

      assert.equal(revoked.status, 401)

      const unauthenticated = await request(app)[method](path)
        .set('Origin', env.clientOrigins[0])
        .send(body)

      assert.equal(unauthenticated.status, 401)

      const missingOrigin = await request(app)[method](path)
        .set('Cookie', `accessToken=${tokens.editor}`)
        .send(body)

      assert.equal(missingOrigin.status, 403)

      const forbiddenOrigin = await request(app)[method](path)
        .set('Cookie', `accessToken=${tokens.editor}`)
        .set('Origin', 'https://untrusted.example.invalid')
        .send(body)

      assert.equal(forbiddenOrigin.status, 403)
    }

    assert.equal(
      await Article.countDocuments(),
      countBefore,
    )

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.title, article.title)
    assert.equal(stored.editHistory.length, 1)
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('CMS write endpoints reject invalid references and protected fields', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    const countBefore = await Article.countDocuments()
    const missingId = String(new mongoose.Types.ObjectId())

    for (const overrides of [
      { status: 'published' },
      { author: String(users.admin) },
      { editHistory: [] },
      { category: missingId },
      { image: missingId },
    ]) {
      const created = await authenticatedWrite(
        'post',
        basePath,
        'admin',
      ).send(validDraftBody(overrides))

      assert.equal(created.status, 400)

      const updated = await authenticatedWrite(
        'patch',
        `${basePath}/${article._id}`,
        'admin',
      ).send(overrides)

      assert.equal(updated.status, 400)
    }

    const invalid = await authenticatedWrite(
      'patch',
      `${basePath}/invalid-id`,
      'editor',
    ).send({ title: 'Updated title' })

    assert.equal(invalid.status, 400)

    const missing = await authenticatedWrite(
      'patch',
      `${basePath}/${missingId}`,
      'editor',
    ).send({ title: 'Updated title' })

    assert.equal(missing.status, 404)

    assert.equal(
      await Article.countDocuments(),
      countBefore,
    )

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.status, 'draft')
    assert.equal(stored.editHistory.length, 1)
    assert.equal(String(stored.author), String(users.editor))
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Editor can publish a draft through HTTP', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  try {
    const response = await authenticatedWrite(
      'post',
      `${basePath}/${article._id}/publish`,
      'editor',
    )

    assert.equal(response.status, 200)
    assert.equal(response.body.status, 'published')
    assert.ok(response.body.publishedAt)
    assert.equal(response.body.scheduledFor, null)
    assert.equal(response.body.lastEditedBy, String(users.editor))
    assert.equal(response.body.editHistory.length, 2)
    assert.equal(response.body.editHistory[1].action, 'published')
    assert.equal(response.headers['cache-control'], 'no-store')

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.status, 'published')

    const visible = await request(app).get(
      `${publicPath}/${article._id}`,
    )

    assert.equal(visible.status, 200)
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Publication sanitises legacy content and rejects empty unsafe content', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody({
      content: '<p onclick="alert(1)">Safe content</p><script>alert(1)</script>',
    }),
    users.editor,
  )

  const unsafe = await persistSanitisedDraft(
    validDraftBody({
      content: '<script>alert(1)</script>',
    }),
    users.editor,
  )

  try {
    const published = await authenticatedWrite(
      'post',
      `${basePath}/${article._id}/publish`,
      'admin',
    )

    assert.equal(published.status, 200)
    assert.equal(published.body.content, '<p>Safe content</p>')

    assert.ok(
      published.body.editHistory[1].fields.includes('content'),
    )

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.status, 'published')
    assert.equal(stored.content, '<p>Safe content</p>')

    const rejected = await authenticatedWrite(
      'post',
      `${basePath}/${unsafe._id}/publish`,
      'editor',
    )

    assert.equal(rejected.status, 400)

    const unchanged = await Article.findById(
      unsafe._id,
    ).lean()

    assert.equal(unchanged.status, 'draft')
    assert.equal(unchanged.publishedAt, null)
    assert.equal(unchanged.content, unsafe.content)
    assert.equal(unchanged.editHistory.length, 1)

    const hidden = await request(app).get(
      `${publicPath}/${unsafe._id}`,
    )

    assert.equal(hidden.status, 404)
  } finally {
    await Article.deleteMany({
      _id: { $in: [article._id, unsafe._id] },
    })
  }
})

test('Publication enforces authentication roles and Origin protection', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  const path = `${basePath}/${article._id}/publish`

  try {
    const reader = await authenticatedWrite(
      'post',
      path,
      'reader',
    )

    assert.equal(reader.status, 403)

    const revoked = await authenticatedWrite(
      'post',
      path,
      'revoked',
    )

    assert.equal(revoked.status, 401)

    const unauthenticated = await request(app)
      .post(path)
      .set('Origin', env.clientOrigins[0])

    assert.equal(unauthenticated.status, 401)

    const missingOrigin = await request(app)
      .post(path)
      .set('Cookie', `accessToken=${tokens.editor}`)

    assert.equal(missingOrigin.status, 403)

    const forbiddenOrigin = await request(app)
      .post(path)
      .set('Cookie', `accessToken=${tokens.editor}`)
      .set('Origin', 'https://untrusted.example.invalid')

    assert.equal(forbiddenOrigin.status, 403)

    const stored = await Article.findById(
      article._id,
    ).lean()

    assert.equal(stored.status, 'draft')
    assert.equal(stored.publishedAt, null)
    assert.equal(stored.editHistory.length, 1)
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})

test('Publication rejects invalid transitions and supports republication through HTTP', async () => {
  const article = await persistSanitisedDraft(
    validDraftBody(),
    users.editor,
  )

  const path = `${basePath}/${article._id}/publish`

  try {
    const invalid = await authenticatedWrite(
      'post',
      `${basePath}/invalid-id/publish`,
      'editor',
    )

    assert.equal(invalid.status, 400)

    const missingId = String(new mongoose.Types.ObjectId())

    const missing = await authenticatedWrite(
      'post',
      `${basePath}/${missingId}/publish`,
      'editor',
    )

    assert.equal(missing.status, 404)

    const first = await authenticatedWrite(
      'post',
      path,
      'editor',
    )

    assert.equal(first.status, 200)

    const duplicate = await authenticatedWrite(
      'post',
      path,
      'editor',
    )

    assert.equal(duplicate.status, 409)

    const unpublished = await authenticatedWrite(
      'post',
      `${basePath}/${article._id}/unpublish`,
      'admin',
    )

    assert.equal(unpublished.status, 200)
    assert.equal(unpublished.body.status, 'unpublished')

    const republished = await authenticatedWrite(
      'post',
      path,
      'admin',
    )

    assert.equal(republished.status, 200)
    assert.equal(republished.body.status, 'published')

    assert.deepEqual(
      republished.body.editHistory.map(entry => entry.action),
      ['created', 'published', 'unpublished', 'published'],
    )
  } finally {
    await Article.deleteOne({ _id: article._id })
  }
})


test('T2.19 cross-editor audit and stored content through public API', async () => {
  const secondEditor = new mongoose.Types.ObjectId()
  await User.collection.insertOne({
    _id: secondEditor,
    name: 'Second test editor',
    email: 'second-editor@example.invalid',
    passwordHash: 'unused-test-fixture',
    role: 'editor',
    createdAt: new Date(),
    updatedAt: new Date(),
  })
  let articleId
  try {
    tokens.secondEditor = await createSession(secondEditor)
    const created = await authenticatedWrite('post', basePath, 'editor')
      .send(validDraftBody())
    assert.equal(created.status, 201)
    articleId = created.body.id
    const path = `${basePath}/${articleId}`
    const edited = await authenticatedWrite('patch', path, 'secondEditor')
      .send({ content: '<p onclick="testMarker()">Safe <strong>content</strong></p><script>testMarker()</script>' })
    assert.equal(edited.status, 200)
    const expected = '<p>Safe <strong>content</strong></p>'
    const stored = await Article.findById(articleId).lean()
    assert.equal(stored.content, expected)
    assert.equal(String(stored.author), String(users.editor))
    assert.equal(String(stored.lastEditedBy), String(secondEditor))
    assert.equal(stored.editHistory.length, 2)
    assert.equal(stored.editHistory[1].action, 'edited')
    assert.equal(String(stored.editHistory[1].user), String(secondEditor))
    assert.ok(Number.isFinite(stored.editHistory[1].at.getTime()))
    const preview = await authenticatedGet(path, 'secondEditor')
    assert.equal(preview.status, 200)
    assert.equal(preview.body.content, expected)
    const published = await authenticatedWrite('post', `${path}/publish`, 'secondEditor')
    assert.equal(published.status, 200)
    const visible = await request(app).get(`${publicPath}/${articleId}`)
    assert.equal(visible.status, 200)
    assert.equal(visible.body.content, expected)
    assert.equal(Object.hasOwn(visible.body, 'editHistory'), false)
    assert.equal(Object.hasOwn(visible.body, 'lastEditedBy'), false)
  } finally {
    if (articleId) await Article.deleteOne({ _id: articleId })
    await RefreshSession.deleteMany({ userId: secondEditor })
    await User.deleteOne({ _id: secondEditor })
    delete tokens.secondEditor
  }
})
