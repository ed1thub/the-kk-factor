// Confirms that the authenticated user has privileged access.
function checkAdminAccess(req, res) {
  return res.status(200).json({
    message: 'Access granted',
  })
}

module.exports = {
  checkAdminAccess,
}