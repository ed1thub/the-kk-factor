import { apiGet } from './api.js'

// Licensed demo tracks (T2.05). Each audioUrl is signed and stops working after about 15 minutes.
export function getTracks() {
  return apiGet('/api/tracks')
}

export const MUSIC_STATUS = { connecting: 'Loading', playing: 'Playing', paused: 'Paused', idle: 'Ready to play' }

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '0:00'
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

// The current track first, then the others in random order (Fisher-Yates).
export function shuffled(tracks, current) {
  const rest = tracks.filter((track) => track !== current)
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j], rest[i]]
  }
  return [current, ...rest]
}
