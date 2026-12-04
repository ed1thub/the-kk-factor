const { isIP } = require('node:net')
const { URL } = require('node:url')

// Convert a forwarded address into a validated, consistent IP.
// Preserve plain IPv6 addresses and strip ports only when unambiguous.
function normalizeClientIp(value) {
  if (typeof value !== 'string') {
    return null
  }

  let ip = value.trim()

  // Bracketed IPv6 with an optional source port.
  const bracketed = ip.match(/^\[([^\]]+)\](?::(\d{1,5}))?$/)

  if (bracketed) {
    ip = bracketed[1]

    if (
      isIP(ip) !== 6 ||
      (bracketed[2] && Number(bracketed[2]) > 65535)
    ) {
      return null
    }
  } else if (!isIP(ip)) {
    // IPv4 with a source port.
    const ipv4WithPort = ip.match(
      /^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/,
    )

    if (
      !ipv4WithPort ||
      Number(ipv4WithPort[2]) > 65535
    ) {
      return null
    }

    ip = ipv4WithPort[1]
  }

  const version = isIP(ip)

  if (version === 4) {
    return ip
  }

  if (version !== 6 || ip.includes('%')) {
    return null
  }

  // Canonicalise equivalent IPv6 representations.
  const canonical = new URL(`http://[${ip}]/`)
    .hostname.slice(1, -1)

  // Convert IPv4-mapped IPv6 into ordinary IPv4.
  const mapped = canonical.match(
    /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/,
  )

  if (mapped) {
    const high = parseInt(mapped[1], 16)
    const low = parseInt(mapped[2], 16)

    return [
      high >> 8,
      high & 255,
      low >> 8,
      low & 255,
    ].join('.')
  }

  return canonical
}

// Express selects the client address using its trusted proxy setting.
// Never select an address directly from an untrusted request header.
function getClientIp(req) {
  const ip = normalizeClientIp(req.ip)

  if (!ip) {
    const err = new Error('Invalid client IP address')
    err.status = 400
    throw err
  }

  return ip
}

module.exports = {
  normalizeClientIp,
  getClientIp,
}
