// T2.17. One cover image from upload to public article to deletion, through the HTTP API only.
// Needs the local MongoDB replica set and Azurite (server/docs/media-setup.md).
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { test } = require('node:test')
const { BlobServiceClient } = require('@azure/storage-blob')
const mongoose = require('mongoose')
const request = require('supertest')

const name = 'cmsmedia' + randomBytes(10).toString('hex')
const origin = 'http://localhost:5173'
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: `mongodb://127.0.0.1:27018/${name}?replicaSet=kkfactor-rs&directConnection=true`,
  AZURE_STORAGE_MODE: 'azurite',
  AZURE_STORAGE_CONTAINER: name,
  JWT_ACCESS_SECRET: randomBytes(64).toString('hex'),
  JWT_REFRESH_SECRET: randomBytes(64).toString('hex'),
  CLIENT_ORIGIN: origin,
})
const app = require('../src/app')
const Category = require('../src/models/Category')
const User = require('../src/models/User')
const Session = require('../src/models/RefreshSession')
const { generateAccessToken } = require('../src/utils/tokens')

const container = BlobServiceClient.fromConnectionString('UseDevelopmentStorage=true')
  .getContainerClient(name)
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX2QAAAAASUVORK5CYII=',
  'base64',
)

async function signIn(role) {
  const user = await User.create({
    role, name: role, email: role + '@example.invalid', passwordHash: randomBytes(20).toString('hex'),
  })
  const session = await Session.create({
    userId: user._id,
    tokenHash: randomBytes(32).toString('hex'),
    expiresAt: new Date(Date.now() + 300000),
  })
  return 'accessToken=' + generateAccessToken(String(user._id), String(session._id))
}

function send(cookie, method, path) {
  return request(app)[method](path).set('Origin', origin).set('Cookie', cookie)
}

async function upload(cookie, filename) {
  // Bytes after the image end make each file different, so a swapped cover is noticed.
  const bytes = Buffer.concat([png, Buffer.from(filename)])
  const res = await send(cookie, 'post', '/api/media')
    .attach('file', bytes, { filename, contentType: 'image/png' })
  assert.equal(res.status, 201)
  return { ...res.body, bytes }
}

async function assertPublicCover(path, media) {
  const res = await request(app).get(path)
  assert.equal(res.status, 200)
  const file = await fetch(res.body.imageUrl)
  assert.equal(file.status, 200)
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), media.bytes)
}

test('T2.17 cover image from upload to public article to deletion', { timeout: 60000 }, async t => {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 })
  t.after(async () => {
    try {
      if (mongoose.connection.name === name) await mongoose.connection.dropDatabase()
    } finally {
      await mongoose.disconnect()
    }
  })
  // Indexes must exist before the first transaction.
  await Promise.all(Object.values(mongoose.models).map(model => model.init()))
  await container.create()
  t.after(() => container.delete())

  const editor = await signIn('editor')
  const admin = await signIn('admin')
  const category = await Category.create({ name: 'Technology', slug: 'technology', sortOrder: 1 })
  const first = await upload(editor, 'first.png')
  const second = await upload(editor, 'second.png')
  let article
  let publicPath

  await t.test('Editor drafts and previews an article with an uploaded cover', async () => {
    const draft = await send(editor, 'post', '/api/admin/articles').send({
      title: 'Cover journey',
      summary: 'Synthetic integration test',
      content: '<p onclick="alert(1)">Safe</p><script>alert(1)</script>',
      category: String(category._id),
      image: first.id,
    })
    assert.equal(draft.status, 201)
    article = '/api/admin/articles/' + draft.body.id
    publicPath = '/api/articles/' + draft.body.id

    const preview = await send(editor, 'get', article + '/preview')
    assert.equal(preview.status, 200)
    assert.equal(preview.body.image, first.id)
    assert.equal(preview.body.content, '<p>Safe</p>')
    assert.equal((await request(app).get(publicPath)).status, 404)
  })

  await t.test('A visitor gets the clean text and the uploaded file once it is published', async () => {
    assert.equal((await send(editor, 'post', article + '/publish')).status, 200)
    assert.equal((await request(app).get(publicPath)).body.content, '<p>Safe</p>')
    await assertPublicCover(publicPath, first)
  })

  await t.test('A cover in use cannot be deleted, and still loads', async () => {
    assert.equal((await send(admin, 'delete', '/api/media/' + first.id)).status, 409)
    await assertPublicCover(publicPath, first)
  })

  await t.test('Replacing the cover shows the new file and frees the old one', async () => {
    assert.equal((await send(editor, 'patch', article).send({ image: second.id })).status, 200)
    await assertPublicCover(publicPath, second)
    assert.equal((await send(editor, 'delete', '/api/media/' + first.id)).status, 204)
    // The signed link handed out at upload must stop working with the file.
    assert.equal((await fetch(first.url)).status, 404)
  })

  await t.test('An unpublished article is hidden but keeps its cover', async () => {
    assert.equal((await send(admin, 'post', article + '/unpublish')).status, 200)
    assert.equal((await request(app).get(publicPath)).status, 404)
    assert.equal((await send(admin, 'delete', '/api/media/' + second.id)).status, 409)
  })

  await t.test('Deleting the article lets the file go, and nothing is left behind', async () => {
    assert.equal((await send(admin, 'delete', article)).status, 204)
    assert.equal((await send(admin, 'delete', '/api/media/' + second.id)).status, 204)
    assert.equal((await send(admin, 'get', '/api/media')).body.pagination.total, 0)
    assert.equal((await container.listBlobsFlat().next()).done, true)
  })
})
