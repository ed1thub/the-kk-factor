const request = require('supertest')
const crypto = require('node:crypto')

const app = require('../src/app')
const env = require('../src/config/env')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const removal = require('../src/services/mediaRemoval')
const { generateAccessToken } = require('../src/utils/tokens')

env.jwtAccessSecret = crypto.randomBytes(64).toString('hex')
env.jwtRefreshSecret = crypto.randomBytes(64).toString('hex')

const userId = '507f1f77bcf86cd799439011'
const sessionId = '507f1f77bcf86cd799439012'
const mediaId = '507f1f77bcf86cd799439013'

function deleteMedia({ id = mediaId, origin = env.clientOrigins[0], signedIn = true } = {}) {
  const req = request(app).delete(`/api/media/${id}`)
  if (signedIn) req.set('Cookie', `accessToken=${generateAccessToken(userId, sessionId)}`)
  if (origin) req.set('Origin', origin)
  return req
}

function signInAs(role) {
  User.findById.mockResolvedValue({ _id: userId, role })
}

beforeEach(() => {
  jest.spyOn(RefreshSession, 'exists').mockResolvedValue({ _id: sessionId })
  jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, role: 'editor' })
  jest.spyOn(removal, 'removeMedia').mockResolvedValue()
  jest.spyOn(console, 'info').mockImplementation(() => undefined)
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => jest.restoreAllMocks())

describe('DELETE /api/media/:id (T2.13)', () => {
  test.each(['admin', 'editor'])('lets an %s delete media and logs who did it', async (role) => {
    signInAs(role)
    const response = await deleteMedia()

    expect(response.status).toBe(204)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(removal.removeMedia).toHaveBeenCalledWith(mediaId)
    expect(JSON.parse(console.info.mock.calls.at(-1)[0])).toMatchObject({
      event: 'cms.media.deleted', userId, mediaId,
    })
  })

  test('refuses Readers, visitors, unknown origins and bad IDs before deleting', async () => {
    expect((await deleteMedia({ signedIn: false })).status).toBe(401)
    expect((await deleteMedia({ origin: 'https://attacker.example' })).status).toBe(403)
    expect((await deleteMedia({ origin: null })).status).toBe(403)
    expect((await deleteMedia({ id: 'not-an-id' })).status).toBe(400)
    signInAs('reader')
    expect((await deleteMedia()).status).toBe(403)
    expect(removal.removeMedia).not.toHaveBeenCalled()
  })

  test.each([404, 409, 503])('passes on a %i from the removal service and logs no deletion', async (status) => {
    removal.removeMedia.mockRejectedValue(Object.assign(new Error('Refused'), { status }))
    const response = await deleteMedia()

    expect(response.status).toBe(status)
    expect(console.info).not.toHaveBeenCalledWith(expect.stringContaining('cms.media.deleted'))
  })
})
