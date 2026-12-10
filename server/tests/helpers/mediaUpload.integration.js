const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const mongoose = require('mongoose')
const request = require('supertest')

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
