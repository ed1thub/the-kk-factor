// Central place for configuration. Values come from environment variables:
// a local .env file in development (see .env.example), and App Service settings on Azure.

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 4000,
  // Media storage configuration (T2.12).
  // Modes: disabled, azurite, azure.
  azureStorageMode: process.env.AZURE_STORAGE_MODE || 'disabled',
  azureStorageAccountName: process.env.AZURE_STORAGE_ACCOUNT_NAME || '',
  azureStorageContainer: process.env.AZURE_STORAGE_CONTAINER || 'media',

  // Lifetime of temporary media access URLs in minutes.
  mediaSasExpiryMinutes: 15,
  mongodbUri: process.env.MONGODB_URI || '',

  // Comma-separated list of front-end origins allowed to call the API with credentials.
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),

  // JWT authentication configuration (T1.09).
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || '',

  // Token lifetimes in seconds.
  accessTokenLifetime: 15 * 60,
  refreshTokenLifetime: 7 * 24 * 60 * 60,

  // External news (T2.22). The Guardian Open Platform developer key is set in App Service
  // settings on Azure and in server/.env locally. It is only ever used on the server.
  // Without a key the external news feature stays off and the API serves an empty list.
  weatherProviderUrl: process.env.WEATHER_PROVIDER_URL || 'https://api.open-meteo.com/v1/forecast',
  guardianApiKey: process.env.GUARDIAN_API_KEY || '',

  // How often the server refreshes external headlines, in minutes (minimum 15).
  // At the default 40 minutes, eight feeds use 288 requests a day, well within the
  // developer key's daily quota.
  externalNewsRefreshMinutes: Math.max(15, Number(process.env.EXTERNAL_NEWS_REFRESH_MINUTES) || 40),

  // Radio stream proxy (T2.03). Origin the browser uses for GET /api/radio/stream/:id,
  // for example https://<app>.azurewebsites.net. Empty means the same site (local development).
  // Static Web Apps ends every /api request after 45 seconds, so staging sets this to the API's
  // own address. Only an https origin with no path is accepted.
  streamProxyOrigin: /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(process.env.STREAM_PROXY_ORIGIN || '')
    ? process.env.STREAM_PROXY_ORIGIN.toLowerCase()
    : '',

  // Most articles fetched one at a time per day (UTC), when a reader opens an article that is
  // no longer stored. Keeps the provider's daily quota for the scheduled refresh, and stops
  // anyone using the article page to exhaust it.
  externalNewsOnDemandDailyLimit: Math.max(0, Number(process.env.EXTERNAL_NEWS_ON_DEMAND_DAILY_LIMIT ?? 150) || 0),
}

env.isProduction = env.nodeEnv === 'production'
env.isTest = env.nodeEnv === 'test'

if (!env.mongodbUri && !env.isTest) {
  console.warn('[config] MONGODB_URI is not set. Copy server/.env.example to server/.env.')
}

module.exports = env
