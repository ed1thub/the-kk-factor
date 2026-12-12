// Run with `npm test -w client` (Node's built-in test runner, no extra dependency).
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { apiFetch } from './api.js'
import { refreshSession } from './auth.js'

let calls

// Answers each request with the next status for its path.
function fakeFetch(statusesByPath) {
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options })
    const statuses = statusesByPath[url]
    const status = statuses.shift()
    return { status, ok: status >= 200 && status < 300 }
  }
}

beforeEach(() => {
  calls = []
})

test('refreshes once and retries a request refused with 401', async () => {
  fakeFetch({ '/api/admin/access': [401, 200], '/api/auth/refresh': [200] })

  const response = await apiFetch('/api/admin/access')

  assert.equal(response.status, 200)
  assert.deepEqual(calls.map((call) => call.url), ['/api/admin/access', '/api/auth/refresh', '/api/admin/access'])
  assert.ok(calls.every((call) => call.options.credentials === 'include'))
})

test('returns the 401 when the refresh fails', async () => {
  fakeFetch({ '/api/admin/access': [401], '/api/auth/refresh': [401] })

  const response = await apiFetch('/api/admin/access')

  assert.equal(response.status, 401)
  assert.equal(calls.length, 2)
})

test('sends one refresh for requests refused at the same time', async () => {
  fakeFetch({ '/api/a': [401, 200], '/api/b': [401, 200], '/api/auth/refresh': [200, 200] })

  await Promise.all([apiFetch('/api/a'), apiFetch('/api/b')])

  assert.equal(calls.filter((call) => call.url === '/api/auth/refresh').length, 1)
})

test('never refreshes for the auth endpoints themselves', async () => {
  fakeFetch({ '/api/auth/me': [401] })

  const response = await apiFetch('/api/auth/me')

  assert.equal(response.status, 401)
  assert.equal(calls.length, 1)
})

test('the session restore and a failed request share one refresh', async () => {
  fakeFetch({ '/api/a': [401, 200], '/api/auth/refresh': [200, 200] })
  // Hold the refresh open until both callers have asked for it, as a real network call would.
  const answer = globalThis.fetch
  let release
  const held = new Promise((resolve) => { release = resolve })
  globalThis.fetch = async (url, options) => {
    if (url === '/api/auth/refresh') await held
    return answer(url, options)
  }

  const done = Promise.all([refreshSession(), apiFetch('/api/a')])
  await new Promise((resolve) => setTimeout(resolve, 0))
  release()
  await done

  assert.equal(calls.filter((call) => call.url === '/api/auth/refresh').length, 1)
})

test('refreshSession throws with the status when the refresh is refused', async () => {
  fakeFetch({ '/api/auth/refresh': [401] })

  await assert.rejects(refreshSession(), { status: 401 })
})
