const { databaseStatus } = require('../config/db')

// GET /api/health
// Reports whether the API is running and whether it can reach the database.
// Deliberately returns no version numbers, environment names or other internal details.
// The one exception is the short git commit, which the deploy workflow writes to build.json
// so its smoke test can wait for the new release instead of the old container (T2.15).
// The file does not exist locally, so commit is null there.
let commit = null
try {
  commit = require('../../build.json').commit
} catch {
  // No build.json: not a deployed build.
}

function getHealth(req, res) {
  res.json({
    status: 'ok',
    database: databaseStatus(),
    commit,
  })
}

module.exports = { getHealth }
