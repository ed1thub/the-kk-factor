import { apiFetch, apiGet } from './api.js'

// Query string for GET /api/radio/stations; empty filters are left out.
export function stationQuery({ q, tag }) {
  const params = new URLSearchParams()
  if (q?.trim()) params.set('q', q.trim())
  if (tag) params.set('tag', tag)
  const query = params.toString()
  return query ? `?${query}` : ''
}

// Addresses to try in order: the https stream, then the HTTPS proxy (T2.03) when there is one.
export function streamSources(station) {
  return [station.streamUrl, station.proxyStreamUrl].filter(Boolean)
}

// "AU | jazz, news | MP3, 128 kbps", leaving out what Radio Browser does not know.
export function stationMeta({ countryCode, tags, codec, bitrate }) {
  const format = [codec, bitrate && `${bitrate} kbps`].filter(Boolean).join(', ')
  return [countryCode, tags.slice(0, 3).join(', '), format].filter(Boolean).join(' | ')
}

export async function searchStations(filters) {
  return (await apiGet(`/api/radio/stations${stationQuery(filters)}`)).items
}

export async function getFeaturedStations() {
  return (await apiGet('/api/radio/stations/featured')).items
}

// Lets Radio Browser rank popular stations. Playback never waits on it or fails because of it.
export async function countClick(id) {
  try {
    await apiFetch(`/api/radio/stations/${id}/click`, { method: 'POST' })
  } catch {
    // Ignored on purpose.
  }
}
