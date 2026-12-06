// Central place for configuration. Values come from environment variables:
// a local .env file in development (see .env.example), and App Service settings on Azure.

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 4000,
  mongodbUri: process.env.MONGODB_URI || '',

  // Comma-separated list of front-end origins allowed to call the API with credentials.
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),

  // JWT authentication configuration (T1.09).
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || '',

  // TEMPORARY (T1.17 spike): set REALTIME_SPIKE=true to attach the Socket.IO test endpoint.
  realtimeSpike: process.env.REALTIME_SPIKE === 'true',

  // Token lifetimes in seconds.
  accessTokenLifetime: 15 * 60,
  refreshTokenLifetime: 7 * 24 * 60 * 60,
}

env.isProduction = env.nodeEnv === 'production'
env.isTest = env.nodeEnv === 'test'

if (!env.mongodbUri && !env.isTest) {
  console.warn('[config] MONGODB_URI is not set. Copy server/.env.example to server/.env.')
}

module.exports = env
