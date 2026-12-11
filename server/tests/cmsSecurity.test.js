const request = require('supertest')
const crypto = require('node:crypto')
const jwt = require('jsonwebtoken')

const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const Article = require('../src/models/Article')

const {
  generateAccessToken,
} = require('../src/utils/tokens')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'
const articleId = '507f1f77bcf86cd799439013'

const basePath = '/api/admin/articles'
const detailPath = `${basePath}/${articleId}`
const previewPath = `${detailPath}/preview`

function makeArticle() {
  return {
    _id: articleId,
    title: 'CMS Security Test',
    summary: 'Synthetic test article',
    content: '<p>Draft content</p>',
    image: null,
    category: {
      _id: '507f1f77bcf86cd799439014',
      name: 'Technology',
      slug: 'technology',
    },
    author: {
      _id: userId,
      name: 'Test Editor',
    },
    status: 'draft',
    publishedAt: null,
    scheduledFor: null,
    isBreaking: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

function fakeQuery(result) {
  const query = {
    sort: jest.fn(),
    skip: jest.fn(),
    limit: jest.fn(),
    populate: jest.fn(),
    lean: jest.fn().mockResolvedValue(result),
  }

  query.sort.mockReturnValue(query)
  query.skip.mockReturnValue(query)
  query.limit.mockReturnValue(query)
  query.populate.mockReturnValue(query)

  return query
}

function authenticatedGet(path, token) {
  return request(app)
    .get(path)
    .set('Cookie', `accessToken=${token}`)
}

function expectNoArticleAccess() {
  expect(Article.find).not.toHaveBeenCalled()
  expect(Article.findOne).not.toHaveBeenCalled()
  expect(Article.countDocuments).not.toHaveBeenCalled()
}

beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists')
    .mockResolvedValue({ _id: sessionId })

  jest.spyOn(User, 'findById')
    .mockResolvedValue({
      _id: userId,
      role: 'editor',
    })

  jest.spyOn(Article, 'find')
    .mockReturnValue(fakeQuery([makeArticle()]))

  jest.spyOn(Article, 'findOne')
    .mockReturnValue(fakeQuery(makeArticle()))

  jest.spyOn(Article, 'countDocuments')
    .mockResolvedValue(1)
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('CMS JWT authentication and RBAC (T2.10)', () => {
  test.each([
    ['admin', basePath],
    ['admin', detailPath],
    ['admin', previewPath],
    ['editor', basePath],
    ['editor', detailPath],
    ['editor', previewPath],
  ])('allows %s to access %s', async (role, path) => {
    User.findById.mockResolvedValue({
      _id: userId,
      role,
    })

    const token = generateAccessToken(
      userId,
      sessionId,
    )

    const response = await authenticatedGet(
      path,
      token,
    )

    expect(response.status).toBe(200)

    expect(response.headers['cache-control'])
      .toBe('no-store')

    expect(RefreshSession.exists)
      .toHaveBeenCalledWith({
        _id: sessionId,
        userId,
        revokedAt: null,
        expiresAt: {
          $gt: expect.any(Date),
        },
      })

    expect(User.findById)
      .toHaveBeenCalledWith(userId)
  })

  test.each([
    basePath,
    detailPath,
    previewPath,
  ])('rejects Reader access to %s', async path => {
    User.findById.mockResolvedValue({
      _id: userId,
      role: 'reader',
    })

    const token = generateAccessToken(
      userId,
      sessionId,
    )

    const response = await authenticatedGet(
      path,
      token,
    )

    expect(response.status).toBe(403)
    expectNoArticleAccess()
  })

  test('rejects requests without an access token', async () => {
    const response = await request(app)
      .get(basePath)
      .set('x-cms-test-role', 'admin')

    expect(response.status).toBe(401)
    expectNoArticleAccess()
  })

  test('rejects invalid access tokens', async () => {
    const response = await authenticatedGet(
      detailPath,
      'invalid-token',
    )

    expect(response.status).toBe(401)
    expectNoArticleAccess()
  })

  test('rejects expired access tokens', async () => {
    const token = jwt.sign(
      {
        type: 'access',
        sid: sessionId,
      },
      env.jwtAccessSecret,
      {
        algorithm: 'HS256',
        subject: userId,
        expiresIn: -60,
      },
    )

    const response = await authenticatedGet(
      previewPath,
      token,
    )

    expect(response.status).toBe(401)
    expectNoArticleAccess()
  })

  test('rejects revoked or inactive sessions', async () => {
    RefreshSession.exists.mockResolvedValue(null)

    const token = generateAccessToken(
      userId,
      sessionId,
    )

    const response = await authenticatedGet(
      previewPath,
      token,
    )

    expect(response.status).toBe(401)
    expect(response.body.error)
      .toBe('Session has ended')

    expect(User.findById).not.toHaveBeenCalled()
    expectNoArticleAccess()
  })

  test('rejects users who no longer exist', async () => {
    User.findById.mockResolvedValue(null)

    const token = generateAccessToken(
      userId,
      sessionId,
    )

    const response = await authenticatedGet(
      detailPath,
      token,
    )

    expect(response.status).toBe(401)
    expectNoArticleAccess()
  })

  test('enforces database roles instead of token or header roles', async () => {
    User.findById.mockResolvedValue({
      _id: userId,
      role: 'reader',
    })

    const token = jwt.sign(
      {
        type: 'access',
        sid: sessionId,
        role: 'admin',
      },
      env.jwtAccessSecret,
      {
        algorithm: 'HS256',
        subject: userId,
        expiresIn: 900,
      },
    )

    const response = await authenticatedGet(
      basePath,
      token,
    ).set('X-Role', 'admin')

    expect(response.status).toBe(403)
    expectNoArticleAccess()
  })
})
