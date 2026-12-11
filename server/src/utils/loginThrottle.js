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

// Atomically increment a failure counter (unchanged while the counter is blocked).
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

  // Returns the counter as it was before this attempt, so the caller can tell whether it
  // was already blocked.
  const options = { upsert: true, updatePipeline: true, returnDocument: 'before' }

  try {
    return await LoginAttempt.findOneAndUpdate({ key }, pipeline, options).lean()
  } catch (err) {
    // Handle simultaneous creation of the same counter.
    if (err.code !== 11000) {
      throw err
    }

    return LoginAttempt.findOneAndUpdate({ key }, pipeline, { ...options, upsert: false }).lean()
  }
}

// Gives back one attempt taken by reserveLoginAttempt, and lifts the block if the
// counter drops below its limit again.
async function releaseAttempt(key, maxFailures) {
  await LoginAttempt.updateOne(
    { key },
    [
      { $set: { failures: { $max: [{ $subtract: [{ $ifNull: ['$failures', 0] }, 1] }, 0] } } },
      { $set: { blockedUntil: { $cond: [{ $lt: ['$failures', maxFailures] }, null, '$blockedUntil'] } } },
    ],
    { updatePipeline: true },
  )
}

// Counts the attempt as a failure before the password is checked (T2.15). Each counter is
// updated in one atomic step, so parallel requests cannot all pass a separate "blocked?"
// check: once five attempts are counted for an email, every later one is refused.
// Returns null when the email or IP was already blocked (nothing stays counted then);
// otherwise the reservation that clearSuccessfulLogin needs.
async function reserveLoginAttempt(email, ip) {
  const { emailKey, ipKey } = getLoginKeys(email, ip)
  const now = Date.now()
  const counters = [
    [emailKey, MAX_EMAIL_FAILURES],
    [ipKey, MAX_IP_FAILURES],
  ]

  const before = await Promise.all(counters.map(([key, max]) => incrementFailure(key, max)))
  const blocked = before.map((doc) => Boolean(doc?.blockedUntil && new Date(doc.blockedUntil).getTime() > now))

  if (!blocked.some(Boolean)) {
    return { emailFailures: (before[0]?.failures ?? 0) + 1 }
  }

  // A blocked counter was not changed; give back the attempt on the other one.
  await Promise.all(
    counters.filter((_, index) => !blocked[index]).map(([key, max]) => releaseAttempt(key, max)),
  )
  return null
}

// A successful login was not a failure: it clears the account counter and gives back the
// attempt reserved on the IP address counter. Other failures from that IP still count.
// The account counter is only cleared when no other failure was counted after this attempt
// (failures still equal the reserved count), so a correct login cannot lift a block that
// parallel wrong guesses set meanwhile (counters do not change while blocked).
async function clearSuccessfulLogin(email, ip, reservation) {
  const { emailKey, ipKey } = getLoginKeys(email, ip)

  await Promise.all([
    LoginAttempt.deleteOne({ key: emailKey, failures: { $lte: reservation.emailFailures } }),
    releaseAttempt(ipKey, MAX_IP_FAILURES),
  ])
}

module.exports = {
  MAX_EMAIL_FAILURES,
  MAX_IP_FAILURES,
  COOLDOWN_SECONDS,
  getRetryAfter,
  reserveLoginAttempt,
  clearSuccessfulLogin,
}
