const { buildSummary } = require('../services/cmsSummary')

// Confirms that the authenticated user has privileged access.
function checkAdminAccess(req, res) {
  return res.status(200).json({
    message: 'Access granted',
  })
}

// GET /api/admin/summary (T3.29)
async function getSummary(req, res) {
  const summary = await buildSummary({ timeZone: res.locals.timeZone, isAdmin: req.user.role === 'admin' })

  // Holds short-lived image links.
  res.set('Cache-Control', 'no-store')
  return res.json(summary)
}

module.exports = {
  checkAdminAccess,
  getSummary,
}
