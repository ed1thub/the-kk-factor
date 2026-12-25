// T2.19. Run only against disposable local MongoDB and Azurite.
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { test } = require('node:test')
const { BlobServiceClient } = require('@azure/storage-blob')
const mongoose = require('mongoose')
const request = require('supertest')

const marker = () => randomBytes(40).toString('hex')
const name = 'security' + randomBytes(10).toString('hex')
const origin = 'http://localhost:5173'
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/' + name,
  AZURE_STORAGE_MODE: 'azurite',
  AZURE_STORAGE_CONTAINER: name,
  JWT_ACCESS_SECRET: marker(),
  JWT_REFRESH_SECRET: marker(),
  GUARDIAN_API_KEY: marker(),
  CLIENT_ORIGIN: origin,
})
const app = require('../src/app')
const Media = require('../src/models/Media')
const User = require('../src/models/User')
const Session = require('../src/models/RefreshSession')
const { generateAccessToken } = require('../src/utils/tokens')
const container = BlobServiceClient.fromConnectionString('UseDevelopmentStorage=true')
  .getContainerClient(name)
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX2QAAAAASUVORK5CYII=',
  'base64',
)
const endpoint = '/api/media'
const privateValues = [process.env.JWT_ACCESS_SECRET, process.env.JWT_REFRESH_SECRET,
  process.env.GUARDIAN_API_KEY, process.env.MONGODB_URI]

async function session(role) {
  const passwordHash = marker()
  const tokenHash = marker()
  const user = await User.create({ role, name: role, email: role + '@example.invalid', passwordHash })
  const record = await Session.create({ userId: user._id, tokenHash, expiresAt: new Date(Date.now() + 300000) })
  const token = generateAccessToken(user._id, record._id)
  privateValues.push(passwordHash, tokenHash, token)
  return 'accessToken=' + token
}

function checkResponse(res, status) {
  assert.equal(res.status, status)
  const output = JSON.stringify([res.headers, res.body])
  assert.ok(!privateValues.some(value => output.includes(value)), 'Private marker in HTTP response')
  assert.ok(!/AccountKey=|SharedAccessSignature=|"(blobName|passwordHash|tokenHash)":/i.test(output))
}

async function inventory(count) {
  const rows = await Media.find().lean()
  const blobs = []
  for await (const blob of container.listBlobsFlat()) blobs.push(blob.name)
  assert.equal(rows.length, count)
  assert.deepEqual(blobs.sort(), rows.map(row => row.blobName).sort())
}

function upload(cookie, bytes, audio = false) {
  return request(app).post(endpoint).set('Origin', origin).set('Cookie', cookie)
    .attach('file', bytes, audio
      ? { filename: 'sample.mp3', contentType: 'audio/mpeg' }
      : { filename: 'sample.png', contentType: 'image/png' })
}

test('T2.19 private media and response isolation', { timeout: 90000 }, async t => {
  await mongoose.connect(process.env.MONGODB_URI)
  t.after(async () => {
    try {
      if (mongoose.connection.name === name) await mongoose.connection.dropDatabase()
    } finally {
      await mongoose.disconnect()
    }
  })
  await container.create()
  t.after(async () => { await container.delete() })
  const editor = await session('editor')
  const reader = await session('reader')
  const admin = await session('admin')
  const imageLimit = 5 * 1024 * 1024
  await t.test('Reader and anonymous denial and oversized requests leave no data', async () => {
    checkResponse(await request(app).get(endpoint), 401)
    checkResponse(await upload(reader, png), 403)
    const image = Buffer.alloc(imageLimit + 1)
    png.copy(image)
    checkResponse(await upload(editor, image), 413)
    checkResponse(await upload(editor, Buffer.alloc(20 * 1024 * 1024 + 1), true), 413)
    await inventory(0)
  })

  await t.test('Failed metadata write removes the uploaded blob', async () => {
    const create = Media.create
    let attempted = false
    try {
      Media.create = async () => {
        attempted = true
        throw new Error('Synthetic write failure')
      }
      checkResponse(await upload(editor, png), 503)
      assert.ok(attempted)
    } finally {
      Media.create = create
    }
    await inventory(0)
  })

  const image = Buffer.alloc(imageLimit)
  png.copy(image)
  const created = await upload(editor, image)
  checkResponse(created, 201)
  assert.equal(created.body.sizeBytes, imageLimit)
  await inventory(1)
  const detail = endpoint + '/' + created.body.id
  await t.test('Admin and Editor reads expose only intended fields and scoped URLs', async () => {
    for (const cookie of [admin, editor]) {
      for (const path of [endpoint, detail]) {
        const res = await request(app).get(path).set('Cookie', cookie)
        checkResponse(res, 200)
        assert.equal(res.headers['cache-control'], 'no-store')
        const item = path === detail ? res.body : res.body.media[0]
        assert.deepEqual(Object.keys(item).sort(), [
          'altText', 'contentType', 'createdAt', 'deleting', 'id', 'kind', 'originalName',
          'sizeBytes', 'updatedAt', 'uploadedBy', 'url',
        ])
        assert.equal(item.id, created.body.id)
        assert.equal(new URL(item.url).searchParams.get('sp'), 'r')
      }
    }
    checkResponse(await request(app).get(detail).set('Cookie', reader), 403)
  })

  await t.test('Only the valid read signature returns the requested bytes', async () => {
    const url = new URL(created.body.url)
    assert.equal(url.origin, 'http://127.0.0.1:10000')
    assert.equal(url.searchParams.get('sp'), 'r')
    const remaining = Date.parse(url.searchParams.get('se')) - Date.now()
    assert.ok(remaining > 0 && remaining <= 900000)
    const changed = new URL(url)
    const sig = changed.searchParams.get('sig')
    assert.ok(sig)
    changed.searchParams.set('sig', (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1))
    const unsigned = new URL(url)
    unsigned.search = ''
    for (const target of [unsigned, changed, url]) {
      const result = await fetch(target, { redirect: 'error', headers: { Range: 'bytes=0-7' } })
      const bytes = Buffer.from(await result.arrayBuffer())
      if (target === url) {
        assert.equal(result.status, 206)
        assert.deepEqual(bytes, png.subarray(0, 8))
      } else if (target === changed) {
        assert.equal(result.status, 403)
      } else {
        assert.ok([403, 404].includes(result.status))
      }
    }
  })
})
