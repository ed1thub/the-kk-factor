const env = require('../config/env')

// Protect state-changing requests against cross-site request forgery.
function validateOrigin(req, res, next) {
  const origin = req.get('Origin')

  if (!origin || !env.clientOrigins.includes(origin)) {
    return res.status(403).json({
      error: 'Forbidden origin',
    })
  }

  return next()
}

module.exports = validateOrigin
