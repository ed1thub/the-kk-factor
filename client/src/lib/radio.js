import { preconnect } from 'react-dom'
import { apiFetch, apiGet } from './api.js'

export const REGIONS = [
  { key: 'au', label: 'Australia', country: 'AU' },
  { key: 'us', label: 'US', country: 'US' },
  { key: 'world', label: 'World', country: null },
]

export const GENRES = ['Pop', 'News', 'Jazz', 'Rock', 'Talk', 'Classical']

// Query string for GET /api/radio/stations; empty filters are left out.
export function stationQuery({ q, tag, country, limit }) {
  const params = new URLSearchParams()
  if (q?.trim()) params.set('q', q.trim())
  if (tag?.trim()) params.set('tag', tag.trim())
  if (country) params.set('country', country)
  if (limit) params.set('limit', String(limit))
  const query = params.toString()
  return query ? `?${query}` : ''
}

// World asks for 50 and drops AU and US stations, so it is not mostly home-country stations.
export async function loadRegion(region, { q, tag } = {}) {
  if (region.country) {
    return (await apiGet(`/api/radio/stations${stationQuery({ q, tag, country: region.country, limit: 30 })}`)).items ?? []
  }
  const items = (await apiGet(`/api/radio/stations${stationQuery({ q, tag, limit: 50 })}`)).items ?? []
  return items.filter((s) => s.countryCode !== 'AU' && s.countryCode !== 'US').slice(0, 30)
}

// The song title the server reads from the stream: a string, null when the server answered with
// no usable title, or undefined when the check itself failed (so callers keep the last title).
export async function getNowPlaying(id) {
  try {
    const { title } = await apiGet(`/api/radio/stations/${encodeURIComponent(id)}/now-playing`)
    return typeof title === 'string' && title.trim() ? title.trim() : null
  } catch {
    return undefined
  }
}

// Hero: the first non-HLS station, or the first station if all are HLS. Then two side, then the rest.
export function pickHero(featured) {
  const hero = featured.find((s) => !s.hls) ?? featured[0]
  const others = featured.filter((s) => s !== hero)
  return { hero, side: others.slice(0, 2), rest: others.slice(2) }
}

// Dark colours that give AA contrast (4.5:1 or better) against white text.
const TILE_COLOURS = ['#1d4ed8', '#7c3aed', '#be185d', '#0f766e', '#15803d', '#b45309', '#b91c1c', '#334155']

// Same name, same colour every time, so a station tile does not change between renders.
export function tileColour(name) {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return TILE_COLOURS[hash % TILE_COLOURS.length]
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

// Tile caption: "Jazz" from the first tag, or the country when Radio Browser has no tags.
export function tagLine({ tags, countryCode }) {
  const tag = tags?.[0]
  return tag ? tag.charAt(0).toUpperCase() + tag.slice(1) : countryCode ?? ''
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

// Opens the connection to a stream's server early (on hover or focus), so Play starts sooner.
export function warmUp(station) {
  try {
    if (station.streamUrl) preconnect(new URL(station.streamUrl).origin)
  } catch {
    // A malformed address only loses the head start.
  }
}
