const VALID_ROLES = ['admin', 'editor', 'reader']

// Restrict access to authenticated users with permitted roles.
function authorize(...allowedRoles) {
  if (
    allowedRoles.length === 0 ||
    allowedRoles.some(role => !VALID_ROLES.includes(role))
  ) {
    throw new Error('Invalid authorization role configuration')
  }

  return function (req, res, next) {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
      })
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Insufficient role permissions',
      })
    }

    return next()
  }
}

module.exports = authorize
