// Base URL of the API.
// Local development: leave VITE_API_BASE_URL empty. Vite proxies /api to the Express server.
// Staging: also empty. Static Web Apps forwards /api to the linked App Service (docs/staging.md).
// The ?. lets the Node test runner load this file, where import.meta.env does not exist.
export const BASE_URL = import.meta.env?.VITE_API_BASE_URL ?? ''

// One refresh at a time: requests that fail together, and the session restore in
// AuthProvider, wait for the same refresh, so the server never sees the same refresh token
// twice (it ends the session on reuse, T2.15). Resolves with the refresh Response.
let refreshing

export function refreshTokens() {
  refreshing ??= fetch(`${BASE_URL}/api/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
  }).finally(() => {
    refreshing = undefined
  })
  return refreshing
}

// The access cookie lasts 15 minutes. When a request is refused with 401, the tokens are
// refreshed once and the request is sent again, so a long CMS session keeps working (T2.15).
export async function apiFetch(path, options = {}) {
  const send = () =>
    fetch(`${BASE_URL}${path}`, {
      ...options,
      credentials: 'include', // auth tokens travel in httpOnly cookies (T1.09)
    })

  let response = await send()
  if (response.status === 401 && !path.startsWith('/api/auth/') && (await refreshTokens().then((r) => r.ok, () => false))) {
    response = await send()
  }
  return response
}

export async function apiGet(path) {
  const response = await apiFetch(path)
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }
  return response.json()
}
