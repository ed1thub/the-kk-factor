const env = require('../config/env')

let diagnosticCaptured = false

// Temporary opt-in staging diagnostic for the T1.09 follow-up.
// Remove this middleware after confirming the Azure proxy chain.
function proxyDiagnostic(req, res, next) {
  const diagnosticToken = process.env.PROXY_DIAGNOSTIC_TOKEN

  if (
    env.isProduction &&
    diagnosticToken &&
    !diagnosticCaptured &&
    req.get('X-Proxy-Diagnostic') === diagnosticToken
  ) {
    diagnosticCaptured = true

    console.info('[proxy-diagnostic]', JSON.stringify({
      forwardedFor: req.get('X-Forwarded-For') || null,
      clientIp: req.get('X-Client-IP') || null,
      expressIp: req.ip || null,
      expressIps: req.ips,
      socketAddress: req.socket.remoteAddress || null,
    }))
  }

  return next()
}

module.exports = proxyDiagnostic
