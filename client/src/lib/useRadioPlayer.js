import { useEffect, useRef, useState } from 'react'
import { countClick, getNowPlaying, streamSources } from './radio.js'

const POLL_MS = 30_000
const RETRY_MS = [1000, 2000, 4000] // wait before each of the three reconnect attempts (FR-03)
const SILENT_MS = 10_000 // a stream that sends nothing for this long counts as lost (T1.16 limit)
const STEADY_MS = 30_000 // only playing this long earns three new attempts, so a flapping stream still ends
const wasSteady = (since) => since !== null && Date.now() - since >= STEADY_MS
export const NOT_AVAILABLE = 'This station is not available right now.'
export const NO_HLS = 'This browser cannot play this station yet.'

// One live station at a time. Called once, above the routes (PlayerProvider).
// The caller must render <audio ref={audioRef} preload="none" /> unconditionally on first render:
// listeners attach once on mount, so an element added later gets none.
export function useRadioPlayer() {
  const audioRef = useRef(null)
  const sourcesRef = useRef([])
  const stationRef = useRef(null) // the current station, read by late callbacks
  const pollRef = useRef(null)
  const timerRef = useRef(null) // the silence limit, or the wait before a reconnect: never both
  const attemptRef = useRef(0)
  const playingSinceRef = useRef(null)
  const [station, setStation] = useState(null)
  const [state, setState] = useState('idle')
  const [message, setMessage] = useState('')
  const [title, setTitle] = useState(null)

  function stopPoll() {
    clearInterval(pollRef.current)
    pollRef.current = null
  }

  function setTimer(action, ms) {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(action, ms)
  }

  function clearTimer() {
    clearTimeout(timerRef.current)
    timerRef.current = null
  }

  function release(audio = audioRef.current) {
    sourcesRef.current = []
    clearTimer()
    stopPoll()
    closeStream(audio)
  }

  function closeStream(audio) {
    if (!audio) return
    audio.pause()
    audio.removeAttribute('src')
    audio.load() // closes the connection, so a live stream stops downloading
  }

  function fail(text) {
    release()
    setState('failed')
    setMessage(text)
  }

  function playNext() {
    const audio = audioRef.current
    const next = sourcesRef.current.shift()
    if (!next) return reconnect()
    playingSinceRef.current = null
    setTimer(playNext, SILENT_MS)
    audio.src = next
    audio.play().catch(() => {
      // A failed stream also fires the error event, which moves on to the next address.
    })
  }

  // Every address failed: wait, then try them all again. The title poll keeps running meanwhile.
  function reconnect() {
    if (wasSteady(playingSinceRef.current)) attemptRef.current = 0
    const wait = RETRY_MS[attemptRef.current]
    if (!wait) return fail(`Station unavailable after ${RETRY_MS.length} attempts.`)
    attemptRef.current += 1
    closeStream(audioRef.current) // so a late event from the dead stream is not a second failure
    setState('connecting')
    setMessage(`Connection lost. Reconnecting, attempt ${attemptRef.current} of ${RETRY_MS.length}...`)
    setTimer(() => {
      sourcesRef.current = streamSources(stationRef.current)
      playNext()
    }, wait)
  }

  function connect(next) {
    sourcesRef.current = streamSources(next)
    if (!sourcesRef.current.length) return fail(NOT_AVAILABLE)
    attemptRef.current = 0
    setState('connecting')
    setMessage('')
    startPoll() // asked while the stream buffers, so the title shows as playback starts
    playNext()
  }

  function startPoll() {
    if (pollRef.current) return // "playing" fires again after a buffering stall
    const { id } = stationRef.current
    let failures = 0
    const ask = () =>
      getNowPlaying(id).then((text) => {
        // A late answer for a station that is no longer current is dropped. One failed check
        // (undefined) keeps the last title instead of flickering to "Live"; two in a row clear it.
        if (stationRef.current?.id !== id || !pollRef.current) return
        failures = text === undefined ? failures + 1 : 0
        if (text !== undefined) setTitle(text)
        else if (failures >= 2) setTitle(null)
      })
    pollRef.current = setInterval(ask, POLL_MS)
    ask()
  }

  // Listeners go on the caller's element; the element is captured so cleanup can still stop it.
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return undefined
    const onPlaying = () => {
      clearTimer()
      playingSinceRef.current ??= Date.now()
      sourcesRef.current = [] // a drop from here on is a reconnect, starting from the first address
      setState('playing')
      startPoll()
    }
    // No src means we emptied it on purpose; otherwise try the next address (or reconnect).
    // Live radio has no end, so "ended" means the server closed the stream.
    const onLost = () => {
      if (audio.getAttribute('src')) playNext()
    }
    // The buffer ran dry. Often it refills by itself; a dead network sends no error, only silence.
    const onWaiting = () => {
      if (!timerRef.current && audio.getAttribute('src')) setTimer(playNext, SILENT_MS)
    }
    // Also fired when headphones are unplugged or another app takes over the sound. After our own
    // pause() the src is already gone when this event arrives, so it does nothing then.
    const onPause = () => {
      if (audio.paused && !audio.ended && !audio.error && audio.getAttribute('src')) {
        release(audio)
        setState('paused')
      }
    }
    audio.addEventListener('playing', onPlaying)
    audio.addEventListener('error', onLost)
    audio.addEventListener('ended', onLost)
    audio.addEventListener('waiting', onWaiting)
    audio.addEventListener('pause', onPause)
    return () => {
      audio.removeEventListener('playing', onPlaying)
      audio.removeEventListener('error', onLost)
      audio.removeEventListener('ended', onLost)
      audio.removeEventListener('waiting', onWaiting)
      audio.removeEventListener('pause', onPause)
      stationRef.current = null
      release(audio)
    }
    // Runs once: the handlers only use refs and state setters, which never change.
  }, [])

  function play(next) {
    release()
    stationRef.current = next
    setStation(next)
    setTitle(null)
    if (!audioRef.current) return fail(NOT_AVAILABLE) // no <audio> rendered: fail clearly, do not throw
    // No hls.js (T2.04): it needs a wider CSP, and a browser without native HLS gets a clear message.
    if (next.hls && !audioRef.current.canPlayType('application/vnd.apple.mpegurl')) return fail(NO_HLS)
    countClick(next.id)
    connect(next)
  }

  // Pausing live radio closes the stream; resuming reconnects to the live point.
  function pause() {
    if (state !== 'playing' && state !== 'connecting') return
    release()
    setState('paused')
  }

  function resume() {
    if (station) connect(station)
  }

  return { audioRef, station, state, message, title, play, pause, resume }
}
