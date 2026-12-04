// Role test accounts for security testing (T1.24).
//
// Public registration only creates Readers, so the Admin and Editor accounts needed for
// role tests (TC-03-07 to TC-03-09) come from this script, as the test plan requires.
//
//   node scripts/testAccounts.js create --yes --app-service-env
//   node scripts/testAccounts.js remove --yes --app-service-env
//
// Run it from the App Service SSH console in /home/site/wwwroot (see docs/staging.md, Section 8),
// or locally with `npm run test-accounts -- create`.
//
// Safety:
// - It only ever touches the three fixed accounts below, all on the reserved example.com domain.
// - "create" makes the missing accounts and gives every account a new random password. The
//   passwords are printed once, in the console of the person running it, and never stored
//   or logged anywhere else. Existing sessions of these accounts are revoked.
// - "remove" deletes the three accounts and their sessions after testing.
// - With NODE_ENV=production it refuses to run without --yes.

const crypto = require('node:crypto')
const mongoose = require('mongoose')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const { describeTarget, loadAppServiceSettings } = require('./seed')

const TEST_ACCOUNTS = [
  { name: 'TC03 Test Admin', email: 'tc03.admin@example.com', role: 'admin' },
  { name: 'TC03 Test Editor', email: 'tc03.editor@example.com', role: 'editor' },
  { name: 'TC03 Test Reader', email: 'tc03.reader@example.com', role: 'reader' },
]

const TEST_EMAILS = TEST_ACCOUNTS.map((account) => account.email)

// 24 random bytes give a 32-character password, well inside the 8 character to 72 byte rule.
function generatePassword() {
  return crypto.randomBytes(24).toString('base64url')
}

// Creates the missing accounts and sets a new random password and the intended role on all three.
// Returns the passwords so the caller can show them once.
async function createAccounts({ makePassword = generatePassword } = {}) {
  const results = []

  for (const account of TEST_ACCOUNTS) {
    const password = makePassword()
    const passwordHash = await User.hashPassword(password)
    const existing = await User.findOne({ email: account.email }).select('_id').lean()

    if (existing) {
      await User.updateOne(
        { _id: existing._id },
        { $set: { name: account.name, role: account.role, passwordHash } },
      )
      // A new password must not leave old sessions working.
      await RefreshSession.deleteMany({ userId: existing._id })
      results.push({ ...account, password, status: 'password reset' })
    } else {
      await User.create({ ...account, passwordHash })
      results.push({ ...account, password, status: 'created' })
    }
  }

  return results
}

// Deletes the three test accounts and their sessions.
async function removeAccounts() {
  const users = await User.find({ email: { $in: TEST_EMAILS } }).select('_id').lean()
  const ids = users.map((user) => user._id)

  await RefreshSession.deleteMany({ userId: { $in: ids } })
  const result = await User.deleteMany({ _id: { $in: ids }, email: { $in: TEST_EMAILS } })

  return result.deletedCount
}

function printPasswords(results) {
  console.log('')
  console.log('[test-accounts] Passwords are shown ONCE. Share them privately; never commit or post them.')
  for (const { role, email, password, status } of results) {
    console.log(`  ${role.padEnd(6)}  ${email.padEnd(24)}  ${password}  (${status})`)
  }
  console.log('[test-accounts] When staging verification is finished, run the "remove" command.')
}

async function main() {
  const command = process.argv[2]

  if (!['create', 'remove'].includes(command)) {
    throw new Error('Usage: node scripts/testAccounts.js <create|remove> [--yes] [--app-service-env]')
  }

  if (process.argv.includes('--app-service-env')) {
    loadAppServiceSettings()
  }

  // Loaded after the settings above, because env.js reads process.env once.
  const env = require('../src/config/env')

  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI is not set. Copy server/.env.example to server/.env.')
  }

  if (env.isProduction && !process.argv.includes('--yes')) {
    throw new Error(
      `NODE_ENV is production. To ${command} test accounts on ${describeTarget(env.mongodbUri)}, run again with --yes.`,
    )
  }

  console.log(`[test-accounts] ${command} on ${describeTarget(env.mongodbUri)}`)
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 })

  try {
    if (command === 'create') {
      printPasswords(await createAccounts())
    } else {
      console.log(`[test-accounts] Removed ${await removeAccounts()} test account(s).`)
    }
  } finally {
    await mongoose.disconnect()
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`[test-accounts] Failed: ${err.message}`)
    process.exitCode = 1
  })
}

module.exports = { TEST_ACCOUNTS, TEST_EMAILS, generatePassword, createAccounts, removeAccounts }
