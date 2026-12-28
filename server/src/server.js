const app = require('./app')
const env = require('./config/env')
const { connectDatabase } = require('./config/db')
const { validateJwtSecrets } = require('./utils/tokens')
const { warmUp } = require('./services/blobStorage')
const { warmUpMarkets } = require('./services/marketSources')
const { startExternalNewsSchedule } = require('./services/externalNewsRefresh')

async function start() {
  validateJwtSecrets()

  await connectDatabase()

  app.listen(env.port, (err) => {
    if (err) throw err // Express 5 passes a start error here, for example a port already in use
    console.log(`[api] Listening on http://localhost:${env.port} (${env.nodeEnv})`)
  })

  // Not awaited: the API must start even when media storage is down.
  warmUp()

  // Currencies and yields for the home page (T2.24), so the first reader does not wait.
  warmUpMarkets()

  // External headlines (T2.22): starts only when GUARDIAN_API_KEY is set.
  startExternalNewsSchedule()
}

start().catch((err) => {
  console.error(`[api] Startup failed: ${err.message}`)
  process.exit(1)
})
