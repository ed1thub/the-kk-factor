const mongoose = require('mongoose')
const Media = require('../src/models/Media')

function validMedia(overrides = {}) {
  return {
    blobName: 'test-media-001.mp3',
    originalName: 'demo-track.mp3',
    kind: 'audio',
    contentType: 'audio/mpeg',
    sizeBytes: 102400,
    uploadedBy: new mongoose.Types.ObjectId(),
    ...overrides,
  }
}

describe('Media model (T2.12)', () => {
  test('registers the Media model', () => {
    expect(Media.modelName).toBe('Media')
  })

  test('accepts valid audio metadata', async () => {
    const media = new Media(validMedia())

    await expect(media.validate()).resolves.toBeUndefined()
  })

  test('accepts valid image metadata', async () => {
    const media = new Media(validMedia({
      blobName: 'test-image-001.jpg',
      originalName: 'news-image.jpg',
      kind: 'image',
      contentType: 'image/jpeg',
      altText: 'Example news image',
    }))

    await expect(media.validate()).resolves.toBeUndefined()
  })

  test.each([
    'blobName',
    'originalName',
    'kind',
    'contentType',
    'sizeBytes',
    'uploadedBy',
  ])('requires %s', async (field) => {
    const data = validMedia()
    delete data[field]

    await expect(new Media(data).validate()).rejects.toThrow(field)
  })

  test('rejects unsupported media kinds', async () => {
    const media = new Media(validMedia({
      kind: 'video',
    }))

    await expect(media.validate()).rejects.toThrow('kind')
  })

  test.each([
    0,
    -1,
    1.5,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])('rejects invalid file size %s', async (sizeBytes) => {
    const media = new Media(validMedia({ sizeBytes }))

    await expect(media.validate()).rejects.toThrow('sizeBytes')
  })

  test('defaults alternative text to an empty string', () => {
    const media = new Media(validMedia())

    expect(media.altText).toBe('')
  })

  test('normalises content type to lowercase', () => {
    const media = new Media(validMedia({
      contentType: 'AUDIO/MPEG',
    }))

    expect(media.contentType).toBe('audio/mpeg')
  })

  test('trims the original filename', () => {
    const media = new Media(validMedia({
      originalName: '  demo-track.mp3  ',
    }))

    expect(media.originalName).toBe('demo-track.mp3')
  })

  test('references the User model for uploadedBy', () => {
    expect(Media.schema.path('uploadedBy').options.ref)
      .toBe('User')
  })

  test('declares a unique index on blobName', () => {
    expect(Media.schema.path('blobName').options.unique)
      .toBe(true)
  })

  test('enables automatic timestamps', () => {
    expect(Media.schema.options.timestamps).toBe(true)
  })
})
