const { Server: Engine } = require('engine.io')
const { Server } = require('socket.io')

// Real-time events for readers (T3.05, US-11): breaking news and live updates. Event names and
// payloads are in server/docs/openapi.yaml, under /socket.io. Readers only listen: there is no
// handler for anything a client sends, so publishing stays on the authenticated REST endpoints.

// The engine is mounted as an Express route (app.js) instead of being attached to the HTTP server.
// Attached, it would answer before Express, without the security headers, the request limit and the
// Origin check.
const engine = new Engine({
  // Static Web Apps does not carry WebSocket (T1.17).
  transports: ['polling'],
  // Clients only send small connection messages.
  maxHttpBufferSize: 1024,
})

// shortcut: clients and missed events are kept in this process, so this works for one API instance;
// scaling out needs session affinity and a shared adapter (T1.17 report, Section 4).
const io = new Server({ connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000 } })
io.bind(engine)

function handleRealtimeRequest(req, res) {
  engine.handleRequest(req, res)
}

// Call it after the change is saved. The change stands even if nobody can be told about it.
function broadcast(event, payload) {
  try {
    io.emit(event, payload)
  } catch (err) {
    console.error(`[realtime] ${event} was not sent: ${err.message}`)
  }
}

// Takes the CMS response of an article that was just published and sends only its public fields.
// An article without a category is hidden from readers, so it is not announced.
function announceBreakingNews({ isBreaking, id, title, summary, category, publishedAt }) {
  if (isBreaking && category) broadcast('breaking-news', { id, title, summary, category, publishedAt })
}

module.exports = { io, handleRealtimeRequest, broadcast, announceBreakingNews }
