const app = require('./app')
const env = require('./config/env')
const { connectDatabase } = require('./config/db')
const { validateJwtSecrets } = require('./utils/tokens')

async function start() {
  validateJwtSecrets()

  await connectDatabase()

  app.listen(env.port, () => {
    console.log(`[api] Listening on http://localhost:${env.port} (${env.nodeEnv})`)
  })
}

start().catch((err) => {
  console.error(`[api] Startup failed: ${err.message}`)
  process.exit(1)
})
