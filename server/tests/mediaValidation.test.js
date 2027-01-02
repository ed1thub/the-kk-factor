const express = require('express')
const request = require('supertest')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const uploadMedia = require('../src/middleware/uploadMedia')

const {
  validateMediaFile,
  MAX_IMAGE_BYTES,
  MAX_AUDIO_BYTES,
} = require('../src/middleware/validateMedia')

const pngBuffer = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX2QAAAAASUVORK5CYII=',
  'base64',
)

function validImage(overrides = {}) {
  return {
    buffer: pngBuffer,
    originalname: 'news-image.png',
    mimetype: 'image/png',
    ...overrides,
  }
}

async function detectPng() {
  return {
    ext: 'png',
    mime: 'image/png',
  }
}

async function detectMp3() {
  return {
    ext: 'mp3',
    mime: 'audio/mpeg',
  }
}

describe('Media validation (T2.12)', () => {
  test('accepts valid image metadata', async () => {
    const result = await validateMediaFile(
      validImage(),
      {
        kind: 'image',
        altText: ' Example news image ',
      },
      detectPng,
    )

    expect(result).toEqual({
      originalName: 'news-image.png',
      kind: 'image',
      contentType: 'image/png',
      sizeBytes: pngBuffer.length,
      altText: 'Example news image',
    })
  })

  test('accepts audio metadata with a detected MP3 format', async () => {
    const buffer = Buffer.from('mock-audio-content')

    const result = await validateMediaFile(
      {
        buffer,
        originalname: 'demo-track.mp3',
        mimetype: 'audio/mpeg',
      },
      {},
      detectMp3,
    )

    expect(result).toEqual({
      originalName: 'demo-track.mp3',
      kind: 'audio',
      contentType: 'audio/mpeg',
      sizeBytes: buffer.length,
      altText: '',
    })
  })

  test('rejects missing files', async () => {
    await expect(
      validateMediaFile(undefined, {}, detectPng),
    ).rejects.toMatchObject({
      status: 400,
    })
  })

  test('rejects empty files', async () => {
    await expect(
      validateMediaFile(
        validImage({ buffer: Buffer.alloc(0) }),
        {},
        detectPng,
      ),
    ).rejects.toMatchObject({
      status: 400,
    })
  })

  test('rejects unrecognised binary content', async () => {
    await expect(
      validateMediaFile(
        validImage(),
        {},
        async () => undefined,
      ),
    ).rejects.toMatchObject({
      status: 415,
    })
  })

  test('rejects incorrect filename extensions', async () => {
    await expect(
      validateMediaFile(
        validImage({ originalname: 'news-image.exe' }),
        {},
        detectPng,
      ),
    ).rejects.toMatchObject({
      status: 415,
    })
  })

  test('rejects mismatched MIME types', async () => {
    await expect(
      validateMediaFile(
        validImage({ mimetype: 'audio/mpeg' }),
        {},
        detectPng,
      ),
    ).rejects.toMatchObject({
      status: 415,
    })
  })

  test('rejects unsupported SVG uploads', async () => {
    await expect(
      validateMediaFile(
        validImage({
          originalname: 'example.svg',
          mimetype: 'image/svg+xml',
        }),
        {},
        detectPng,
      ),
    ).rejects.toMatchObject({
      status: 415,
    })
  })

  test.each([
    ['image.png', 'image/png', MAX_IMAGE_BYTES, detectPng],
    ['audio.mp3', 'audio/mpeg', MAX_AUDIO_BYTES, detectMp3],
  ])('accepts %s at its exact size limit', async (originalname, mimetype, sizeBytes, detect) => {
    const file = { originalname, mimetype, buffer: Buffer.alloc(sizeBytes) }
    await expect(validateMediaFile(file, {}, detect)).resolves.toMatchObject({ sizeBytes })
  })

  test('rejects oversized images', async () => {
    await expect(
      validateMediaFile(
        validImage({
          buffer: Buffer.alloc(MAX_IMAGE_BYTES + 1),
        }),
        {},
        detectPng,
      ),
    ).rejects.toMatchObject({
      status: 413,
    })
  })

  test('rejects oversized audio files', async () => {
    await expect(
      validateMediaFile(
        {
          buffer: Buffer.alloc(MAX_AUDIO_BYTES + 1),
          originalname: 'demo.mp3',
          mimetype: 'audio/mpeg',
        },
        {},
        detectMp3,
      ),
    ).rejects.toMatchObject({
      status: 413,
    })
  })

  test.each([
    '../news-image.png',
    'folder\\news-image.png',
    '',
    'a'.repeat(256),
  ])('rejects invalid filename %s', async (originalname) => {
    await expect(
      validateMediaFile(
        validImage({ originalname }),
        {},
        detectPng,
      ),
    ).rejects.toMatchObject({
      status: 400,
    })
  })

  test.each([
    ['incorrect kind', { kind: 'audio' }],
    ['unknown field', { unexpected: 'value' }],
    ['non-string altText', { altText: 123 }],
    ['duplicate altText', { altText: ['first', 'second'] }],
    ['oversized altText', { altText: 'a'.repeat(501) }],
  ])('rejects %s', async (_description, body) => {
    await expect(
      validateMediaFile(validImage(), body, detectPng),
    ).rejects.toMatchObject({
      status: 400,
    })
  })
})

describe('Real binary detection (T2.12)', () => {
  test('detects a PNG and rejects fake image content', () => {
    // Run native Node.js so the ESM file-type import
    // works without changing the existing Jest setup.
    const output = execFileSync(
      process.execPath,
      ['-e', `
        const assert = require('node:assert/strict')
        const {
          validateMediaFile,
        } = require('./src/middleware/validateMedia')

        async function run() {
          const file = {
            buffer: Buffer.from(
              '${pngBuffer.toString('base64')}',
              'base64',
            ),
            originalname: 'image.png',
            mimetype: 'image/png',
          }

          const result = await validateMediaFile(file)

          assert.equal(result.contentType, 'image/png')

          await assert.rejects(
            validateMediaFile({
              ...file,
              buffer: Buffer.from('not an image'),
            }),
            { status: 415 },
          )

          console.log('Binary detection passed')
        }

        run().catch(() => {
          process.exitCode = 1
        })
      `],
      {
        cwd: path.resolve(__dirname, '..'),
        encoding: 'utf8',
        timeout: 10000,
      },
    )

    expect(output).toContain('Binary detection passed')
  }, 15000)
})

describe('Multipart upload middleware (T2.12)', () => {
  const app = express()

  // Isolated middleware test route.
  // No storage or database operations are performed.
  app.post('/upload-test', uploadMedia, (req, res) => {
    return res.json({
      filename: req.file?.originalname,
      sizeBytes: req.file?.size,
      body: req.body,
    })
  })

  test('accepts one file with permitted metadata', async () => {
    const response = await request(app)
      .post('/upload-test')
      .field('kind', 'image')
      .field('altText', 'Example image')
      .attach('file', pngBuffer, {
        filename: 'image.png',
        contentType: 'image/png',
      })

    expect(response.status).toBe(200)
    expect(response.body.filename).toBe('image.png')
    expect(response.body.sizeBytes).toBe(pngBuffer.length)
    expect(response.body.body.kind).toBe('image')
  })

  test('keeps file names that are not plain English letters', async () => {
    const response = await request(app)
      .post('/upload-test')
      .attach('file', pngBuffer, {
        filename: 'café 東京.png',
        contentType: 'image/png',
      })

    expect(response.status).toBe(200)
    expect(response.body.filename).toBe('café 東京.png')
  })

  test('rejects non-multipart requests', async () => {
    const response = await request(app)
      .post('/upload-test')
      .send({ file: 'invalid' })

    expect(response.status).toBe(415)
  })

  test('rejects an unexpected file field', async () => {
    const response = await request(app)
      .post('/upload-test')
      .attach('unexpected', pngBuffer, 'image.png')

    expect(response.status).toBe(400)
  })

  test('rejects multiple files', async () => {
    const response = await request(app)
      .post('/upload-test')
      .attach('file', pngBuffer, 'first.png')
      .attach('file', pngBuffer, 'second.png')

    expect(response.status).toBe(400)
  })

  test.each([MAX_AUDIO_BYTES - 1, MAX_AUDIO_BYTES])(
    'accepts a multipart file of %i bytes without truncation',
    async (sizeBytes) => {
      const response = await request(app)
        .post('/upload-test')
        .attach('file', Buffer.alloc(sizeBytes), 'large.mp3')

      expect(response.status).toBe(200)
      expect(response.body.sizeBytes).toBe(sizeBytes)
    },
  )

  test('rejects oversized multipart files', async () => {
    const response = await request(app)
      .post('/upload-test')
      .attach(
        'file',
        Buffer.alloc(MAX_AUDIO_BYTES + 1),
        'large.mp3',
      )

    expect(response.status).toBe(413)
  })

  test('rejects too many metadata fields', async () => {
    const response = await request(app)
      .post('/upload-test')
      .field('kind', 'image')
      .field('altText', 'Example')
      .field('unexpected', 'value')
      .attach('file', pngBuffer, 'image.png')

    expect(response.status).toBe(400)
  })

  test('rejects oversized multipart fields', async () => {
    const response = await request(app)
      .post('/upload-test')
      .field('altText', 'a'.repeat(1025))
      .attach('file', pngBuffer, 'image.png')

    expect(response.status).toBe(400)
  })
})
