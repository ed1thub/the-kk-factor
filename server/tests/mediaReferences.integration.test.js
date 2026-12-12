const mongoose = require('mongoose')
const os = require('node:os')
const { randomUUID } = require('node:crypto')

const Media = require('../src/models/Media')
const Article = require('../src/models/Article')

const {
  withMediaReference,
} = require('../src/services/mediaReferences')

const {
  prepareMediaDeletion,
} = require('../src/services/mediaDeletion')

const integration =
  process.env.RUN_MEDIA_REFERENCE_INTEGRATION === '1'
    ? describe
    : describe.skip

const databaseName =
  'kkfactor_reference_test_' +
  randomUUID().replaceAll('-', '')

async function createMedia(kind = 'image') {
  return Media.create({
    blobName: randomUUID(),
    originalName: kind === 'image'
      ? 'test.png'
      : 'test.mp3',
    kind,
    contentType: kind === 'image'
      ? 'image/png'
      : 'audio/mpeg',
    sizeBytes: 1024,
    uploadedBy: new mongoose.Types.ObjectId(),
  })
}

async function createArticle(mediaId, session) {
  const [article] = await Article.create(
    [{
      title: 'Integration test article',
      summary: 'Media reference testing',
      content: '<p>Test article</p>',
      image: mediaId,
      category: new mongoose.Types.ObjectId(),
      author: new mongoose.Types.ObjectId(),
      status: 'draft',
    }],
    { session },
  )

  return article
}

function readMedia(mediaId) {
  return Media.findById(mediaId)
    .select('+deletionState +referenceVersion')
    .lean()
}

integration('Media reference transactions (T2.12)', () => {
    beforeAll(async () => {
    await mongoose.connect(
      `mongodb://127.0.0.1:27018/${databaseName}?replicaSet=kkfactor-rs&directConnection=true`,
      {
        serverSelectionTimeoutMS: 5000,
        runtimeAdapters: {
          os,
        },
      },
    )

    await Media.init()
    await Article.init()

    await mongoose.connection.createCollection('tracks')
  }, 15000)

  afterAll(async () => {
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
  }, 15000)

  test('commits a protected reference transaction', async () => {
    const media = await createMedia()

    const article = await withMediaReference(
      media._id,
      'image',
      session => createArticle(media._id, session),
    )

    expect(String(article.image))
      .toBe(String(media._id))

    const stored = await readMedia(media._id)

    expect(stored.referenceVersion).toBe(1)
    expect(stored.deletionState).toBe('active')
  })

  test('rolls back the reference guard on failure', async () => {
    const media = await createMedia()

    await expect(
      withMediaReference(
        media._id,
        'image',
        async () => {
          throw new Error('Simulated failure')
        },
      ),
    ).rejects.toThrow('Simulated failure')

    const stored = await readMedia(media._id)

    expect(stored.referenceVersion).toBe(0)
  })

  test('marks unused media as deleting', async () => {
    const media = await createMedia()

    const result = await prepareMediaDeletion(media._id)

    expect(result.id).toBe(String(media._id))
    expect(result.blobName).toBe(media.blobName)

    const stored = await readMedia(media._id)

    expect(stored.deletionState).toBe('deleting')
    expect(stored.referenceVersion).toBe(1)
  })

  test('allows interrupted deletion preparation to be retried', async () => {
    const media = await createMedia()

    await prepareMediaDeletion(media._id)
    await prepareMediaDeletion(media._id)

    const stored = await readMedia(media._id)

    expect(stored.deletionState).toBe('deleting')
    expect(stored.referenceVersion).toBe(2)
  })

  test('protects media referenced by a draft article', async () => {
    const media = await createMedia()

    await withMediaReference(
      media._id,
      'image',
      session => createArticle(media._id, session),
    )

    await expect(
      prepareMediaDeletion(media._id),
    ).rejects.toMatchObject({
      status: 409,
      message: 'Media is referenced by an article',
    })

    const stored = await readMedia(media._id)

    expect(stored.deletionState).toBe('active')
    expect(stored.referenceVersion).toBe(1)
  })

  test('protects media referenced by a music track', async () => {
    const media = await createMedia('audio')

    await withMediaReference(
      media._id,
      'audio',
      async (session) => {
        await Media.db.collection('tracks').insertOne(
          {
            title: 'Synthetic test track',
            audio: media._id,
          },
          { session },
        )
      },
    )

    await expect(
      prepareMediaDeletion(media._id),
    ).rejects.toMatchObject({
      status: 409,
      message: 'Media is referenced by a music track',
    })

    const stored = await readMedia(media._id)

    expect(stored.deletionState).toBe('active')
  })

  test('rejects new references after deletion preparation', async () => {
    const media = await createMedia()

    await prepareMediaDeletion(media._id)

    await expect(
      withMediaReference(
        media._id,
        'image',
        session => createArticle(media._id, session),
      ),
    ).rejects.toMatchObject({
      status: 400,
    })

    expect(
      await Article.countDocuments({ image: media._id }),
    ).toBe(0)
  })

  test('rejects missing media', async () => {
    await expect(
      prepareMediaDeletion(new mongoose.Types.ObjectId()),
    ).rejects.toMatchObject({
      status: 404,
    })
  })

  test('rejects invalid media IDs', async () => {
    await expect(
      prepareMediaDeletion('invalid-id'),
    ).rejects.toMatchObject({
      status: 400,
    })
  })

  test('prevents broken references during concurrent operations', async () => {
    // Repeat with separate media records to exercise
    // competing reference and deletion transactions.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const media = await createMedia()

      const [reference, deletion] = await Promise.allSettled([
        withMediaReference(
          media._id,
          'image',
          session => createArticle(media._id, session),
        ),
        prepareMediaDeletion(media._id),
      ])

      const stored = await readMedia(media._id)

      const references = await Article.countDocuments({
        image: media._id,
      })


      const referenceWon = reference.status === 'fulfilled'

      const actual = {
        referenceStatus: reference.status,
        referenceError: reference.reason?.status ?? null,
        deletionStatus: deletion.status,
        deletionError: deletion.reason?.status ?? null,
        deletionState: stored.deletionState,
        references,
      }

      const expected = referenceWon
        ? {
            referenceStatus: 'fulfilled',
            referenceError: null,
            deletionStatus: 'rejected',
            deletionError: 409,
            deletionState: 'active',
            references: 1,
          }
        : {
            referenceStatus: 'rejected',
            referenceError: 400,
            deletionStatus: 'fulfilled',
            deletionError: null,
            deletionState: 'deleting',
            references: 0,
          }

      expect(actual).toEqual(expected)

    }
  }, 60000)
})
