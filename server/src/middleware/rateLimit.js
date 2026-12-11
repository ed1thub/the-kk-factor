const { normalizeClientIp } = require('../utils/clientIp')

// Fixed-window request limit per client IP address (T2.15, NFR-04).
// The client IP comes from Express's trusted proxy setting (app.js), normalised as in
// utils/clientIp.js. An address that cannot be read shares one 'unknown' count instead of
// failing every request; routes that need a valid address (login) still refuse it.
// shortcut: counts are kept in this process, so with N App Service instances each IP gets N
// times the limit; move them to MongoDB if the API is ever scaled out.

const limiters = []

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

    const ip = normalizeClientIp(req.ip) || 'unknown'
    const used = (counts.get(ip) || 0) + 1
    counts.set(ip, used)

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

// Endpoints that call an outside provider when the answer is not cached or stored
// (Radio Browser search, Guardian article by ID).
const upstreamLimit = rateLimit({ windowMs: MINUTE, max: 30 })

module.exports = { rateLimit, resetRateLimits, apiLimit, registerLimit, upstreamLimit }
