const http = require('node:http')
const app = require('./app')
const env = require('./config/env')
const { connectDatabase } = require('./config/db')
const { validateJwtSecrets } = require('./utils/tokens')
const { attachRealtimeSpike } = require('./realtime/realtimeSpike')

async function start() {
  validateJwtSecrets()

  await connectDatabase()

  const server = http.createServer(app)

  // TEMPORARY (T1.17 spike): Socket.IO test endpoint, only when REALTIME_SPIKE=true.
  if (env.realtimeSpike) {
    attachRealtimeSpike(server, { allowedOrigins: env.clientOrigins })
    console.log('[api] Real-time spike endpoint enabled at /api/socket.io')
  }

  server.listen(env.port, () => {
    console.log(`[api] Listening on http://localhost:${env.port} (${env.nodeEnv})`)
  })
}

start().catch((err) => {
  console.error(`[api] Startup failed: ${err.message}`)
  process.exit(1)
})
