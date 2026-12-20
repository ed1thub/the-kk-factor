const { randomUUID } = require('node:crypto')
const { BlobServiceClient } = require('@azure/storage-blob')

function storageFor(overrides = {}) {
  let storage

  jest.isolateModules(() => {
    const env = require('../src/config/env')

    Object.assign(env, {
      azureStorageMode: 'disabled',
      azureStorageAccountName: '',
      azureStorageContainer: 'media',
      mediaSasExpiryMinutes: 15,
      isProduction: false,
      ...overrides,
    })

    storage = require('../src/services/blobStorage')
  })

  return storage
}

describe('Blob Storage configuration (T2.12)', () => {
  test('rejects uploads when storage is disabled', async () => {
    const storage = storageFor()

    await expect(
      storage.uploadBlob(Buffer.from('test'), 'image/png'),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Media storage is unavailable',
    })
  })

  test('rejects signed URL generation when storage is disabled', async () => {
    const storage = storageFor()

    await expect(
      storage.generateReadUrl('test-blob'),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Media storage is unavailable',
    })
  })

  test('rejects deletion when storage is disabled', async () => {
    const storage = storageFor()

    await expect(
      storage.deleteBlob('test-blob'),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Media storage is unavailable',
    })
  })

  test('rejects invalid Azure account configuration', async () => {
    const storage = storageFor({
      azureStorageMode: 'azure',
      azureStorageAccountName: '',
    })

    await expect(
      storage.generateReadUrl('test-blob'),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Media storage is unavailable',
    })
  })

  test('prevents Azurite mode in production', async () => {
    const storage = storageFor({
      azureStorageMode: 'azurite',
      isProduction: true,
    })

    await expect(
      storage.generateReadUrl('test-blob'),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Media storage is unavailable',
    })
  })
})

const describeAzurite = process.env.RUN_MEDIA_INTEGRATION === '1'
  ? describe
  : describe.skip

describeAzurite('Azurite integration (T2.12)', () => {
  // Own container, so the test also passes on an empty Azurite (T2.17).
  const containerName = `blob-test-${randomUUID()}`
  const container = BlobServiceClient
    .fromConnectionString('UseDevelopmentStorage=true')
    .getContainerClient(containerName)

  beforeAll(() => container.create())
  afterAll(() => container.deleteIfExists())

  test('uploads, reads and deletes a private blob', async () => {
    const storage = storageFor({
      azureStorageMode: 'azurite',
      azureStorageContainer: containerName,
    })
  const buffer = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX2QAAAAASUVORK5CYII=',
    'base64',
  )

  const blobName = await storage.uploadBlob(buffer, 'image/png')

  try {
    expect(blobName).toMatch(
      /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,
    )

    const url = new URL(await storage.generateReadUrl(blobName))

    expect(url.searchParams.get('sp')).toBe('r')

    const remaining =
      Date.parse(url.searchParams.get('se')) - Date.now()

    expect(remaining).toBeGreaterThan(0)
    expect(remaining).toBeLessThanOrEqual(15 * 60 * 1000)

    // Unsigned requests must not access private files.
    const unsignedUrl = new URL(url)
    unsignedUrl.search = ''

    const anonymous = await fetch(unsignedUrl)

    expect([403, 404]).toContain(anonymous.status)

    // Signed requests must return the original file.
    const response = await fetch(url)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')

    const downloaded = Buffer.from(await response.arrayBuffer())

    expect(downloaded).toEqual(buffer)

    // Byte-range requests are important for music player seeking.
    const partial = await fetch(url, {
      headers: {
        Range: 'bytes=0-7',
      },
    })

    expect(partial.status).toBe(206)

    const partialBuffer = Buffer.from(await partial.arrayBuffer())

    expect(partialBuffer).toEqual(buffer.subarray(0, 8))
  } finally {
    await storage.deleteBlob(blobName)
  }

     expect(await storage.deleteBlob(blobName)).toBe(false)
  }, 30000)
})