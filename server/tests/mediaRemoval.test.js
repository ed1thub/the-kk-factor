const Media = require('../src/models/Media')
const storage = require('../src/services/blobStorage')
const deletion = require('../src/services/mediaDeletion')

const {
  removeMedia,
} = require('../src/services/mediaRemoval')

const mediaId = '507f1f77bcf86cd799439013'
const blobName = 'test-media-blob'

function makeError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

beforeEach(() => {
  jest.spyOn(deletion, 'prepareMediaDeletion')
    .mockResolvedValue({
      id: mediaId,
      blobName,
    })

  jest.spyOn(storage, 'deleteBlob')
    .mockResolvedValue(true)

  jest.spyOn(Media, 'deleteOne')
    .mockResolvedValue({
      acknowledged: true,
      deletedCount: 1,
    })

  jest.spyOn(Media, 'exists')
    .mockResolvedValue(null)
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('Media removal service (T2.12)', () => {
  test('removes the blob and protected metadata', async () => {
    await expect(
      removeMedia(mediaId),
    ).resolves.toBeUndefined()

    expect(deletion.prepareMediaDeletion)
      .toHaveBeenCalledWith(mediaId)

    expect(storage.deleteBlob)
      .toHaveBeenCalledWith(blobName)

    expect(Media.deleteOne)
      .toHaveBeenCalledWith({
        _id: mediaId,
        blobName,
        deletionState: 'deleting',
      })

    expect(Media.exists)
      .not.toHaveBeenCalled()

    const preparationOrder =
      deletion.prepareMediaDeletion.mock.invocationCallOrder[0]

    const storageOrder =
      storage.deleteBlob.mock.invocationCallOrder[0]

    const cleanupOrder =
      Media.deleteOne.mock.invocationCallOrder[0]

    expect(preparationOrder).toBeLessThan(storageOrder)
    expect(storageOrder).toBeLessThan(cleanupOrder)
  })

  test('cleans up metadata when the blob is already absent', async () => {
    storage.deleteBlob.mockResolvedValue(false)

    await expect(
      removeMedia(mediaId),
    ).resolves.toBeUndefined()

    expect(Media.deleteOne)
      .toHaveBeenCalledTimes(1)
  })

  test.each([
    [400, 'Invalid media ID'],
    [404, 'Not found'],
    [409, 'Media is referenced by an article'],
    [409, 'Media is referenced by a music track'],
  ])('preserves preparation error %i: %s', async (status, message) => {
    deletion.prepareMediaDeletion.mockRejectedValue(
      makeError(status, message),
    )

    await expect(
      removeMedia(mediaId),
    ).rejects.toMatchObject({
      status,
      message,
    })

    expect(storage.deleteBlob)
      .not.toHaveBeenCalled()

    expect(Media.deleteOne)
      .not.toHaveBeenCalled()
  })

  test('sanitises unexpected database preparation errors', async () => {
    deletion.prepareMediaDeletion.mockRejectedValue(
      new Error('Internal database failure'),
    )

    await expect(
      removeMedia(mediaId),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Unable to prepare media deletion',
    })

    expect(storage.deleteBlob)
      .not.toHaveBeenCalled()

    expect(Media.deleteOne)
      .not.toHaveBeenCalled()
  })

  test('preserves metadata when blob removal fails', async () => {
    storage.deleteBlob.mockRejectedValue(
      new Error('Internal storage failure'),
    )

    await expect(
      removeMedia(mediaId),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Unable to remove media file',
    })

    expect(Media.deleteOne)
      .not.toHaveBeenCalled()
  })

  test('reports recoverable metadata cleanup failures', async () => {
    Media.deleteOne.mockRejectedValue(
      new Error('Internal database failure'),
    )

    await expect(
      removeMedia(mediaId),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Unable to remove media metadata',
    })

    expect(storage.deleteBlob)
      .toHaveBeenCalledWith(blobName)
  })

  test('accepts metadata already removed by another request', async () => {
    Media.deleteOne.mockResolvedValue({
      acknowledged: true,
      deletedCount: 0,
    })

    Media.exists.mockResolvedValue(null)

    await expect(
      removeMedia(mediaId),
    ).resolves.toBeUndefined()

    expect(Media.exists)
      .toHaveBeenCalledWith({
        _id: mediaId,
      })
  })

  test('rejects cleanup when unmatched metadata still exists', async () => {
    Media.deleteOne.mockResolvedValue({
      acknowledged: true,
      deletedCount: 0,
    })

    Media.exists.mockResolvedValue({
      _id: mediaId,
    })

    await expect(
      removeMedia(mediaId),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Unable to remove media metadata',
    })
  })
})
