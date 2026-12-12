const request = require('supertest')
const crypto = require('node:crypto')

// Use the real validation logic with a deterministic binary detector.
// Actual file-type detection is tested separately in mediaValidation.test.js.
jest.mock('../src/middleware/validateMedia', () => {
  const actual = jest.requireActual(
    '../src/middleware/validateMedia',
  )

  return {
    ...actual,

    async validateMedia(req, res, next) {
      try {
        req.mediaUpload = await actual.validateMediaFile(
          req.file,
          req.body || {},
          async (buffer) => {
            const png = Buffer.from(
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX2QAAAAASUVORK5CYII=',
              'base64',
            )

            return buffer.equals(png)
              ? { ext: 'png', mime: 'image/png' }
              : undefined
          },
        )

        return next()
      } catch (error) {
        return next(error)
      }
    },
  }
})

const app = require('../src/app')
const env = require('../src/config/env')

const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const Media = require('../src/models/Media')

const storage = require('../src/services/blobStorage')

const {
  generateAccessToken,
} = require('../src/utils/tokens')

const {
  MAX_AUDIO_BYTES,
} = require('../src/middleware/validateMedia')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'
const mediaId = '507f1f77bcf86cd799439013'

const origin = 'http://localhost:5173'
const endpoint = '/api/media'

const blobName = 'test-blob-001'
const signedUrl = 'https://example.invalid/media/test?sp=r'

const pngBuffer = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX2QAAAAASUVORK5CYII=',
  'base64',
)

function storageError() {
  const error = new Error('Media storage is unavailable')
  error.status = 503
  return error
}

function authenticatedRequest() {
  const token = generateAccessToken(userId, sessionId)

  return request(app)
    .post(endpoint)
    .set('Cookie', `accessToken=${token}`)
}

function uploadRequest(requestOrigin = origin) {
  const req = authenticatedRequest()

  if (requestOrigin !== null) {
    req.set('Origin', requestOrigin)
  }

  return req
    .field('kind', 'image')
    .field('altText', 'Example news image')
    .attach('file', pngBuffer, {
      filename: 'news-image.png',
      contentType: 'image/png',
    })
}

beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists')
    .mockResolvedValue({ _id: sessionId })

  jest.spyOn(User, 'findById')
    .mockResolvedValue({
      _id: userId,
      role: 'editor',
    })

  jest.spyOn(storage, 'uploadBlob')
    .mockResolvedValue(blobName)

  jest.spyOn(storage, 'generateReadUrl')
    .mockResolvedValue(signedUrl)

  jest.spyOn(storage, 'deleteBlob')
    .mockResolvedValue(true)

  jest.spyOn(Media, 'exists')
    .mockResolvedValue(null)

  jest.spyOn(Media, 'create')
    .mockImplementation(async (data) => ({
      ...data,
      _id: mediaId,
      createdAt: new Date('2026-12-10T00:00:00.000Z'),
      updatedAt: new Date('2026-12-10T00:00:00.000Z'),
    }))

  // Suppress expected error logs during failure tests.
  jest.spyOn(console, 'error')
    .mockImplementation(() => undefined)

  jest.spyOn(console, 'warn')
    .mockImplementation(() => undefined)
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('POST /api/media (T2.12)', () => {
  test.each(['admin', 'editor'])(
    'allows an authenticated %s to upload media',
    async (role) => {
      User.findById.mockResolvedValue({
        _id: userId,
        role,
      })

      const response = await uploadRequest()

      expect(response.status).toBe(201)

      expect(response.headers['cache-control'])
        .toBe('no-store')

      expect(response.body).toMatchObject({
        id: mediaId,
        originalName: 'news-image.png',
        kind: 'image',
        contentType: 'image/png',
        sizeBytes: pngBuffer.length,
        altText: 'Example news image',
        uploadedBy: userId,
        url: signedUrl,
      })

      expect(response.body)
        .not.toHaveProperty('blobName')

      expect(storage.uploadBlob)
        .toHaveBeenCalledWith(pngBuffer, 'image/png')

      expect(storage.generateReadUrl)
        .toHaveBeenCalledWith(blobName)

      expect(Media.create).toHaveBeenCalledWith({
        blobName,
        originalName: 'news-image.png',
        kind: 'image',
        contentType: 'image/png',
        sizeBytes: pngBuffer.length,
        altText: 'Example news image',
        uploadedBy: userId,
      })

      expect(storage.deleteBlob)
        .not.toHaveBeenCalled()
    },
  )

  test('rejects unauthenticated uploads', async () => {
    const response = await request(app)
      .post(endpoint)
      .set('Origin', origin)
      .attach('file', pngBuffer, 'image.png')

    expect(response.status).toBe(401)

    expect(storage.uploadBlob)
      .not.toHaveBeenCalled()
  })

  test('rejects revoked authentication sessions', async () => {
    RefreshSession.exists.mockResolvedValue(null)

    const response = await uploadRequest()

    expect(response.status).toBe(401)

    expect(response.body.error)
      .toBe('Session has ended')

    expect(storage.uploadBlob)
      .not.toHaveBeenCalled()
  })

  test('rejects Reader uploads', async () => {
    User.findById.mockResolvedValue({
      _id: userId,
      role: 'reader',
    })

    const response = await uploadRequest()

    expect(response.status).toBe(403)

    expect(storage.uploadBlob)
      .not.toHaveBeenCalled()
  })

  test.each([
    'https://untrusted.example.invalid',
    null,
  ])('rejects forbidden or missing origin %s', async (value) => {
    const response = await uploadRequest(value)

    expect(response.status).toBe(403)

    expect(response.body.error)
      .toBe('Forbidden origin')

    expect(storage.uploadBlob)
      .not.toHaveBeenCalled()
  })

  test('rejects non-multipart requests', async () => {
    const response = await authenticatedRequest()
      .set('Origin', origin)
      .send({ file: 'invalid' })

    expect(response.status).toBe(415)

    expect(storage.uploadBlob)
      .not.toHaveBeenCalled()
  })

  test('rejects missing files', async () => {
    const response = await authenticatedRequest()
      .set('Origin', origin)
      .field('kind', 'image')

    expect(response.status).toBe(400)

    expect(storage.uploadBlob)
      .not.toHaveBeenCalled()
  })

  test('rejects fake image content', async () => {
    const response = await authenticatedRequest()
      .set('Origin', origin)
      .attach('file', Buffer.from('not an image'), {
        filename: 'fake.png',
        contentType: 'image/png',
      })

    expect(response.status).toBe(415)

    expect(storage.uploadBlob)
      .not.toHaveBeenCalled()

    expect(Media.create)
      .not.toHaveBeenCalled()
  })

  test('rejects oversized uploads', async () => {
    const response = await authenticatedRequest()
      .set('Origin', origin)
      .attach('file', Buffer.alloc(MAX_AUDIO_BYTES + 1), {
        filename: 'large.mp3',
        contentType: 'audio/mpeg',
      })

    expect(response.status).toBe(413)

    expect(storage.uploadBlob)
      .not.toHaveBeenCalled()
  })

  test('handles Blob Storage upload failures', async () => {
    storage.uploadBlob.mockRejectedValue(storageError())

    const response = await uploadRequest()

    expect(response.status).toBe(503)

    expect(Media.create)
      .not.toHaveBeenCalled()

    expect(storage.generateReadUrl)
      .not.toHaveBeenCalled()
  })

  test('cleans up a blob when SAS generation fails', async () => {
    storage.generateReadUrl.mockRejectedValue(storageError())

    const response = await uploadRequest()

    expect(response.status).toBe(503)

    expect(storage.deleteBlob)
      .toHaveBeenCalledWith(blobName)

    expect(Media.create)
      .not.toHaveBeenCalled()
  })

  test('cleans up when metadata persistence fails', async () => {
    Media.create.mockRejectedValue(
      new Error('Database unavailable'),
    )

    Media.exists.mockResolvedValue(null)

    const response = await uploadRequest()

    expect(response.status).toBe(503)

    expect(response.body.error)
      .toBe('Unable to save media metadata')

    expect(Media.exists)
      .toHaveBeenCalledWith({ blobName })

    expect(storage.deleteBlob)
      .toHaveBeenCalledWith(blobName)
  })

  test('preserves blobs when metadata was persisted', async () => {
    Media.create.mockRejectedValue(
      new Error('Database response interrupted'),
    )

    Media.exists.mockResolvedValue({
      _id: mediaId,
    })

    const response = await uploadRequest()

    expect(response.status).toBe(503)

    expect(storage.deleteBlob)
      .not.toHaveBeenCalled()
  })

  test('preserves blobs if persistence cannot be confirmed', async () => {
    Media.create.mockRejectedValue(
      new Error('Database unavailable'),
    )

    Media.exists.mockRejectedValue(
      new Error('Database unavailable'),
    )

    const response = await uploadRequest()

    expect(response.status).toBe(503)

    expect(storage.deleteBlob)
      .not.toHaveBeenCalled()

    expect(console.warn)
      .toHaveBeenCalled()
  })

  test('handles cleanup failures without exposing internal details', async () => {
    storage.generateReadUrl.mockRejectedValue(storageError())

    storage.deleteBlob.mockRejectedValue(
      new Error('Internal storage error'),
    )

    const response = await uploadRequest()

    expect(response.status).toBe(503)

    expect(response.body.error)
      .toBe('Media storage is unavailable')

    expect(storage.deleteBlob)
      .toHaveBeenCalledWith(blobName)

    expect(console.warn)
      .toHaveBeenCalled()

    expect(Media.create)
      .not.toHaveBeenCalled()
  })
})
