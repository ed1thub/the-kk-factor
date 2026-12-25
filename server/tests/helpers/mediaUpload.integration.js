const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const mongoose = require('mongoose')
const request = require('supertest')
const Article = require('../../src/models/Article')
const Category = require('../../src/models/Category')

const {
  BlobServiceClient,
} = require('@azure/storage-blob')

// Unique, isolated resources for every test run.
const suffix = crypto.randomUUID().replaceAll('-', '')
const databaseName = `kkfactor_media_test_${suffix}`
const containerName = `media-test-${suffix}`

// Use local services only. Never load staging credentials.
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: `mongodb://127.0.0.1:27017/${databaseName}`,
  CLIENT_ORIGIN: 'http://localhost:5173',
  JWT_ACCESS_SECRET: crypto.randomBytes(64).toString('hex'),
  JWT_REFRESH_SECRET: crypto.randomBytes(64).toString('hex'),
  AZURE_STORAGE_MODE: 'azurite',
  AZURE_STORAGE_ACCOUNT_NAME: '',
  AZURE_STORAGE_CONTAINER: containerName,
})

const app = require('../../src/app')
const env = require('../../src/config/env')

const User = require('../../src/models/User')
const RefreshSession = require('../../src/models/RefreshSession')
const Media = require('../../src/models/Media')

const {
  generateAccessToken,
} = require('../../src/utils/tokens')

const pngBuffer = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX2QAAAAASUVORK5CYII=',
  'base64',
)

const service = BlobServiceClient.fromConnectionString(
  'UseDevelopmentStorage=true',
)

const container = service.getContainerClient(containerName)

let containerCreated = false
let stage = 'Initialisation'

function uploadRequest(token, buffer = pngBuffer) {
  return request(app)
    .post('/api/media')
    .set('Origin', 'http://localhost:5173')
    .set('Cookie', `accessToken=${token}`)
    .field('kind', 'image')
    .field('altText', 'Integration test image')
    .attach('file', buffer, {
      filename: 'integration-image.png',
      contentType: 'image/png',
    })
}

async function run() {
  try {
    stage = 'MongoDB connection'

    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 5000,
    })

    console.log('PASS: Connected to isolated MongoDB database')

    stage = 'Private storage container'

    const created = await container.createIfNotExists()

    containerCreated = created.succeeded

    assert.equal(containerCreated, true)

    const properties = await container.getProperties()

    assert.equal(properties.blobPublicAccess, undefined)

    console.log('PASS: Private test container created')

    stage = 'Create test user'

    const user = await User.create({
      name: 'Media Integration Editor',
      email: `media-${suffix}@example.invalid`,
      passwordHash: await User.hashPassword(
        crypto.randomBytes(24).toString('hex'),
      ),
      role: 'editor',
    })

    stage = 'Create authentication session'

    const session = await RefreshSession.create({
      userId: user._id,
      tokenHash: crypto.randomBytes(32).toString('hex'),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    })

    const token = generateAccessToken(
      String(user._id),
      String(session._id),
    )

    console.log('PASS: Real user and active session created')

    stage = 'Authenticated media upload'

    const response = await uploadRequest(token)

    assert.equal(response.status, 201)
    assert.equal(response.headers['cache-control'], 'no-store')
    assert.equal(response.body.kind, 'image')
    assert.equal(response.body.contentType, 'image/png')
    assert.equal(response.body.sizeBytes, pngBuffer.length)
    assert.equal(response.body.uploadedBy, String(user._id))

    assert.equal(
      Object.hasOwn(response.body, 'blobName'),
      false,
    )

    console.log('PASS: Authenticated media upload returned HTTP 201')

    stage = 'Metadata persistence'

    const media = await Media.findById(
      response.body.id,
    ).lean()

    assert(media)
    assert.equal(media.originalName, 'integration-image.png')
    assert.equal(media.kind, 'image')
    assert.equal(media.contentType, 'image/png')
    assert.equal(media.sizeBytes, pngBuffer.length)
    assert.equal(String(media.uploadedBy), String(user._id))

    console.log('PASS: Media metadata persisted in MongoDB')

    stage = 'Blob existence'

    const blob = container.getBlobClient(media.blobName)

    assert.equal(await blob.exists(), true)

    console.log('PASS: Actual image stored in Blob Storage')

    stage = 'SAS URL validation'

    const url = new URL(response.body.url)

    assert.equal(url.protocol, 'http:')
    assert(['127.0.0.1', 'localhost'].includes(url.hostname))
    assert.equal(url.port, '10000')
    assert.equal(url.searchParams.get('sp'), 'r')

    const remaining =
      Date.parse(url.searchParams.get('se')) - Date.now()

    assert(remaining > 0 && remaining <= 15 * 60 * 1000)

    console.log('PASS: Read-only SAS URL with limited expiry')

    stage = 'Signed file retrieval'

    const downloaded = await fetch(url)

    assert.equal(downloaded.status, 200)

    const bytes = Buffer.from(
      await downloaded.arrayBuffer(),
    )

    assert.deepEqual(bytes, pngBuffer)

    console.log('PASS: Signed URL returned original image bytes')

    stage = 'Anonymous access protection'

    const unsignedUrl = new URL(url)
    unsignedUrl.search = ''

    const anonymous = await fetch(unsignedUrl)

    assert([403, 404].includes(anonymous.status))

    console.log('PASS: Anonymous blob access rejected')

    stage = 'Media Library listing'

    function getMediaRequest(path = '/api/media') {
      return request(app)
        .get(path)
        .set('Cookie', `accessToken=${token}`)
    }

    const listing = await getMediaRequest()

    assert.equal(listing.status, 200)
    assert.equal(listing.headers['cache-control'], 'no-store')
    assert.equal(listing.body.media.length, 1)

    assert.equal(
      listing.body.media[0].id,
      String(media._id),
    )

    assert.deepEqual(listing.body.pagination, {
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
    })

    assert.equal(
      Object.hasOwn(listing.body.media[0], 'blobName'),
      false,
    )

    console.log('PASS: Media Library returned stored media')

    stage = 'Media type filtering'

    const images = await getMediaRequest()
      .query({ kind: 'image' })

    assert.equal(images.status, 200)
    assert.equal(images.body.media.length, 1)

    const audio = await getMediaRequest()
      .query({ kind: 'audio' })

    assert.equal(audio.status, 200)
    assert.equal(audio.body.media.length, 0)

    console.log('PASS: Media type filtering works')

    stage = 'Filename searching'

    const search = await getMediaRequest()
      .query({ search: 'INTEGRATION-IMAGE' })

    assert.equal(search.status, 200)
    assert.equal(search.body.media.length, 1)

    const unmatched = await getMediaRequest()
      .query({ search: 'nonexistent-file' })

    assert.equal(unmatched.status, 200)
    assert.equal(unmatched.body.media.length, 0)

    console.log('PASS: Case-insensitive filename search works')

    stage = 'Literal search protection'

    const regexSearch = await getMediaRequest()
      .query({ search: '.*' })

    assert.equal(regexSearch.status, 200)
    assert.equal(regexSearch.body.media.length, 0)

    console.log('PASS: Regex characters treated as literal text')

    stage = 'Media pagination'

    const secondPage = await getMediaRequest()
      .query({ page: 2, limit: 1 })

    assert.equal(secondPage.status, 200)
    assert.equal(secondPage.body.media.length, 0)

    assert.deepEqual(secondPage.body.pagination, {
      page: 2,
      limit: 1,
      total: 1,
      totalPages: 1,
    })

    console.log('PASS: Media pagination works')

    stage = 'Media detail retrieval'

    const detail = await getMediaRequest(
      `/api/media/${media._id}`,
    )

    assert.equal(detail.status, 200)
    assert.equal(detail.headers['cache-control'], 'no-store')
    assert.equal(detail.body.id, String(media._id))
    assert.equal(detail.body.kind, 'image')

    assert.equal(
      Object.hasOwn(detail.body, 'blobName'),
      false,
    )

    console.log('PASS: Individual media details returned')

    stage = 'Media detail signed URL'

    const detailUrl = new URL(detail.body.url)

    assert.equal(detailUrl.protocol, 'http:')
    assert(['127.0.0.1', 'localhost'].includes(detailUrl.hostname))
    assert.equal(detailUrl.port, '10000')
    assert.equal(detailUrl.searchParams.get('sp'), 'r')

    const detailDownload = await fetch(detailUrl)

    assert.equal(detailDownload.status, 200)

    const detailBytes = Buffer.from(
      await detailDownload.arrayBuffer(),
    )

    assert.deepEqual(detailBytes, pngBuffer)

    console.log('PASS: Media detail SAS URL returned original file')

    stage = 'Invalid and missing media IDs'

    const invalidId = await getMediaRequest(
      '/api/media/invalid-id',
    )

    assert.equal(invalidId.status, 400)

    const missingId = new mongoose.Types.ObjectId()

    const missingMedia = await getMediaRequest(
      `/api/media/${missingId}`,
    )

    assert.equal(missingMedia.status, 404)

    console.log('PASS: Invalid and missing media IDs handled')

    stage = 'Media lifecycle filtering'

    await Media.updateOne(
      { _id: media._id },
      {
        $set: {
          deletionState: 'deleting',
        },
      },
    )

    const deletingListing = await getMediaRequest()

    assert.equal(deletingListing.status, 200)
    assert.deepEqual(
      deletingListing.body.media.map((item) => item.deleting),
      [true],
    )

    assert.deepEqual(deletingListing.body.pagination, {
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
    })

    console.log('PASS: Unfinished deletion listed and marked (T1.20)')

    stage = 'Deleting media detail protection'

    const deletingDetail = await getMediaRequest(
      `/api/media/${media._id}`,
    )

    assert.equal(deletingDetail.status, 404)

    assert.equal(
      Object.hasOwn(deletingDetail.body, 'url'),
      false,
    )

    console.log('PASS: Deleting media detail rejected')

    stage = 'Unfinished deletion in search'

    const deletingSearch = await getMediaRequest()
      .query({
        kind: 'image',
        search: 'integration-image',
      })

    assert.equal(deletingSearch.status, 200)
    assert.equal(deletingSearch.body.media[0].deleting, true)
    assert.equal(deletingSearch.body.pagination.total, 1)

    console.log('PASS: Unfinished deletion found by search')

    stage = 'Legacy media compatibility'

    // Simulate media uploaded before lifecycle fields
    // were introduced.
    await Media.collection.updateOne(
      { _id: media._id },
      {
        $unset: {
          deletionState: '',
          referenceVersion: '',
        },
      },
    )

    const legacyListing = await getMediaRequest()

    assert.equal(legacyListing.status, 200)
    assert.equal(legacyListing.body.media.length, 1)
    assert.equal(legacyListing.body.pagination.total, 1)

    assert.equal(
      legacyListing.body.media[0].id,
      String(media._id),
    )

    const legacyDetail = await getMediaRequest(
      `/api/media/${media._id}`,
    )

    assert.equal(legacyDetail.status, 200)
    assert.equal(legacyDetail.body.id, String(media._id))

    assert.equal(
      Object.hasOwn(legacyDetail.body, 'deletionState'),
      false,
    )

    assert.equal(
      Object.hasOwn(legacyDetail.body, 'referenceVersion'),
      false,
    )

    console.log('PASS: Legacy media remains accessible')

    stage = 'Restore active media state'

    await Media.updateOne(
      { _id: media._id },
      {
        $set: {
          deletionState: 'active',
          referenceVersion: 0,
        },
      },
    )

    const restoredListing = await getMediaRequest()

    assert.equal(restoredListing.status, 200)
    assert.equal(restoredListing.body.media.length, 1)

    const restoredDetail = await getMediaRequest(
      `/api/media/${media._id}`,
    )

    assert.equal(restoredDetail.status, 200)

    const restoredDownload = await fetch(
      restoredDetail.body.url,
    )

    assert.equal(restoredDownload.status, 200)

    assert.deepEqual(
      Buffer.from(await restoredDownload.arrayBuffer()),
      pngBuffer,
    )

    console.log('PASS: Active media and original file preserved')

    stage = 'Create article image fixtures'

    const articleCategory = await Category.create({
      name: 'Integration News',
      slug: 'integration-news',
      sortOrder: 1,
    })

    const articleFixture = {
      title: 'Integration test news article',
      summary: 'Testing private article images',
      content: '<p>Integration test content</p>',
      image: media._id,
      category: articleCategory._id,
      author: media.uploadedBy,
    }

    const publishedArticle = await Article.create({
      ...articleFixture,
      status: 'published',
      publishedAt: new Date(),
    })

    const draftArticle = await Article.create({
      ...articleFixture,
      title: 'Private draft article',
      status: 'draft',
    })

    console.log('PASS: Article image fixtures created')

    stage = 'Public article image retrieval'

    const publicArticlePath =
      `/api/articles/${publishedArticle._id}`

    const articleDetail = await request(app)
      .get(publicArticlePath)

    assert.equal(articleDetail.status, 200)

    assert.equal(
      articleDetail.headers['cache-control'],
      'no-store',
    )

    assert.equal(
      articleDetail.body.id,
      String(publishedArticle._id),
    )

    assert.equal(
      typeof articleDetail.body.imageUrl,
      'string',
    )

    const articleImageUrl = new URL(
      articleDetail.body.imageUrl,
    )

    assert.equal(
      articleImageUrl.searchParams.get('sp'),
      'r',
    )

    console.log('PASS: Published article returned signed image URL')

    stage = 'Download published article image'

    const articleImageDownload = await fetch(
      articleImageUrl,
    )

    assert.equal(articleImageDownload.status, 200)

    assert.deepEqual(
      Buffer.from(
        await articleImageDownload.arrayBuffer(),
      ),
      pngBuffer,
    )

    console.log('PASS: Published article image bytes verified')

    stage = 'Article listing with images'

    const articleListing = await request(app)
      .get('/api/articles')
      .query({
        category: 'integration-news',
      })

    assert.equal(articleListing.status, 200)

    assert.equal(
      articleListing.headers['cache-control'],
      'no-store',
    )

    assert.equal(
      articleListing.body.articles.length,
      1,
    )

    assert.equal(
      articleListing.body.pagination.total,
      1,
    )

    assert.equal(
      articleListing.body.articles[0].id,
      String(publishedArticle._id),
    )

    assert.equal(
      typeof articleListing.body.articles[0].imageUrl,
      'string',
    )

    console.log('PASS: Public article listing contains signed image')

    stage = 'Draft article image protection'

    const draftResponse = await request(app)
      .get(`/api/articles/${draftArticle._id}`)

    assert.equal(draftResponse.status, 404)

    assert.equal(
      Object.hasOwn(draftResponse.body, 'imageUrl'),
      false,
    )

    console.log('PASS: Draft article and image reference protected')

    stage = 'Deleting article image protection'

    // Test-only lifecycle mutation in the isolated database.
    await Media.collection.updateOne(
      { _id: media._id },
      {
        $set: {
          deletionState: 'deleting',
        },
      },
    )

    const deletingArticleImage = await request(app)
      .get(publicArticlePath)

    assert.equal(deletingArticleImage.status, 200)

    assert.equal(
      deletingArticleImage.body.imageUrl,
      null,
    )

    assert.equal(
      deletingArticleImage.body.content,
      articleFixture.content,
    )

    console.log('PASS: Deleting image excluded without hiding article')

    stage = 'Legacy article image compatibility'

    await Media.collection.updateOne(
      { _id: media._id },
      {
        $unset: {
          deletionState: '',
          referenceVersion: '',
        },
      },
    )

    const legacyArticleImage = await request(app)
      .get(publicArticlePath)

    assert.equal(legacyArticleImage.status, 200)

    assert.equal(
      typeof legacyArticleImage.body.imageUrl,
      'string',
    )

    console.log('PASS: Legacy article image remains accessible')

    stage = 'Incorrect media kind protection'

    await Media.collection.updateOne(
      { _id: media._id },
      {
        $set: {
          deletionState: 'active',
          referenceVersion: 0,
          kind: 'audio',
        },
      },
    )

    const wrongKindArticle = await request(app)
      .get(publicArticlePath)

    assert.equal(wrongKindArticle.status, 200)
    assert.equal(wrongKindArticle.body.imageUrl, null)

    console.log('PASS: Audio media excluded from article images')

    stage = 'Missing article image protection'

    await Article.updateOne(
      { _id: publishedArticle._id },
      {
        $set: {
          image: new mongoose.Types.ObjectId(),
        },
      },
    )

    const missingArticleImage = await request(app)
      .get(publicArticlePath)

    assert.equal(missingArticleImage.status, 200)
    assert.equal(missingArticleImage.body.imageUrl, null)

    console.log('PASS: Missing image does not break article')

    stage = 'Restore article image fixtures'

    await Media.collection.updateOne(
      { _id: media._id },
      {
        $set: {
          kind: 'image',
          deletionState: 'active',
          referenceVersion: 0,
        },
      },
    )

    await Article.updateOne(
      { _id: publishedArticle._id },
      {
        $set: {
          image: media._id,
        },
      },
    )

    const restoredArticleImage = await request(app)
      .get(publicArticlePath)

    assert.equal(restoredArticleImage.status, 200)

    assert.equal(
      typeof restoredArticleImage.body.imageUrl,
      'string',
    )

    console.log('PASS: Article image restored successfully')

    stage = 'Reject fake image'

    const fake = await uploadRequest(
      token,
      Buffer.from('This is not an image'),
    )

    assert.equal(fake.status, 415)

    console.log('PASS: Real binary detection rejected fake image')

    stage = 'Reader access protection'

    await User.updateOne(
      { _id: user._id },
      { $set: { role: 'reader' } },
    )

    const forbidden = await uploadRequest(token)

    assert.equal(forbidden.status, 403)

    console.log('PASS: Reader upload rejected')

    stage = 'Revoked session protection'

    await User.updateOne(
      { _id: user._id },
      { $set: { role: 'editor' } },
    )

    await RefreshSession.updateOne(
      { _id: session._id },
      { $set: { revokedAt: new Date() } },
    )

    const revoked = await uploadRequest(token)

    assert.equal(revoked.status, 401)

    console.log('PASS: Revoked session rejected')

    stage = 'Verify rejected requests created no records'

    assert.equal(await Media.countDocuments(), 1)

    let blobCount = 0

    for await (const entry of container.listBlobsFlat()) {
      if (entry.name) blobCount += 1
    }

    assert.equal(blobCount, 1)

    console.log('PASS: Rejected uploads created no additional files')
  } finally {
    try {
      if (containerCreated) {
        await container.deleteIfExists()
      }
    } finally {
      try {
        // Never drop any database except this generated test database.
        if (
          mongoose.connection.readyState === 1 &&
          mongoose.connection.name === databaseName
        ) {
          await mongoose.connection.dropDatabase()
        }
      } finally {
        await mongoose.disconnect()
      }
    }
  }

  console.log('PASS: Temporary test resources cleaned up')
  console.log('Media integration passed')
}

run().catch(error => {
  // Avoid printing credentials or signed URLs.
  console.error('Integration failed at:', stage, error.name)
  process.exitCode = 1
})
