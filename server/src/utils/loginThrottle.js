const crypto = require('node:crypto')
const LoginAttempt = require('../models/LoginAttempt')
const env = require('../config/env')

const MAX_EMAIL_FAILURES = 5
const MAX_IP_FAILURES = 20
const COOLDOWN_SECONDS = 15 * 60
const COOLDOWN_MS = COOLDOWN_SECONDS * 1000

// Avoid storing raw email addresses or IP addresses.
function createKey(type, value) {
  return crypto
    .createHmac('sha256', env.jwtAccessSecret)
    .update(`${type}:${value}`)
    .digest('hex')
}

function getLoginKeys(email, ip) {
  return {
    emailKey: createKey('email', email.trim().toLowerCase()),
    ipKey: createKey('ip', ip),
  }
}

// Return the remaining cooldown in seconds.
async function getRetryAfter(email, ip) {
  const { emailKey, ipKey } = getLoginKeys(email, ip)
  const now = new Date()

  const blocked = await LoginAttempt.find({
    key: { $in: [emailKey, ipKey] },
    blockedUntil: { $gt: now },
  }).lean()

  if (blocked.length === 0) {
    return 0
  }

  const latestBlock = Math.max(
    ...blocked.map((attempt) =>
      new Date(attempt.blockedUntil).getTime(),
    ),
  )

  return Math.max(
    1,
    Math.ceil((latestBlock - now.getTime()) / 1000),
  )
}

// Atomically increment a failure counter.
async function incrementFailure(key, maxFailures) {
  const now = new Date()
  const expiry = new Date(now.getTime() + COOLDOWN_MS)

  const activeBlock = {
    $gt: [
      { $ifNull: ['$blockedUntil', new Date(0)] },
      now,
    ],
  }

  const activeWindow = {
    $gt: [
      { $ifNull: ['$expiresAt', new Date(0)] },
      now,
    ],
  }

  const pipeline = [
    {
      $set: {
        createdAt: { $ifNull: ['$createdAt', now] },
        failures: {
          $cond: [
            activeBlock,
            { $ifNull: ['$failures', 0] },
            {
              $cond: [
                activeWindow,
                {
                  $add: [
                    { $ifNull: ['$failures', 0] },
                    1,
                  ],
                },
                1,
              ],
            },
          ],
        },
      },
    },
    {
      $set: {
        blockedUntil: {
          $cond: [
            activeBlock,
            '$blockedUntil',
            {
              $cond: [
                { $gte: ['$failures', maxFailures] },
                expiry,
                null,
              ],
            },
          ],
        },
        expiresAt: {
          $cond: [
            activeBlock,
            '$expiresAt',
            {
              $cond: [
                { $gte: ['$failures', maxFailures] },
                expiry,
                {
                  $cond: [
                    activeWindow,
                    '$expiresAt',
                    expiry,
                  ],
                },
              ],
            },
          ],
        },
      },
    },
  ]

  try {
    await LoginAttempt.updateOne(
      { key },
      pipeline,
      {
        upsert: true,
        updatePipeline: true,
      },
    )
  } catch (err) {
    // Handle simultaneous creation of the same counter.
    if (err.code !== 11000) {
      throw err
    }

    await LoginAttempt.updateOne(
      { key },
      pipeline,
      {
        updatePipeline: true,
      },
    )
  }
}

// Record failures against both the email and IP address.
async function recordFailedLogin(email, ip) {
  const { emailKey, ipKey } = getLoginKeys(email, ip)

  await Promise.all([
    incrementFailure(emailKey, MAX_EMAIL_FAILURES),
    incrementFailure(ipKey, MAX_IP_FAILURES),
  ])
}

// Successful login resets the account counter,
// but does not reset failures from the entire IP address.
async function clearSuccessfulLogin(email, ip) {
  const { emailKey } = getLoginKeys(email, ip)

  await LoginAttempt.deleteOne({
    key: emailKey,
    blockedUntil: null,
  })
}

module.exports = {
  MAX_EMAIL_FAILURES,
  MAX_IP_FAILURES,
  COOLDOWN_SECONDS,
  getRetryAfter,
  recordFailedLogin,
  clearSuccessfulLogin,
}
