describe('Temporary proxy diagnostics', () => {
  let proxyDiagnostic
  let env
  let logSpy
  let next
  let originalToken

  function makeRequest(token) {
    const headers = {
      'x-proxy-diagnostic': token,
      'x-forwarded-for': '203.0.113.5:54321',
      'x-client-ip': '203.0.113.5',
    }

    return {
      get: jest.fn(name => headers[name.toLowerCase()]),
      ip: '203.0.113.5:54321',
      ips: ['203.0.113.5:54321'],
      socket: {
        remoteAddress: '127.0.0.1',
      },
    }
  }

  beforeEach(() => {
    jest.resetModules()

    originalToken = process.env.PROXY_DIAGNOSTIC_TOKEN
    delete process.env.PROXY_DIAGNOSTIC_TOKEN

    env = require('../src/config/env')
    env.isProduction = true

    proxyDiagnostic = require('../src/middleware/proxyDiagnostic')

    logSpy = jest.spyOn(console, 'info')
      .mockImplementation(() => {})

    next = jest.fn()
  })

  afterEach(() => {
    if (originalToken === undefined) {
      delete process.env.PROXY_DIAGNOSTIC_TOKEN
    } else {
      process.env.PROXY_DIAGNOSTIC_TOKEN = originalToken
    }

    jest.restoreAllMocks()
  })

  it('does not log when diagnostics are disabled', () => {
    proxyDiagnostic(makeRequest('test-token'), {}, next)

    expect(logSpy).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledTimes(1)
  })

  it('does not log outside production mode', () => {
    env.isProduction = false
    process.env.PROXY_DIAGNOSTIC_TOKEN = 'test-token'

    proxyDiagnostic(makeRequest('test-token'), {}, next)

    expect(logSpy).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledTimes(1)
  })

  it('does not log ordinary or unauthorised requests', () => {
    process.env.PROXY_DIAGNOSTIC_TOKEN = 'test-token'

    proxyDiagnostic(makeRequest(undefined), {}, next)
    proxyDiagnostic(makeRequest('incorrect-token'), {}, next)

    expect(logSpy).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledTimes(2)
  })

  it('logs only the approved IP information', () => {
    process.env.PROXY_DIAGNOSTIC_TOKEN = 'test-token'

    proxyDiagnostic(makeRequest('test-token'), {}, next)

    expect(logSpy).toHaveBeenCalledTimes(1)

    const [label, data] = logSpy.mock.calls[0]

    expect(label).toBe('[proxy-diagnostic]')

    expect(JSON.parse(data)).toEqual({
      forwardedFor: '203.0.113.5:54321',
      clientIp: '203.0.113.5',
      expressIp: '203.0.113.5:54321',
      expressIps: ['203.0.113.5:54321'],
      socketAddress: '127.0.0.1',
    })

    expect(data).not.toContain('test-token')
    expect(next).toHaveBeenCalledTimes(1)
  })

  it('captures only one authorised request per process', () => {
    process.env.PROXY_DIAGNOSTIC_TOKEN = 'test-token'

    proxyDiagnostic(makeRequest('test-token'), {}, next)
    proxyDiagnostic(makeRequest('test-token'), {}, next)

    expect(logSpy).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledTimes(2)
  })
})
