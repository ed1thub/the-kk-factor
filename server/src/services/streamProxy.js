const dns = require('node:dns').promises
const net = require('node:net')
const tls = require('node:tls')
const { USER_AGENT } = require('./radioBrowserClient')
const { normalizeClientIp } = require('../utils/clientIp')

// Opens an http or https radio stream (T2.03, T1.16 spike recommendation 3). The HTTPS stream
// proxy itself still only relays http stations (see radioController.streamStation); https is
// here so the now-playing reader can ask an https station for its song titles.
// It uses a raw socket rather than Node's http client because SHOUTcast servers answer with
// "ICY 200 OK", which Node's parser refuses. Connecting to the checked IP address directly
// also means a DNS answer cannot change between the check and the connection.

const CONNECT_TIMEOUT_MS = 8_000
const MAX_HEADER_BYTES = 16 * 1024
// A live stream sends audio continuously; one silent this long has stopped, so its slot is freed.
const IDLE_TIMEOUT_MS = 30_000
// Audio formats browsers play from a plain stream. Playlists (m3u, pls), HLS and web pages
// are refused, so the proxy only ever carries audio.
const AUDIO_TYPES = new Set([
  'audio/mpeg', 'audio/mp3', 'audio/aac', 'audio/aacp', 'audio/x-aac',
  'audio/ogg', 'application/ogg', 'audio/opus', 'audio/webm',
])

class StreamError extends Error {}

// Private, loopback, link-local (including the cloud metadata address 169.254.169.254),
// shared, documentation, multicast and reserved ranges. The proxy never connects to these.
const blocked = new net.BlockList()
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['192.88.99.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(address, prefix, 'ipv4')

// IPv6: only global unicast (2000::/3) is allowed. Inside it, ranges that carry or relay
// another address are refused: Teredo and other IETF special uses (2001::/23, which also covers
// 2001::/32 and ORCHID), documentation (2001:db8::/32) and 6to4 (2002::/16), so a private
// IPv4 address cannot be reached through an IPv6 form. IPv4-mapped forms are turned into IPv4 first.
const globalUnicast = new net.BlockList()
globalUnicast.addSubnet('2000::', 3, 'ipv6')
for (const [address, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16]]) {
  blocked.addSubnet(address, prefix, 'ipv6')
}

function isPublicAddress(value) {
  // Turns an IPv4-mapped IPv6 address (::ffff:127.0.0.1) into plain IPv4 before the check.
  const address = normalizeClientIp(value)
  if (!address) return false
  const family = net.isIP(address)
  if (family === 4) return !blocked.check(address, 'ipv4')
  if (family === 6) return globalUnicast.check(address, 'ipv6') && !blocked.check(address, 'ipv6')
  return false
}

// Resolves the host and returns one address to connect to. Refuses the host if any of its
// addresses is not public, so a name cannot mix a public and a private answer.
async function resolvePublicAddress(hostname, { lookup, isAllowedAddress }) {
  const host = hostname.replace(/^\[|\]$/g, '')
  let addresses
  try {
    addresses = net.isIP(host) ? [host] : (await lookup(host)).map((entry) => entry.address)
  } catch {
    // A DNS failure is an unreachable station, which callers already handle as a StreamError.
    throw new StreamError('The stream address could not be resolved')
  }
  if (!addresses.length || !addresses.every(isAllowedAddress)) {
    throw new StreamError('The stream address is not a public internet address')
  }
  return addresses[0]
}

// Reads the status line and headers. Accepts "HTTP/1.x 200" and SHOUTcast's "ICY 200".
function parseHead(text) {
  const [statusLine, ...lines] = text.split('\r\n')
  const match = /^(?:HTTP\/1\.[01]|ICY) (\d{3})/.exec(statusLine)
  if (!match) throw new StreamError('The station did not answer with HTTP')
  const headers = {}
  for (const line of lines) {
    const colon = line.indexOf(':')
    if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim()
  }
  return { status: Number(match[1]), headers }
}

// Connects to an http or https stream address and waits for its headers.
// Resolves with { contentType, body, headers }, where body is the socket positioned at the audio and
// paused: pipe it, or call resume(), to start the audio.
// Tests pass their own lookup and address check to reach a local test server. An aborted
// signal (the listener left) closes the connection at once.
// icyMetadata asks the station to mix song titles into the audio (read the icy-metaint header).
// connect is replaceable for tests, so they can reach a plain local server.
async function openStream(address, {
  lookup = (host) => dns.lookup(host, { all: true }),
  isAllowedAddress = isPublicAddress,
  signal,
  icyMetadata = false,
  connect = ({ host, port, servername, tls: useTls }) => (useTls ? tls.connect({ host, port, servername }) : net.connect({ host, port })),
} = {}) {
  let url
  try {
    url = new URL(address)
  } catch {
    throw new StreamError('Invalid stream address')
  }
  const secure = url.protocol === 'https:'
  if ((url.protocol !== 'http:' && !secure) || url.username || url.password) {
    throw new StreamError('Only http and https stream addresses are supported')
  }

  // Anyone can list a station in Radio Browser, so system ports (mail, SSH and so on) are refused.
  // Icecast and SHOUTcast use port 80 or a high port such as 8000.
  const port = Number(url.port) || (secure ? 443 : 80)
  if (port !== 80 && port !== 443 && port < 1024) throw new StreamError('The stream port is not allowed')

  const ip = await resolvePublicAddress(url.hostname, { lookup, isAllowedAddress })
  // HTTP/1.0 so the server sends the audio as it is, never in chunked encoding.
  // Icy-MetaData: 0 (the proxy) asks for audio only; 1 (reading a title) asks the station to mix in song titles.
  const request = [
    `GET ${url.pathname}${url.search} HTTP/1.0`,
    `Host: ${url.host}`,
    `User-Agent: ${USER_AGENT}`,
    'Accept: */*',
    `Icy-MetaData: ${icyMetadata ? 1 : 0}`,
    'Connection: close',
    '', '',
  ].join('\r\n')

  return new Promise((resolve, reject) => {
    // The TLS name is the original host, while the socket goes to the checked IP.
    const socket = connect({ host: ip, port, servername: url.hostname, tls: secure })
    let head = Buffer.alloc(0)

    function fail(message) {
      signal?.removeEventListener('abort', onAbort)
      socket.destroy()
      reject(new StreamError(message))
    }
    function onAbort() {
      fail('The listener left')
    }
    if (signal?.aborted) return fail('The listener left')
    signal?.addEventListener('abort', onAbort, { once: true })

    socket.setTimeout(CONNECT_TIMEOUT_MS, () => fail('The station did not answer in time'))
    socket.once('error', (err) => fail(`Connection failed (${err.code || err.message})`))
    socket.once('close', () => fail('The station closed the connection'))
    socket.once(secure ? 'secureConnect' : 'connect', () => socket.write(request))

    socket.on('data', function onData(chunk) {
      head = Buffer.concat([head, chunk])
      const end = head.indexOf('\r\n\r\n')
      if (end === -1) {
        if (head.length > MAX_HEADER_BYTES) fail('The station sent headers that are too long')
        return
      }

      socket.removeListener('data', onData)
      socket.pause()
      let parsed
      try {
        parsed = parseHead(head.subarray(0, end).toString('latin1'))
      } catch (err) {
        return fail(err.message)
      }
      // Redirects are not followed: the new address would not have been checked.
      if (parsed.status !== 200) return fail(`The station answered with status ${parsed.status}`)

      const contentType = (parsed.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
      if (!AUDIO_TYPES.has(contentType)) return fail('The station did not send a supported audio stream')

      socket.removeAllListeners('close')
      socket.removeAllListeners('error')
      socket.on('error', () => socket.destroy())
      socket.setTimeout(IDLE_TIMEOUT_MS, () => socket.destroy())
      const rest = head.subarray(end + 4)
      if (rest.length) socket.unshift(rest)
      signal?.removeEventListener('abort', onAbort)
      resolve({ contentType, body: socket, headers: parsed.headers })
    })
  })
}

module.exports = { openStream, isPublicAddress, parseHead, StreamError, AUDIO_TYPES }
