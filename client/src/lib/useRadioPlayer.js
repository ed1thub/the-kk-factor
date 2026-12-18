import { useEffect, useRef, useState } from 'react'
import { countClick, getNowPlaying, streamSources } from './radio.js'

const POLL_MS = 30_000
export const NOT_AVAILABLE = 'This station is not available right now.'
export const NO_HLS = 'This browser cannot play this station yet.'

// One live station at a time, shared by the radio page and the home mini player.
// The caller must render <audio ref={audioRef} preload="none" /> unconditionally on first render:
// listeners attach once on mount, so an element added later gets none.
export function useRadioPlayer() {
  const audioRef = useRef(null)
  const sourcesRef = useRef([])
  const stationRef = useRef(null) // the current station's id, read by late callbacks
  const pollRef = useRef(null)
  const [station, setStation] = useState(null)
  const [state, setState] = useState('idle')
  const [message, setMessage] = useState('')
  const [title, setTitle] = useState(null)

  function stopPoll() {
    clearInterval(pollRef.current)
    pollRef.current = null
  }

  function release(audio = audioRef.current) {
    sourcesRef.current = []
    stopPoll()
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
    if (!next) return fail(NOT_AVAILABLE)
    audio.src = next
    audio.play().catch(() => {
      // A failed stream also fires the error event, which moves on to the next address.
    })
  }

  function connect(next) {
    sourcesRef.current = streamSources(next)
    setState('connecting')
    setMessage('')
    // Ask for the title while the stream buffers, so it shows as playback starts; not for a
    // station with no address, which fails at once.
    if (sourcesRef.current.length) startPoll()
    playNext()
  }

  function startPoll() {
    if (pollRef.current) return // "playing" fires again after a buffering stall
    const id = stationRef.current
    let failures = 0
    const ask = () =>
      getNowPlaying(id).then((text) => {
        // A late answer for a station that is no longer current is dropped. One failed check
        // (undefined) keeps the last title instead of flickering to "Live"; two in a row clear it.
        if (stationRef.current !== id || !pollRef.current) return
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
      setState('playing')
      startPoll()
    }
    // No src means we emptied it on purpose; otherwise try the next address (or fail).
    const onError = () => {
      if (audio.getAttribute('src')) playNext()
    }
    audio.addEventListener('playing', onPlaying)
    audio.addEventListener('error', onError)
    return () => {
      audio.removeEventListener('playing', onPlaying)
      audio.removeEventListener('error', onError)
      stationRef.current = null
      release(audio) // the reader left: stop the stream (a player that keeps going is T2.07)
    }
    // Runs once: the handlers only use refs and state setters, which never change.
  }, [])

  function play(next) {
    release()
    stationRef.current = next.id
    setStation(next)
    setTitle(null)
    if (!audioRef.current) return fail(NOT_AVAILABLE) // no <audio> rendered: fail clearly, do not throw
    // Chrome and Firefox need hls.js for most HLS streams (decided in T2.04); Safari plays them natively.
    if (next.hls && !audioRef.current.canPlayType('application/vnd.apple.mpegurl')) return fail(NO_HLS)
    countClick(next.id)
    connect(next)
  }

  // Pausing live radio closes the stream; resuming reconnects to the live point.
  function pause() {
    release()
    setState('paused')
  }

  function resume() {
    if (station) connect(station)
  }

  function stop() {
    release()
    stationRef.current = null
    setStation(null)
    setState('idle')
    setMessage('')
    setTitle(null)
  }

  return { audioRef, station, state, message, title, play, pause, resume, stop }
}
