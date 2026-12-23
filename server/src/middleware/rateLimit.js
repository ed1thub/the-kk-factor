const { rateLimit: expressRateLimit, MemoryStore } = require('express-rate-limit')
const { getClientIp } = require('../utils/clientIp')

// Request limit per client IP address (T2.15, NFR-04), built on express-rate-limit so that
// CodeQL's js/missing-rate-limiting check recognises it (T2.16).
// The client IP comes from Express's trusted proxy setting (app.js), validated by
// utils/clientIp.js; an address that cannot be read is refused with 400, as login does.
// shortcut: counts are kept in this process (MemoryStore), so with N App Service instances
// each IP gets N times the limit; use a shared store if the API is ever scaled out.

const limiters = []

// One IPv6 user usually holds a whole /64 network, so IPv6 addresses are counted per /64.
// Otherwise a client could change address on every request and never reach the limit.
function limitKey(req) {
  const ip = getClientIp(req)
  if (!ip.includes(':')) return ip

  // getClientIp returns the compressed form (2001:db8::1); expand '::' to read the first four groups.
  const [head, tail = ''] = ip.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const groups = [...left, ...Array(8 - left.length - right.length).fill('0'), ...right]
  return `${groups.slice(0, 4).join(':')}::/64`
}

function rateLimit({ windowMs, max }) {
  const store = new MemoryStore()

  const limit = expressRateLimit({
    windowMs,
    limit: max,
    store,
    keyGenerator: limitKey,
    // RateLimit and RateLimit-Policy headers on every answer, and Retry-After on a 429.
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: 'Too many requests. Please try again later.' }),
    // limitKey already counts IPv6 addresses per /64 network.
    validate: { keyGeneratorIpFallback: false },
  })

  limit.reset = () => store.resetAll()

  limiters.push(limit)
  return limit
}

// Tests that send many requests from one address start each case with fresh counts.
function resetRateLimits() {
  for (const limit of limiters) limit.reset()
}

const MINUTE = 60 * 1000

// Every API request. A campus or office shares one address and the home page makes 14 calls, so
// this fits about 200 home page views a minute, but still stops one address flooding the API.
const apiLimit = rateLimit({ windowMs: MINUTE, max: 3000 })

// Account creation: slows down automated sign-ups and email enumeration (threat model).
// Room for a whole class behind one address.
const registerLimit = rateLimit({ windowMs: 60 * MINUTE, max: 60 })

// Endpoints that call an outside provider when the answer is not cached or stored. Each has its
// own count, so searching for stations does not use up a reader's Guardian or stream requests.
const radioSearchLimit = rateLimit({ windowMs: MINUTE, max: 30 })
const streamStartLimit = rateLimit({ windowMs: MINUTE, max: 30 })
const nowPlayingLimit = rateLimit({ windowMs: MINUTE, max: 30 })
const guardianArticleLimit = rateLimit({ windowMs: MINUTE, max: 30 })

module.exports = {
  rateLimit,
  limitKey,
  resetRateLimits,
  apiLimit,
  registerLimit,
  radioSearchLimit,
  streamStartLimit,
  nowPlayingLimit,
  guardianArticleLimit,
}
