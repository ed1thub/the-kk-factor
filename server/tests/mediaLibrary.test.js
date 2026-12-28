const request = require('supertest')
const crypto = require('node:crypto')

const app = require('../src/app')
const env = require('../src/config/env')

const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const Media = require('../src/models/Media')
const storage = require('../src/services/blobStorage')

const {
  generateAccessToken,
} = require('../src/utils/tokens')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'
const mediaId = '507f1f77bcf86cd799439013'

const endpoint = '/api/media'
const signedUrl = 'https://example.invalid/media/test?sp=r'
const expectedActiveFilter = {
  $or: [
    { deletionState: 'active' },
    { deletionState: { $exists: false } },
  ],
}

function makeMedia(overrides = {}) {
  return {
    _id: mediaId,
    blobName: 'test-blob-001',
    originalName: 'news-image.png',
    kind: 'image',
    contentType: 'image/png',
    sizeBytes: 102400,
    altText: 'Example news image',
    uploadedBy: userId,
    createdAt: new Date('2026-12-10T00:00:00.000Z'),
    updatedAt: new Date('2026-12-10T00:00:00.000Z'),
    ...overrides,
  }
}

// Simulate the existing Mongoose query chain.
function fakeQuery(result) {
  const calls = {}

  const query = {
    calls,

    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject)
    },
  }

  for (const method of ['select', 'sort', 'skip', 'limit', 'lean']) {
    query[method] = jest.fn((value) => {
      calls[method] = value
      return query
    })
  }

  return query
}

function authenticatedGet(url = endpoint) {
  const token = generateAccessToken(userId, sessionId)

  return request(app)
    .get(url)
    .set('Cookie', `accessToken=${token}`)
}

function storageError() {
  const error = new Error('Media storage is unavailable')
  error.status = 503
  return error
}

beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists')
    .mockResolvedValue({ _id: sessionId })

  jest.spyOn(User, 'findById')
    .mockResolvedValue({
      _id: userId,
      role: 'editor',
    })

  jest.spyOn(Media, 'find')
    .mockReturnValue(fakeQuery([makeMedia()]))

  jest.spyOn(Media, 'countDocuments')
    .mockImplementation(async ({ kind }) => (kind.$eq === 'image' ? 1 : 0))

  jest.spyOn(Media, 'findOne')
    .mockReturnValue(fakeQuery(makeMedia()))

  jest.spyOn(storage, 'generateReadUrl')
    .mockResolvedValue(signedUrl)

  jest.spyOn(console, 'error')
    .mockImplementation(() => undefined)
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('GET /api/media (T2.12)', () => {
  test.each(['admin', 'editor'])(
    'allows an authenticated %s to list media',
    async (role) => {
      User.findById.mockResolvedValue({
        _id: userId,
        role,
      })

      const query = fakeQuery([makeMedia()])

      Media.find.mockReturnValue(query)

      const response = await authenticatedGet()

      expect(response.status).toBe(200)

      expect(response.headers['cache-control'])
        .toBe('no-store')

      expect(response.body.media).toHaveLength(1)

      expect(response.body.media[0]).toMatchObject({
        id: mediaId,
        originalName: 'news-image.png',
        kind: 'image',
        contentType: 'image/png',
        sizeBytes: 102400,
        uploadedBy: userId,
        url: signedUrl,
      })

      expect(response.body.media[0])
        .not.toHaveProperty('blobName')

      expect(response.body.pagination).toEqual({
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
      })

      expect(Media.find)
        .toHaveBeenCalledWith({})

      expect(Media.countDocuments.mock.calls)
        .toEqual([[{ kind: { $eq: 'image' } }], [{ kind: { $eq: 'audio' } }]])

      expect(response.body.counts).toEqual({ image: 1, audio: 0 })

      expect(query.calls.sort).toEqual({
        createdAt: -1,
        _id: -1,
      })

      expect(query.calls.skip).toBe(0)
      expect(query.calls.limit).toBe(10)

      expect(storage.generateReadUrl)
        .toHaveBeenCalledWith('test-blob-001')
    },
  )

  test('filters, searches and paginates media', async () => {
    const query = fakeQuery([makeMedia()])

    Media.find.mockReturnValue(query)
    Media.countDocuments.mockImplementation(async ({ kind }) => (kind.$eq === 'image' ? 25 : 4))

    const response = await authenticatedGet()
      .query({
        kind: 'image',
        search: 'news.*',
        page: 3,
        limit: 5,
      })

    expect(response.status).toBe(200)

    // Special regex characters must be treated literally.
     const expectedFilter = {
      kind: { $eq: 'image' },
      originalName: {
        $regex: 'news\\.\\*',
        $options: 'i',
      },
    }

    expect(Media.find)
      .toHaveBeenCalledWith(expectedFilter)

    expect(Media.countDocuments)
      .toHaveBeenCalledWith(expectedFilter)

    // The other kind is counted with the same search, for its tab (T3.24).
    expect(Media.countDocuments)
      .toHaveBeenCalledWith({ ...expectedFilter, kind: { $eq: 'audio' } })
    expect(response.body.counts).toEqual({ image: 25, audio: 4 })

    expect(query.calls.skip).toBe(10)
    expect(query.calls.limit).toBe(5)

    expect(response.body.pagination).toEqual({
      page: 3,
      limit: 5,
      total: 25,
      totalPages: 5,
    })
  })

  test('returns an empty list when no media matches', async () => {
    Media.find.mockReturnValue(fakeQuery([]))
    Media.countDocuments.mockResolvedValue(0)

    const response = await authenticatedGet()

    expect(response.status).toBe(200)

    expect(response.body).toEqual({
      media: [],
      counts: { image: 0, audio: 0 },
      pagination: {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 0,
      },
    })

    expect(storage.generateReadUrl)
      .not.toHaveBeenCalled()
  })

  test.each([
    ['invalid kind', '?kind=video'],
    ['duplicate kind', '?kind=image&kind=audio'],
    ['zero page', '?page=0'],
    ['oversized page', '?page=1001'],
    ['duplicate page', '?page=1&page=2'],
    ['oversized limit', '?limit=51'],
    ['fractional limit', '?limit=1.5'],
    ['oversized search', `?search=${'a'.repeat(101)}`],
    ['unknown parameter', '?unexpected=value'],
    ['duplicate search', '?search=one&search=two'],
  ])('rejects %s', async (_description, query) => {
    const response = await authenticatedGet(
      `${endpoint}${query}`,
    )

    expect(response.status).toBe(400)

    expect(Media.find)
      .not.toHaveBeenCalled()

    expect(storage.generateReadUrl)
      .not.toHaveBeenCalled()
  })

  test('handles storage failures while listing media', async () => {
    storage.generateReadUrl.mockRejectedValue(
      storageError(),
    )

    const response = await authenticatedGet()

    expect(response.status).toBe(503)

    expect(response.body.error)
      .toBe('Media storage is unavailable')
  })
})

describe('Media Library access protection (T2.12)', () => {
  test.each([
    endpoint,
    `${endpoint}/${mediaId}`,
  ])('rejects unauthenticated access to %s', async (url) => {
    const response = await request(app).get(url)

    expect(response.status).toBe(401)

    expect(Media.find).not.toHaveBeenCalled()
    expect(Media.findOne).not.toHaveBeenCalled()
  })

  test.each([
    endpoint,
    `${endpoint}/${mediaId}`,
  ])('rejects Reader access to %s', async (url) => {
    User.findById.mockResolvedValue({
      _id: userId,
      role: 'reader',
    })

    const response = await authenticatedGet(url)

    expect(response.status).toBe(403)

    expect(Media.find).not.toHaveBeenCalled()
    expect(Media.findOne).not.toHaveBeenCalled()
  })
})

describe('GET /api/media/:id (T2.12)', () => {
  test('returns media details with a fresh signed URL', async () => {
    const response = await authenticatedGet(
      `${endpoint}/${mediaId}`,
    )

    expect(response.status).toBe(200)

    expect(response.headers['cache-control'])
      .toBe('no-store')

    expect(response.body).toMatchObject({
      id: mediaId,
      originalName: 'news-image.png',
      kind: 'image',
      contentType: 'image/png',
      url: signedUrl,
    })

    expect(response.body)
      .not.toHaveProperty('blobName')

    expect(Media.findOne)
      .toHaveBeenCalledWith({
        _id: { $eq: mediaId },
    ...expectedActiveFilter,
    })

    expect(storage.generateReadUrl)
      .toHaveBeenCalledWith('test-blob-001')
  })

  test('rejects invalid media IDs', async () => {
    const response = await authenticatedGet(
      `${endpoint}/invalid-id`,
    )

    expect(response.status).toBe(400)

    expect(Media.findOne)
      .not.toHaveBeenCalled()
  })

  test('returns 404 for missing media', async () => {
    Media.findOne.mockReturnValue(fakeQuery(null))

    const response = await authenticatedGet(
      `${endpoint}/${mediaId}`,
    )

    expect(response.status).toBe(404)

    expect(storage.generateReadUrl)
      .not.toHaveBeenCalled()
  })

  test('handles signed URL generation failures', async () => {
    storage.generateReadUrl.mockRejectedValue(
      storageError(),
    )

    const response = await authenticatedGet(
      `${endpoint}/${mediaId}`,
    )

    expect(response.status).toBe(503)

    expect(response.body.error)
      .toBe('Media storage is unavailable')
  })
})

describe('Media lifecycle protection (T2.12)', () => {
  test('lists a file whose deletion did not finish, so it can be deleted again (T1.20)', async () => {
    const query = fakeQuery([
      makeMedia({ deletionState: 'deleting' }),
      makeMedia({ deletionState: 'active' }),
      makeMedia(),
    ])
    Media.find.mockReturnValue(query)

    const response = await authenticatedGet()

    expect(query.calls.select).toBe('+deletionState')
    expect(response.body.media.map((item) => item.deleting)).toEqual([true, false, false])
  })

  test('lists and counts every file', async () => {
    const response = await authenticatedGet()

    expect(response.status).toBe(200)

    expect(Media.find)
      .toHaveBeenCalledWith({})

    expect(response.body.pagination.total).toBe(1)
  })

  test('returns active media without exposing lifecycle fields', async () => {
    Media.findOne.mockReturnValue(
      fakeQuery(makeMedia({
        deletionState: 'active',
        referenceVersion: 5,
      })),
    )

    const response = await authenticatedGet(
      `${endpoint}/${mediaId}`,
    )

    expect(response.status).toBe(200)
    expect(response.body.id).toBe(mediaId)

    expect(response.body)
      .not.toHaveProperty('deletionState')

    expect(response.body)
      .not.toHaveProperty('referenceVersion')
  })

  test('supports legacy media without lifecycle fields', async () => {
    Media.findOne.mockReturnValue(
      fakeQuery(makeMedia()),
    )

    const response = await authenticatedGet(
      `${endpoint}/${mediaId}`,
    )

    expect(response.status).toBe(200)

    expect(Media.findOne)
      .toHaveBeenCalledWith({
        _id: { $eq: mediaId },
        ...expectedActiveFilter,
      })

    expect(response.body.url).toBe(signedUrl)
  })

  test('does not generate a signed URL for excluded media', async () => {
    // Simulate the database excluding a deleting record.
    Media.findOne.mockReturnValue(fakeQuery(null))

    const response = await authenticatedGet(
      `${endpoint}/${mediaId}`,
    )

    expect(response.status).toBe(404)

    expect(Media.findOne)
      .toHaveBeenCalledWith({
        _id: { $eq: mediaId },
        ...expectedActiveFilter,
      })

    expect(storage.generateReadUrl)
      .not.toHaveBeenCalled()
  })

  test('does not generate signed URLs when no active media remains', async () => {
    Media.find.mockReturnValue(fakeQuery([]))
    Media.countDocuments.mockResolvedValue(0)

    const response = await authenticatedGet()

    expect(response.status).toBe(200)
    expect(response.body.media).toEqual([])

    expect(response.body.pagination.total).toBe(0)

    expect(Media.find)
      .toHaveBeenCalledWith({})

    expect(storage.generateReadUrl)
      .not.toHaveBeenCalled()
  })
})
