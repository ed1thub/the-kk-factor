const express = require('express')
const request = require('supertest')

const {
  normalizeClientIp,
  getClientIp,
} = require('../src/utils/clientIp')

describe('Client IP normalisation (T1.09)', () => {
  it.each([
    ['203.0.113.105', '203.0.113.105'],
    ['203.0.113.105:63535', '203.0.113.105'],
    ['203.0.113.105:57458', '203.0.113.105'],
    ['[2001:db8::1]:54321', '2001:db8::1'],
    ['[2001:db8::1]:54322', '2001:db8::1'],
    ['2001:db8::1', '2001:db8::1'],
    ['2001:db8::1234', '2001:db8::1234'],
    ['2001:0DB8:0:0:0:0:0:1', '2001:db8::1'],
    ['::ffff:203.0.113.105', '203.0.113.105'],
    ['::ffff:cb00:7169', '203.0.113.105'],
    ['[::ffff:203.0.113.105]:54321', '203.0.113.105'],
  ])('normalises %s to %s', (input, expected) => {
    expect(normalizeClientIp(input)).toBe(expected)
  })

  it.each([
    null,
    undefined,
    '',
    'invalid-address',
    '999.0.0.1',
    '203.0.113.105:99999',
    '203.0.113.105:abc',
    '[2001:db8::1]:99999',
    '203.0.113.105, 198.51.100.7',
  ])('rejects invalid address %s', (input) => {
    expect(normalizeClientIp(input)).toBeNull()
  })

 it('rejects an invalid selected IP with HTTP 400', () => {
  const invalidRequest = { ip: 'invalid-address' }

  expect(() => getClientIp(invalidRequest))
    .toThrow('Invalid client IP address')

  expect(() => getClientIp(invalidRequest))
    .toThrow(expect.objectContaining({
      status: 400,
    }))
  })

  it('does not fall back to the proxy socket address', () => {
    expect(() => getClientIp({
      ip: 'invalid-address',
      socket: {
        remoteAddress: '169.254.129.3',
      },
    })).toThrow('Invalid client IP address')
  })
})

describe('Azure trusted proxy chains (T1.09)', () => {
  function createTestApp(trustedHops) {
    const app = express()

    app.set('trust proxy', trustedHops)

    // Test-only endpoint. Not exposed by the real application.
    app.get('/test-ip', (req, res) => {
      res.json({
        selectedIp: req.ip,
        normalizedIp: getClientIp(req),
      })
    })

    return app
  }

  const clientIp = '203.0.113.105'
  const swaIp = '13.75.34.197'

  it('reproduces the previous incorrect one-hop selection', async () => {
    const app = createTestApp(1)

    const res = await request(app)
      .get('/test-ip')
      .set(
        'X-Forwarded-For',
        `${clientIp}:63535, ${swaIp}:9558`,
      )

    expect(res.status).toBe(200)
    expect(res.body.normalizedIp).toBe(swaIp)
  })

  it('selects the real client with two trusted proxy hops', async () => {
    const app = createTestApp(2)

    const res = await request(app)
      .get('/test-ip')
      .set(
        'X-Forwarded-For',
        `${clientIp}:63535, ${swaIp}:9558`,
      )

    expect(res.status).toBe(200)
    expect(res.body.normalizedIp).toBe(clientIp)
    expect(res.body.normalizedIp).not.toBe(swaIp)
  })

  it('returns the same client IP despite changing source ports', async () => {
    const app = createTestApp(2)

    const first = await request(app)
      .get('/test-ip')
      .set(
        'X-Forwarded-For',
        `${clientIp}:63535, ${swaIp}:9558`,
      )

    const second = await request(app)
      .get('/test-ip')
      .set(
        'X-Forwarded-For',
        `${clientIp}:57458, ${swaIp}:56478`,
      )

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)

    expect(first.body.normalizedIp).toBe(clientIp)
    expect(second.body.normalizedIp).toBe(clientIp)
  })

  it('ignores a spoofed entry on the left of the Azure chain', async () => {
    const app = createTestApp(2)

    const res = await request(app)
      .get('/test-ip')
      .set(
        'X-Forwarded-For',
        `198.51.100.7, ${clientIp}:57458, ${swaIp}:7717`,
      )

    expect(res.status).toBe(200)
    expect(res.body.normalizedIp).toBe(clientIp)
    expect(res.body.normalizedIp).not.toBe('198.51.100.7')
    expect(res.body.normalizedIp).not.toBe(swaIp)
  })

  it('keeps different clients behind the same SWA proxy separate', async () => {
    const app = createTestApp(2)

    const first = await request(app)
      .get('/test-ip')
      .set(
        'X-Forwarded-For',
        `203.0.113.105:63535, ${swaIp}:9558`,
      )

    const second = await request(app)
      .get('/test-ip')
      .set(
        'X-Forwarded-For',
        `203.0.113.106:63535, ${swaIp}:9558`,
      )

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(first.body.normalizedIp).toBe('203.0.113.105')
    expect(second.body.normalizedIp).toBe('203.0.113.106')
  })

  it('handles an IPv6 client behind the Azure proxy chain', async () => {
    const app = createTestApp(2)

    const res = await request(app)
      .get('/test-ip')
      .set(
        'X-Forwarded-For',
        `[2001:db8::1]:54321, ${swaIp}:9558`,
      )

    expect(res.status).toBe(200)
    expect(res.body.normalizedIp).toBe('2001:db8::1')
  })

  it('ignores forwarded addresses when proxy trust is disabled', async () => {
    const app = createTestApp(false)

    const res = await request(app)
      .get('/test-ip')
      .set('X-Forwarded-For', '198.51.100.7')

    expect(res.status).toBe(200)
    expect(res.body.normalizedIp).toBe('127.0.0.1')
  })
})
