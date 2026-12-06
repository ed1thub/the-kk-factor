const http = require('node:http')
const { io: connect } = require('socket.io-client')
const { attachRealtimeSpike, SOCKET_PATH } = require('../src/realtime/realtimeSpike')

const ALLOWED_ORIGIN = 'https://allowed.example'

describe('T1.17 real-time spike endpoint', () => {
  let httpServer
  let ioServer
  let url
  const clients = []

  // Opens a client and resolves once it is connected (or rejects on connect_error).
  function openClient({ origin = ALLOWED_ORIGIN, transports = ['websocket'] } = {}) {
    const client = connect(url, {
      path: SOCKET_PATH,
      transports,
      extraHeaders: { origin },
      reconnection: false,
      forceNew: true,
    })
    clients.push(client)
    return new Promise((resolve, reject) => {
      client.on('connect', () => resolve(client))
      client.on('connect_error', reject)
    })
  }

  beforeEach(async () => {
    httpServer = http.createServer()
    ioServer = attachRealtimeSpike(httpServer, { allowedOrigins: [ALLOWED_ORIGIN] })
    await new Promise((resolve) => httpServer.listen(0, resolve))
    url = `http://localhost:${httpServer.address().port}`
  })

  afterEach(async () => {
    clients.splice(0).forEach((client) => client.close())
    await new Promise((resolve) => ioServer.close(resolve))
  })

  it('acknowledges a ping with the server time and transport', async () => {
    const client = await openClient()
    const reply = await client.timeout(2000).emitWithAck('spike:ping')

    expect(typeof reply.serverTime).toBe('number')
    expect(reply.transport).toBe('websocket')
  })

  it('also works over HTTP long-polling', async () => {
    const client = await openClient({ transports: ['polling'] })
    const reply = await client.timeout(2000).emitWithAck('spike:ping')

    expect(reply.transport).toBe('polling')
  })

  it('broadcasts a published update to every connected client', async () => {
    const publisher = await openClient()
    const listener = await openClient()
    const received = new Promise((resolve) => listener.once('spike:update', resolve))

    const ack = await publisher.timeout(2000).emitWithAck('spike:publish')
    const update = await received

    expect(update.sequence).toBe(ack.sequence)
    expect(typeof update.serverTime).toBe('number')
  })

  it('ignores a second publish from the same client within 200 ms', async () => {
    const publisher = await openClient()
    const first = await publisher.timeout(2000).emitWithAck('spike:publish')

    await expect(publisher.timeout(300).emitWithAck('spike:publish')).rejects.toThrow('operation has timed out')
    expect(first.sequence).toBe(1)
  })

  it('replays updates missed during a short disconnection', async () => {
    const publisher = await openClient()
    const listener = connect(url, {
      path: SOCKET_PATH,
      transports: ['websocket'],
      extraHeaders: { origin: ALLOWED_ORIGIN },
      forceNew: true,
    })
    clients.push(listener)
    const received = []
    listener.on('spike:update', (update) => received.push(update.sequence))
    await new Promise((resolve) => listener.once('connect', resolve))

    // The first update arrives normally and gives the client a recovery offset.
    const first = await publisher.timeout(2000).emitWithAck('spike:publish')
    await new Promise((resolve) => setTimeout(resolve, 100))

    // Drop the low-level connection, publish while the listener is away, then let it reconnect.
    // reconnectionDelayMax keeps the reconnection after the publish below.
    listener.io.reconnectionDelay(400)
    listener.io.reconnectionDelayMax(400)
    listener.io.randomizationFactor(0)
    const disconnected = new Promise((resolve) => listener.once('disconnect', resolve))
    const reconnected = new Promise((resolve) => listener.io.once('reconnect', resolve))
    listener.io.engine.close()
    await disconnected
    await new Promise((resolve) => setTimeout(resolve, 100))
    const missed = await publisher.timeout(2000).emitWithAck('spike:publish')
    await reconnected
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(listener.recovered).toBe(true)
    expect(received).toEqual([first.sequence, missed.sequence])
  })

  it('refuses connections from other origins', async () => {
    await expect(openClient({ origin: 'https://evil.example' })).rejects.toThrow('websocket error')
  })

  it('refuses an empty Origin header', async () => {
    await expect(openClient({ origin: '' })).rejects.toThrow('websocket error')
  })

  it('allows long-polling without an Origin header, as a same-origin browser request', async () => {
    const client = connect(url, { path: SOCKET_PATH, transports: ['polling'], reconnection: false, forceNew: true })
    clients.push(client)
    await new Promise((resolve, reject) => {
      client.on('connect', resolve)
      client.on('connect_error', reject)
    })
    const reply = await client.timeout(2000).emitWithAck('spike:ping')

    expect(reply.transport).toBe('polling')
  })

  it('refuses long-polling from a foreign Origin', async () => {
    await expect(openClient({ origin: 'https://evil.example', transports: ['polling'] })).rejects.toThrow('xhr poll error')
  })
})
