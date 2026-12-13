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

test('Admin can preview a draft without publishing it', async () => {
  const response = await authenticatedGet(
    `${basePath}/${articles.draft._id}/preview`,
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
    `${basePath}/${articles.draft._id}/preview`,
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
    `${basePath}/${articles.draft._id}/preview`,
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
