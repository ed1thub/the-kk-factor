const { validateCmsQuery } = require('./validateCmsQuery')
const { isObjectId } = require('../utils/listQuery')

// Input validation for user management (T2.28), matching server/docs/openapi.yaml.
const LIST_FIELDS = ['role', 'search', 'page', 'limit']
const ROLES = ['admin', 'editor', 'reader']
const MAX_DAYS = 3650

// The CMS article list has the same search and paging rules, so its checks are reused.
function validateUserQuery(req, res, next) {
  const { role, ...query } = req.query
  const unknown = Object.keys(req.query).find((key) => !LIST_FIELDS.includes(key))
  if (unknown) return res.status(400).json({ error: `Unknown query field: ${unknown}` })
  if (role !== undefined && !ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role' })
  res.locals.userQuery = { ...validateCmsQuery(query), role }
  return next()
}

function validateUserId(req, res, next) {
  if (!isObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }
  return next()
}

function validateRoleChange(req, res, next) {
  const body = req.body ?? {}
  if (Object.keys(body).join() !== 'role' || !ROLES.includes(body.role)) {
    return res.status(400).json({ error: 'Send only role: admin, editor or reader' })
  }
  return next()
}

function validateSuspension(req, res, next) {
  const body = req.body ?? {}
  const { days } = body
  const valid = days === null || (Number.isInteger(days) && days >= 1 && days <= MAX_DAYS)
  if (Object.keys(body).join() !== 'days' || !valid) {
    return res.status(400).json({ error: `Send only days: 1 to ${MAX_DAYS}, or null for no end date` })
  }
  return next()
}

// An Admin who locks themselves out by mistake could not undo it.
function refuseOwnAccount(req, res, next) {
  if (req.params.id.toLowerCase() === String(req.user._id)) {
    return res.status(409).json({ error: 'You cannot suspend or delete your own account' })
  }
  return next()
}

module.exports = { validateUserQuery, validateUserId, validateRoleChange, validateSuspension, refuseOwnAccount }
