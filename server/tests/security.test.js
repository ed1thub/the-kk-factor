const fs = require('node:fs')
const path = require('node:path')
const express = require('express')
const request = require('supertest')
const app = require('../src/app')
const env = require('../src/config/env')
const { rateLimit, limitKey, resetRateLimits } = require('../src/middleware/rateLimit')

// Security headers, CORS and rate limiting (T2.15, NFR-04).

const allowedOrigin = 'http://localhost:5173'
env.clientOrigins = [allowedOrigin]

beforeEach(() => {
  resetRateLimits()
})

describe('API security headers', () => {
  it('sends a Content-Security-Policy that lets nothing load or frame the JSON API', async () => {
    const res = await request(app).get('/api/health')

    expect(res.headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none'")
  })

  it('sends HSTS for one year with subdomains, nosniff and no X-Powered-By', async () => {
    const res = await request(app).get('/api/health')

    expect(res.headers['strict-transport-security']).toBe('max-age=31536000; includeSubDomains')
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['x-powered-by']).toBeUndefined()
  })
})

describe('Static site security headers (client/public/staticwebapp.config.json)', () => {
  const configPath = path.join(__dirname, '../../client/public/staticwebapp.config.json')
  const headers = JSON.parse(fs.readFileSync(configPath, 'utf8')).globalHeaders
  const csp = headers['Content-Security-Policy']

  it('sets the headers a grade A rating needs', () => {
    for (const name of [
      'Content-Security-Policy',
      'Strict-Transport-Security',
      'X-Content-Type-Options',
      'X-Frame-Options',
      'Referrer-Policy',
      'Permissions-Policy',
    ]) {
      expect(headers[name]).toBeTruthy()
    }
  })

  it('allows scripts and styles from the site only, with no inline code', () => {
    expect(csp).toContain("script-src 'self';")
    expect(csp).toContain("style-src 'self';")
    expect(csp).not.toContain('unsafe-inline')
    expect(csp).not.toContain('unsafe-eval')
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
  })

  it('allows HTTPS images and audio for Guardian pictures, station logos and radio streams', () => {
    expect(csp).toContain("img-src 'self' data: https:;")
    expect(csp).toContain("media-src 'self' https:;")
    // The page only calls its own /api; outside providers are called by the server.
    expect(csp).toContain("connect-src 'self';")
  })
})

describe('CORS policy', () => {
  it('allows the configured site to send cookies', async () => {
    const res = await request(app).get('/api/health').set('Origin', allowedOrigin)

    expect(res.headers['access-control-allow-origin']).toBe(allowedOrigin)
    expect(res.headers['access-control-allow-credentials']).toBe('true')
  })

  it('gives any other origin no access', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'https://attacker.example')

    expect(res.headers['access-control-allow-origin']).toBeUndefined()
  })
})

describe('Origin check on requests that change data', () => {
  // /api/not-a-route has no route of its own, so these show the check in app.js covers every
  // POST, PUT, PATCH and DELETE, including routes that forget validateOrigin.
  it.each(['post', 'put', 'patch', 'delete'])('refuses %s with no Origin', async (method) => {
    const res = await request(app)[method]('/api/not-a-route')

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'Forbidden origin' })
  })

  // The routes no longer repeat the check (T1.20), so a real one is tried as well.
  it.each([
    ['post', '/api/auth/login'], ['post', '/api/admin/articles'], ['delete', '/api/media/507f1f77bcf86cd799439013'],
    ['patch', '/api/admin/users/507f1f77bcf86cd799439013'], ['post', '/api/tracks'], ['post', '/api/playlists'],
  ])('refuses %s %s with no Origin before anything else runs', async (method, path) => {
    expect((await request(app)[method](path)).status).toBe(403)
  })

  it('refuses a request from another site', async () => {
    const res = await request(app).post('/api/not-a-route').set('Origin', 'https://attacker.example')

    expect(res.status).toBe(403)
  })

  it('lets the allowed site through to the route', async () => {
    const res = await request(app).post('/api/not-a-route').set('Origin', allowedOrigin)

    expect(res.status).toBe(404)
  })

  it('needs no Origin for reads', async () => {
    const res = await request(app).get('/api/not-a-route')

    expect(res.status).toBe(404)
  })
})

describe('Rate limiting', () => {
  function appWith(limit) {
    const testApp = express()
    testApp.get('/', limit, (req, res) => res.json({ ok: true }))
    return testApp
  }

  it('refuses requests over the limit with 429 and Retry-After', async () => {
    const testApp = appWith(rateLimit({ windowMs: 60_000, max: 2 }))

    expect((await request(testApp).get('/')).status).toBe(200)
    expect((await request(testApp).get('/')).status).toBe(200)
    const refused = await request(testApp).get('/')

    expect(refused.status).toBe(429)
    expect(refused.body.error).toBe('Too many requests. Please try again later.')
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0)
    expect(Number(refused.headers['retry-after'])).toBeLessThanOrEqual(60)
  })

  // A test app that answers as if the request came from the address in the X-Test-Ip header.
  function appFromAddress(limit) {
    const testApp = express()
    testApp.use((req, res, next) => {
      Object.defineProperty(req, 'ip', { value: req.get('X-Test-Ip') })
      next()
    })
    testApp.get('/', limit, (req, res) => res.json({ ok: true }))
    testApp.use((err, req, res, _next) => res.status(err.status || 500).json({ error: err.message }))
    return testApp
  }

  it('counts each address separately', async () => {
    const testApp = appFromAddress(rateLimit({ windowMs: 60_000, max: 1 }))
    const from = (ip) => request(testApp).get('/').set('X-Test-Ip', ip)

    expect((await from('203.0.113.1')).status).toBe(200)
    expect((await from('203.0.113.2')).status).toBe(200)
    expect((await from('203.0.113.1')).status).toBe(429)
  })

  it('counts IPv6 addresses per /64 network, so changing address does not reset the count', () => {
    expect(limitKey({ ip: '2001:db8:1:2::1' })).toBe('2001:db8:1:2::/64')
    expect(limitKey({ ip: '2001:db8:1:2:aaaa:bbbb:cccc:dddd' })).toBe('2001:db8:1:2::/64')
    expect(limitKey({ ip: '2001:db8::5' })).toBe('2001:db8:0:0::/64')
    expect(limitKey({ ip: '::1' })).toBe('0:0:0:0::/64')
    expect(limitKey({ ip: '2001:db8:1:3::1' })).not.toBe(limitKey({ ip: '2001:db8:1:2::1' }))
    expect(limitKey({ ip: '::ffff:203.0.113.9' })).toBe('203.0.113.9')
  })

  it('refuses a request whose address cannot be read with 400 instead of sharing one count', async () => {
    const testApp = appFromAddress(rateLimit({ windowMs: 60_000, max: 1 }))

    expect((await request(testApp).get('/').set('X-Test-Ip', 'not-an-ip')).status).toBe(400)
  })

  it('starts counting again in the next window', async () => {
    jest.useFakeTimers({ now: Date.now() })
    try {
      const testApp = appWith(rateLimit({ windowMs: 1000, max: 1 }))

      expect((await request(testApp).get('/')).status).toBe(200)
      expect((await request(testApp).get('/')).status).toBe(429)
      jest.setSystemTime(Date.now() + 1001)
      expect((await request(testApp).get('/')).status).toBe(200)
    } finally {
      jest.useRealTimers()
    }
  })

  it('limits registration to 60 an hour per address', async () => {
    // An empty body stops at validation (400) before any database call; the 61st is refused
    // by the limit first.
    const register = () => request(app).post('/api/auth/register').set('Origin', allowedOrigin).send({})
    for (let attempt = 0; attempt < 60; attempt++) {
      expect((await register()).status).toBe(400)
    }

    expect((await register()).status).toBe(429)
  })

  it('limits radio searches to 30 a minute per address', async () => {
    // An invalid query stops at validation (400), so Radio Browser is never called.
    for (let attempt = 0; attempt < 30; attempt++) {
      expect((await request(app).get('/api/radio/stations?limit=0')).status).toBe(400)
    }

    expect((await request(app).get('/api/radio/stations?limit=0')).status).toBe(429)
  })

  it('limits Guardian article requests to 30 a minute per address', async () => {
    for (let attempt = 0; attempt < 30; attempt++) {
      expect((await request(app).get('/api/external-news/article?id=bad')).status).toBe(400)
    }

    expect((await request(app).get('/api/external-news/article?id=bad')).status).toBe(429)
  })

  it('limits radio stream starts to 30 a minute per address', async () => {
    for (let attempt = 0; attempt < 30; attempt++) {
      expect((await request(app).get('/api/radio/stream/bad')).status).toBe(400)
    }

    expect((await request(app).get('/api/radio/stream/bad')).status).toBe(429)
  })

  it('counts radio searches, stream starts and Guardian articles separately', async () => {
    for (let attempt = 0; attempt < 30; attempt++) {
      await request(app).get('/api/radio/stations?limit=0')
    }
    expect((await request(app).get('/api/radio/stations?limit=0')).status).toBe(429)

    // Using up the search limit leaves the other two untouched.
    expect((await request(app).get('/api/radio/stream/bad')).status).toBe(400)
    expect((await request(app).get('/api/external-news/article?id=bad')).status).toBe(400)
  })

  it('limits every API route to 3000 a minute per address, in one shared count', async () => {
    const first = await request(app).get('/api/does-not-exist')
    const second = await request(app).get('/api/health')

    // The headers show the limit without sending 3000 requests; refusal itself is tested above.
    expect(first.headers['ratelimit-policy']).toMatch(/3000.*60/)
    expect(first.headers.ratelimit).toMatch(/2999/)
    expect(second.headers.ratelimit).toMatch(/2998/)
  })
})

describe('Request body size', () => {
  const save = (letters) => request(app).post('/api/admin/articles').set('Origin', allowedOrigin)
    .send({ content: 'ক'.repeat(letters) })

  it('lets a full-length article in a 3-byte script reach the login check (T1.20)', async () => {
    expect((await save(50_000)).status).toBe(401)
  })

  it('refuses a larger body with 413', async () => {
    expect((await save(110_000)).status).toBe(413)
  })
})
