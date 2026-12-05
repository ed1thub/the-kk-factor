const express = require('express')
const helmet = require('helmet')
const cors = require('cors')
const cookieParser = require('cookie-parser')
const env = require('./config/env')
const routes = require('./routes')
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

// Secure-by-default baseline. The full policy (CSP and HSTS tuning, rate limiting,
// input validation) is hardened in T2.15.
app.use(helmet()) // secure HTTP headers; also removes X-Powered-By
app.use(
  cors({
    origin: env.clientOrigins, // allowlist only, never '*', because cookies are sent
    credentials: true,
  }),
)
app.use(express.json({ limit: '100kb' }))
app.use(cookieParser())

app.use('/api', routes)

app.use(notFound)
app.use(errorHandler)

module.exports = app
