// TEMPORARY (T1.17 spike): a small Socket.IO endpoint used to measure real-time
// delivery on Azure staging. It is attached only when REALTIME_SPIKE=true and is
// removed in the spike report PR. The real live updates feature is built in Sprint 3.
const { Server } = require('socket.io')

// Static Web Apps only forwards /api/* to the linked API, so the socket path sits under /api.
const SOCKET_PATH = '/api/socket.io'

// Each connection may publish at most one test update every 200 ms.
const PUBLISH_INTERVAL_MS = 200

function attachRealtimeSpike(httpServer, { allowedOrigins }) {
  const io = new Server(httpServer, {
    path: SOCKET_PATH,
    serveClient: false,
    maxHttpBufferSize: 1024, // messages are tiny; reject anything larger
    cors: { origin: allowedOrigins },
    // Refuse handshakes and upgrades from pages that are not our own front end.
    // Browsers always send Origin on WebSocket and cross-origin requests, but not on a
    // same-origin GET, which is how long-polling starts through Static Web Apps.
    // So a missing Origin is allowed and a foreign Origin is refused.
    allowRequest: (req, callback) => {
      const origin = req.headers.origin
      callback(null, origin === undefined || allowedOrigins.includes(origin))
    },
    // Lets a client that reconnects within 2 minutes receive the updates it missed (FR-08).
    connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000 },
  })

  let sequence = 0

  io.on('connection', (socket) => {
    let lastPublishAt = 0

    // Round-trip check: the client measures the time until this acknowledgement arrives.
    socket.on('spike:ping', (ack) => {
      if (typeof ack !== 'function') return
      ack({ serverTime: Date.now(), transport: socket.conn.transport.name })
    })

    // Broadcast check: every connected client receives the update.
    socket.on('spike:publish', (ack) => {
      const now = Date.now()
      if (now - lastPublishAt < PUBLISH_INTERVAL_MS) return
      lastPublishAt = now

      sequence += 1
      io.emit('spike:update', { sequence, serverTime: now })
      if (typeof ack === 'function') ack({ sequence })
    })
  })

  return io
}

module.exports = { attachRealtimeSpike, SOCKET_PATH, PUBLISH_INTERVAL_MS }
