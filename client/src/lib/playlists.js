import { apiFetch, apiGet } from './api.js'

// A Reader's own playlists (T2.05 API, T2.08 screen). `tracks` holds track IDs in play order.
const PATH = '/api/playlists'

// The API returns at most this many playlists, so a later one would never be seen again.
export const MAX_PLAYLISTS = 100

export function getPlaylists() {
  return apiGet(PATH)
}

const ERRORS = {
  400: 'This was not accepted. A track may have been removed. Reload the page and try again.',
  401: 'Your session has ended. Log in again to change your playlists.',
  403: 'Your account cannot save playlists.',
  404: 'This playlist no longer exists. Reload the page.',
  429: 'Too many requests. Wait a minute, then try again.',
}

// Throws an Error whose message can be shown to the user.
async function send(path, method, body) {
  const response = await apiFetch(path, {
    method,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => null)
  if (response?.ok) return method === 'DELETE' ? undefined : response.json()
  if (method === 'DELETE' && response?.status === 404) return undefined // already deleted
  throw new Error(ERRORS[response?.status] ?? 'The server could not be reached. Please try again.')
}

export function createPlaylist(name, tracks) {
  return send(PATH, 'POST', { name, tracks })
}

// shortcut: `tracks` replaces the whole list, so the last of two open tabs wins; needs an API change if readers notice.
export function updatePlaylist(id, fields) {
  return send(`${PATH}/${id}`, 'PATCH', fields)
}

export function deletePlaylist(id) {
  return send(`${PATH}/${id}`, 'DELETE')
}

// The tracks of a playlist in its order. The API allows a track twice; the player's queue does not.
export function tracksOf(playlist, tracks) {
  return [...new Set(playlist.tracks)].map((id) => tracks.find((track) => track.id === id)).filter(Boolean)
}

// Works on the stored IDs, so one the page does not know keeps its place.
export function swapped(ids, a, b) {
  return ids.map((id) => (id === a ? b : id === b ? a : id))
}
