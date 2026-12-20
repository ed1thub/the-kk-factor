// T2.11: every way article HTML can be written goes through the server sanitiser.
// These tests call the API directly, as an attacker would, so the editor's own limits do not count.
const crypto = require('node:crypto')
const request = require('supertest')

const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const Article = require('../src/models/Article')
const Category = require('../src/models/Category')
const { generateAccessToken } = require('../src/utils/tokens')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'
const articleId = '507f1f77bcf86cd799439013'
const categoryId = '507f1f77bcf86cd799439014'
const basePath = '/api/admin/articles'

// [name, HTML sent, HTML that must be stored]
const ATTACKS = [
  ['script tag', '<p>Safe</p><script>alert(1)</script>', '<p>Safe</p>'],
  ['event handler', '<p onclick="alert(1)">Safe</p>', '<p>Safe</p>'],
  ['image with onerror', '<p>Safe</p><img src=x onerror=alert(1)>', '<p>Safe</p>'],
  ['svg with onload', '<p>Safe</p><svg onload=alert(1)><circle/></svg>', '<p>Safe</p>'],
  ['javascript link', '<p><a href="javascript:alert(1)">Safe</a></p>', '<p><a>Safe</a></p>'],
  ['encoded javascript link', '<p><a href="java&#x09;script&colon;alert(1)">Safe</a></p>', '<p><a>Safe</a></p>'],
  ['data link', '<p><a href="data:text/html,<script>alert(1)</script>">Safe</a></p>', '<p><a>Safe</a></p>'],
  ['iframe', '<p>Safe</p><iframe srcdoc="<script>alert(1)</script>"></iframe>', '<p>Safe</p>'],
  ['inline style', '<p style="position:fixed;inset:0">Safe</p>', '<p>Safe</p>'],
  ['form', '<form action="https://evil.example"><p>Safe</p><input name="password"></form>', '<p>Safe</p>'],
  ['nested tag that rebuilds a script', '<p>Safe</p><scr<script></script>ipt>alert(1)</script>', '<p>Safe</p>ipt&gt;alert(1)'],
  ['mathml and style mutation', '<p>Safe</p><math><mtext><table><mglyph><style><img src onerror=alert(1)>', '<p>Safe</p>'],
]

function write(method, path, body) {
  return request(app)[method](path)
    .set('Cookie', `accessToken=${generateAccessToken(userId, sessionId)}`)
    .set('Origin', env.clientOrigins[0])
    .send(body)
}

function lean(value) {
  return { session: () => ({ lean: async () => value }) }
}

function stored(content, status = 'draft') {
  return {
    _id: articleId, title: 'T', summary: 'S', content, image: null, category: categoryId,
    author: userId, status, publishedAt: null, scheduledFor: null, isBreaking: false, editHistory: [],
  }
}

beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists').mockResolvedValue({ _id: sessionId })
  jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, role: 'editor' })
  jest.spyOn(Category, 'exists').mockResolvedValue({ _id: categoryId })
  jest.spyOn(Article, 'populate').mockImplementation(async article => ({ ...article, category: null, author: null }))
  jest.spyOn(Article.db, 'transaction').mockImplementation(work => work({}))
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('Article HTML is cleaned on every write (T2.11)', () => {
  test.each(ATTACKS)('creating a draft: %s', async (_name, html, expected) => {
    const create = jest.spyOn(Article, 'create').mockImplementation(async draft => ({ _id: articleId, ...draft }))
    const response = await write('post', basePath, { title: 'T', summary: 'S', category: categoryId, content: html })

    expect(response.status).toBe(201)
    expect(create.mock.calls[0][0].content).toBe(expected)
    expect(response.body.content).toBe(expected)
  })

  test.each(ATTACKS)('editing an article: %s', async (_name, html, expected) => {
    jest.spyOn(Article, 'findOne').mockReturnValue(lean(stored('<p>Before</p>')))
    const update = jest.spyOn(Article, 'findOneAndUpdate')
      .mockImplementation((_filter, change) => ({ lean: async () => ({ ...stored(''), ...change.$set }) }))
    const response = await write('patch', `${basePath}/${articleId}`, { content: html })

    expect(response.status).toBe(200)
    expect(update.mock.calls[0][1].$set.content).toBe(expected)
  })

  test.each(ATTACKS)('publishing a record stored before cleaning existed: %s', async (_name, html, expected) => {
    jest.spyOn(Article, 'findOne').mockReturnValue(lean(stored(html)))
    const update = jest.spyOn(Article, 'findOneAndUpdate')
      .mockImplementation((_filter, change) => ({ lean: async () => ({ ...stored(''), ...change.$set }) }))
    const response = await write('post', `${basePath}/${articleId}/publish`)

    expect(response.status).toBe(200)
    expect(update.mock.calls[0][1].$set.content).toBe(expected)
  })

  test('what the editor can produce is stored unchanged', async () => {
    const html = '<h2>A</h2><h3>B</h3><h4>C</h4><p><strong>b</strong><em>i</em><u>u</u><s>s</s><br>'
      + '<a href="https://example.com/?a=1&amp;b=2">l</a></p><ul><li><p>x</p></li></ul><ol><li><p>y</p></li></ol><blockquote><p>q</p></blockquote>'
    const create = jest.spyOn(Article, 'create').mockImplementation(async draft => ({ _id: articleId, ...draft }))
    await write('post', basePath, { title: 'T', summary: 'S', category: categoryId, content: html })

    expect(create.mock.calls[0][0].content).toBe(html)
  })

  test('a Reader is refused before anything is written', async () => {
    User.findById.mockResolvedValue({ _id: userId, role: 'reader' })
    const create = jest.spyOn(Article, 'create')
    const update = jest.spyOn(Article, 'findOneAndUpdate')
    const body = { title: 'T', summary: 'S', category: categoryId, content: '<p>Safe</p>' }

    expect((await write('post', basePath, body)).status).toBe(403)
    expect((await write('patch', `${basePath}/${articleId}`, body)).status).toBe(403)
    expect((await write('post', `${basePath}/${articleId}/publish`)).status).toBe(403)
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })
})
