const { getClientIp } = require('../utils/clientIp')

// Fixed-window request limit per client IP address (T2.15, NFR-04).
// The client IP comes from Express's trusted proxy setting (app.js), validated by
// utils/clientIp.js; an address that cannot be read is refused with 400, as login does.
// shortcut: counts are kept in this process, so with N App Service instances each IP gets N
// times the limit; move them to MongoDB if the API is ever scaled out.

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
  let windowStart = 0
  let counts = new Map()

  function limit(req, res, next) {
    const now = Date.now()

    // A new window starts with empty counts, so memory holds one window of addresses only.
    if (now - windowStart >= windowMs) {
      windowStart = now
      counts = new Map()
    }

    const key = limitKey(req)
    const used = (counts.get(key) || 0) + 1
    counts.set(key, used)

    if (used > max) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000))))
      return res.status(429).json({ error: 'Too many requests. Please try again later.' })
    }

    return next()
  }

  limit.reset = () => {
    windowStart = 0
    counts = new Map()
  }

  limiters.push(limit)
  return limit
}

// Tests that send many requests from one address start each case with fresh counts.
function resetRateLimits() {
  for (const limit of limiters) limit.reset()
}

const MINUTE = 60 * 1000

// Every API request: generous for a reader (a page load makes about five calls), but stops a
// single address from flooding the API and the database.
const apiLimit = rateLimit({ windowMs: MINUTE, max: 300 })

// Account creation: slows down automated sign-ups and email enumeration (threat model).
const registerLimit = rateLimit({ windowMs: 60 * MINUTE, max: 20 })

// Endpoints that call an outside provider when the answer is not cached or stored. Each has its
// own count, so searching for stations does not use up a reader's Guardian or stream requests.
const radioSearchLimit = rateLimit({ windowMs: MINUTE, max: 30 })
const streamStartLimit = rateLimit({ windowMs: MINUTE, max: 30 })
const guardianArticleLimit = rateLimit({ windowMs: MINUTE, max: 30 })

module.exports = {
  rateLimit,
  limitKey,
  resetRateLimits,
  apiLimit,
  registerLimit,
  radioSearchLimit,
  streamStartLimit,
  guardianArticleLimit,
}
