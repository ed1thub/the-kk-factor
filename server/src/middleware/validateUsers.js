const { validateCmsQuery } = require('./validateCmsQuery')

// Input validation for user management (T2.28), matching server/docs/openapi.yaml.
const LIST_FIELDS = ['search', 'page', 'limit']
const ROLES = ['admin', 'editor', 'reader']

// The CMS article list has the same search and paging rules, so its checks are reused.
function validateUserQuery(req, res, next) {
  const unknown = Object.keys(req.query).find((key) => !LIST_FIELDS.includes(key))
  if (unknown) return res.status(400).json({ error: `Unknown query field: ${unknown}` })
  res.locals.userQuery = validateCmsQuery(req.query)
  return next()
}

function validateRoleChange(req, res, next) {
  if (!/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }
  const body = req.body ?? {}
  if (Object.keys(body).join() !== 'role' || !ROLES.includes(body.role)) {
    return res.status(400).json({ error: 'Send only role: admin, editor or reader' })
  }
  return next()
}

module.exports = { validateUserQuery, validateRoleChange }
