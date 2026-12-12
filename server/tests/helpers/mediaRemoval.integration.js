const assert = require('node:assert/strict')
const { randomUUID, randomBytes } = require('node:crypto')

const suffix = randomUUID().replaceAll('-', '')
const databaseName = `kkfactor_removal_test_${suffix}`
const containerName = `media-removal-${suffix}`

process.env.NODE_ENV = 'test'
process.env.MONGODB_URI =
  `mongodb://127.0.0.1:27018/${databaseName}?replicaSet=kkfactor-rs&directConnection=true`

process.env.AZURE_STORAGE_MODE = 'azurite'
process.env.AZURE_STORAGE_CONTAINER = containerName
process.env.JWT_ACCESS_SECRET = randomBytes(64).toString('hex')
process.env.JWT_REFRESH_SECRET = randomBytes(64).toString('hex')

const mongoose = require('mongoose')

const {
  BlobServiceClient,
} = require('@azure/storage-blob')

const Media = require('../../src/models/Media')
const Article = require('../../src/models/Article')
const storage = require('../../src/services/blobStorage')

const {
  removeMedia,
} = require('../../src/services/mediaRemoval')

const {
  withMediaReference,
} = require('../../src/services/mediaReferences')

const blobService = BlobServiceClient.fromConnectionString(
  'UseDevelopmentStorage=true',
)

const container = blobService.getContainerClient(containerName)

const pngBuffer = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFzQAAAAASUVORK5CYII=',
  'base64',
)

async function createFixture() {
  const blobName = await storage.uploadBlob(
    pngBuffer,
    'image/png',
  )

  return Media.create({
    blobName,
    originalName: 'removal-test.png',
    kind: 'image',
    contentType: 'image/png',
    sizeBytes: pngBuffer.length,
    uploadedBy: new mongoose.Types.ObjectId(),
  })
}

async function readMedia(id) {
  return Media.findById(id)
    .select('+deletionState +referenceVersion')
    .lean()
}

async function blobExists(media) {
  return container
    .getBlobClient(media.blobName)
    .exists()
}

async function assertRemoved(media) {
  assert.equal(await Media.exists({
    _id: media._id,
  }), null)

  assert.equal(await blobExists(media), false)
}

async function run() {
  let containerCreated = false

  try {
    await mongoose.connect(
      process.env.MONGODB_URI,
      {
        serverSelectionTimeoutMS: 5000,
      },
    )

    await Media.init()
    await Article.init()
    await mongoose.connection.createCollection('tracks')

    console.log('PASS: Isolated replica set database connected')

    await container.create()
    containerCreated = true

    console.log('PASS: Private removal test container created')

    // Test 1: Successful removal.
    const unused = await createFixture()

    assert.equal(await blobExists(unused), true)

    await removeMedia(unused._id)
    await assertRemoved(unused)

    console.log('PASS: Unused media and blob removed')

    // Test 2: Referenced media must be preserved.
    const referenced = await createFixture()

    await withMediaReference(
      referenced._id,
      'image',
      async (session) => {
        await Article.create(
          [{
            title: 'Removal integration article',
            summary: 'Reference protection test',
            content: '<p>Integration test</p>',
            image: referenced._id,
            category: new mongoose.Types.ObjectId(),
            author: new mongoose.Types.ObjectId(),
            status: 'draft',
          }],
          { session },
        )
      },
    )

    await assert.rejects(
      removeMedia(referenced._id),
      { status: 409 },
    )

    assert.equal(await blobExists(referenced), true)

    const protectedMedia = await readMedia(referenced._id)

    assert.equal(
      protectedMedia.deletionState,
      'active',
    )

    console.log('PASS: Referenced media and blob preserved')

    // Test 3: Blob already absent.
    const missingBlob = await createFixture()

    await storage.deleteBlob(missingBlob.blobName)

    assert.equal(await blobExists(missingBlob), false)

    await removeMedia(missingBlob._id)
    await assertRemoved(missingBlob)

    console.log('PASS: Missing blob metadata cleaned up')

    // Test 4: Simulated storage failure.
    const storageFailure = await createFixture()
    const originalDeleteBlob = storage.deleteBlob

    try {
      storage.deleteBlob = async () => {
        throw new Error('Simulated storage failure')
      }

      await assert.rejects(
        removeMedia(storageFailure._id),
        {
          status: 503,
          message: 'Unable to remove media file',
        },
      )
    } finally {
      storage.deleteBlob = originalDeleteBlob
    }

    const pendingStorage = await readMedia(
      storageFailure._id,
    )

    assert.equal(
      pendingStorage.deletionState,
      'deleting',
    )

    assert.equal(
      await blobExists(storageFailure),
      true,
    )

    console.log('PASS: Storage failure preserves recoverable metadata')

    await removeMedia(storageFailure._id)
    await assertRemoved(storageFailure)

    console.log('PASS: Storage failure retry completed')

    // Test 5: Blob removed but metadata cleanup fails.
    const metadataFailure = await createFixture()
    const originalDeleteOne = Media.deleteOne

    try {
      Media.deleteOne = async () => {
        throw new Error('Simulated metadata cleanup failure')
      }

      await assert.rejects(
        removeMedia(metadataFailure._id),
        {
          status: 503,
          message: 'Unable to remove media metadata',
        },
      )
    } finally {
      Media.deleteOne = originalDeleteOne
    }

    const pendingMetadata = await readMedia(
      metadataFailure._id,
    )

    assert.equal(
      pendingMetadata.deletionState,
      'deleting',
    )

    assert.equal(
      await blobExists(metadataFailure),
      false,
    )

    console.log('PASS: Metadata failure preserves deletion state')

    await removeMedia(metadataFailure._id)
    await assertRemoved(metadataFailure)

    console.log('PASS: Metadata cleanup retry completed')

    // Test 6: Repeated deletion after successful removal.
    await assert.rejects(
      removeMedia(unused._id),
      { status: 404 },
    )

    console.log('PASS: Previously removed media returns 404')
  } finally {
    try {
      if (containerCreated) {
        await container.deleteIfExists()
      }
    } finally {
      try {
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
  console.log('Media removal integration passed')
}

run().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
