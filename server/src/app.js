const express = require('express')
const helmet = require('helmet')
const cors = require('cors')
const cookieParser = require('cookie-parser')
const env = require('./config/env')
const routes = require('./routes')
const { apiLimit } = require('./middleware/rateLimit')
const validateOrigin = require('./middleware/validateOrigin')
const { handleRealtimeRequest } = require('./services/realtime')
const { notFound, errorHandler } = require('./middleware/errorMiddleware')

// The app is built here and started in server.js, so tests can import it without opening a port.
const app = express()

// Azure staging uses two proxy hops:
// Browser -> Static Web Apps -> App Service -> Express.
// Staging diagnostics (T1.09, PR #39) confirmed that the real
// client address is the second entry from the right in X-Forwarded-For.
// Trust exactly two hops in production so spoofed entries on the
// left are ignored. Direct App Service access must remain restricted.
// Do not trust forwarded headers in local development.
app.set('trust proxy', env.isProduction ? 2 : false)

// Security headers (T2.15, NFR-04). Helmet's defaults include HSTS for one year with
// includeSubDomains, nosniff, frame and referrer protection, and remove X-Powered-By.
// The API only returns JSON, so its Content-Security-Policy allows nothing to load or frame
// it. The web pages get their own policy from client/public/staticwebapp.config.json.
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  }),
)

app.use(
  cors({
    // Allowlist only, never '*', because cookies are sent. On staging the browser reaches the
    // API through the static web app (same origin), so CORS only matters for local development.
    origin: env.clientOrigins,
    credentials: true,
  }),
)
// Requests per IP address, checked after CORS (so a 429 is readable by the page) and before
// any body is parsed (T2.15).
app.use('/api', apiLimit)
// Cross-site request forgery defence for every request that can change data (T2.15): it must
// come from an allowed Origin. Checked here once, so a new POST, PUT, PATCH or DELETE route
// cannot forget it; the auth cookies are also SameSite=Lax. Reads (GET) need no Origin, so
// links and the radio stream's audio element keep working.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
app.use('/api', (req, res, next) => (SAFE_METHODS.has(req.method) ? next() : validateOrigin(req, res, next)))
// Real-time events (T3.05): after the checks above, and before a body parser can read its requests.
app.all('/api/socket.io', handleRealtimeRequest)
// An article body may have 50,000 characters, and scripts such as Bangla need 3 bytes for each.
app.use(express.json({ limit: '300kb' }))
app.use(cookieParser())

app.use('/api', routes)

app.use(notFound)
app.use(errorHandler)

module.exports = app
