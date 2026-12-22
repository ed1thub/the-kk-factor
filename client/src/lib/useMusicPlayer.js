import { useEffect, useRef, useState } from 'react'
import { getTracks, shuffled } from './music.js'

const FAILED = 'This track cannot be played right now. Press Play to try again, or pick another track.'
const RESTART_AFTER_S = 3 // Previous restarts a track that has played longer than this

// Owns the audio element and all music state. Called once, above the routes (PlayerProvider).
// The caller renders <audio {...audioProps} /> unconditionally on first render.
// state: loading | unavailable | idle | connecting | playing | paused | failed
export function useMusicPlayer() {
  const audioRef = useRef(null)
  const askedRef = useRef(false) // the track list is loaded or on its way
  const urlsRef = useRef(new Map()) // track id -> signed URL; replaced when the URLs expire
  const loadRef = useRef(0) // goes up on every new load, pause or exit, so a late answer is dropped
  const refreshedRef = useRef(false) // fresh URLs were already asked for since it last played
  const startAtRef = useRef(0) // where to start once the audio knows its length
  const [tracks, setTracks] = useState([]) // all music, API order
  const [order, setOrder] = useState([]) // all music or one playlist, restored when shuffle goes off
  const [queue, setQueue] = useState([]) // play order
  const [track, setTrack] = useState(null)
  const [state, setState] = useState('loading')
  const [direction, setDirection] = useState(1) // 1 forward, -1 back: the side a new track arrives from
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolumeState] = useState(0.7)
  const [muted, setMuted] = useState(false)
  const [canSetVolume, setCanSetVolume] = useState(true)
  const [shuffle, setShuffle] = useState(false)
  const [repeat, setRepeat] = useState('off') // off | all | one

  const live = state === 'playing' || state === 'connecting'

  function select(next) {
    setTrack(next)
    setTime(0)
    setDuration(next.durationSeconds ?? 0)
  }

  useEffect(() => {
    let active = true
    const audio = audioRef.current
    // iPhone and iPad ignore volume set by a page, and iOS 15 and later only undo it a moment later.
    const probe = document.createElement('audio')
    probe.volume = 0.5
    const timer = setTimeout(() => active && setCanSetVolume(probe.volume === 0.5), 100)
    return () => {
      active = false
      clearTimeout(timer)
      release(audio)
    }
  }, [])

  useEffect(() => {
    audioRef.current.volume = volume
    audioRef.current.muted = muted
  }, [volume, muted])

  // The music page calls this, so other pages never ask for tracks. After a failure the next visit asks again.
  function open() {
    if (askedRef.current) return
    askedRef.current = true
    setState('loading')
    getTracks()
      .then((list) => {
        urlsRef.current = new Map(list.map((item) => [item.id, item.audioUrl]))
        setTracks(list)
        setOrder(list)
        setQueue(list)
        if (list.length) select(list[0])
        setState('idle')
      })
      .catch(() => {
        askedRef.current = false
        setState('unavailable')
      })
  }

  function release(audio = audioRef.current) {
    loadRef.current += 1
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }

  function fail() {
    release()
    setState('failed')
  }

  function resume() {
    audioRef.current.play().catch((error) => {
      // The browser wants another press. Other reasons are a newer load (harmless) or the error event.
      if (error.name === 'NotAllowedError') setState('paused')
    })
  }

  function load(id, at) {
    const url = urlsRef.current.get(id)
    if (!url) return fail()
    loadRef.current += 1
    startAtRef.current = at
    setState('connecting')
    audioRef.current.src = url
    resume()
  }

  function play(next, way = queue.indexOf(next) < queue.indexOf(track) ? -1 : 1) {
    setDirection(way)
    refreshedRef.current = false
    select(next)
    load(next.id, 0)
  }

  // A signed URL may have expired: get fresh ones once and carry on from the same second.
  async function recover() {
    if (refreshedRef.current) return fail()
    refreshedRef.current = true
    const at = time
    loadRef.current += 1
    const asked = loadRef.current
    setState('connecting')
    const fresh = await getTracks().catch(() => [])
    if (loadRef.current !== asked) return
    urlsRef.current = new Map(fresh.map((item) => [item.id, item.audioUrl]))
    load(track.id, at)
  }

  function pause() {
    if (!live) return
    loadRef.current += 1
    audioRef.current.pause()
    setState('paused')
  }

  function toggle() {
    const audio = audioRef.current
    if (live) pause()
    else if (state === 'idle') play(track)
    else if (audio.error || !audio.getAttribute('src')) {
      refreshedRef.current = false
      recover()
    } else resume()
  }

  // Next and Previous wrap round, so neither is ever a dead button.
  function step(by) {
    play(queue[(queue.indexOf(track) + by + queue.length) % queue.length], by)
  }

  function seek(seconds) {
    const audio = audioRef.current
    if (audio.readyState) audio.currentTime = seconds
    else startAtRef.current = seconds
    setTime(seconds)
  }

  function previous() {
    if (time > RESTART_AFTER_S) seek(0)
    else step(-1)
  }

  function onEnded() {
    const last = queue.indexOf(track) === queue.length - 1
    if (repeat === 'one') resume() // playing an ended track starts it again from 0
    else if (last && repeat === 'off') setState('paused')
    else step(1)
  }

  function remove(item) {
    if (queue.length < 2) return
    if (item === track) {
      const at = queue.indexOf(item)
      const next = queue[at + 1] ?? queue[0]
      if (live) play(next)
      else {
        release()
        select(next)
        setState('idle')
      }
    }
    setQueue(queue.filter((other) => other !== item))
  }

  // list holds objects from `tracks`, each once.
  function playList(list) {
    setOrder(list)
    setQueue(shuffle ? shuffled(list, list[0]) : list)
    play(list[0], 1)
  }

  // Back from a playlist, or from removals, without touching the sound.
  function showAll() {
    setOrder(tracks)
    setQueue(shuffle ? shuffled(tracks, track) : tracks)
  }

  function toggleShuffle() {
    setQueue(shuffle ? order.filter((item) => queue.includes(item)) : shuffled(queue, track))
    setShuffle(!shuffle)
  }

  function cycleRepeat() {
    setRepeat({ off: 'all', all: 'one', one: 'off' }[repeat])
  }

  function setVolume(value) {
    setVolumeState(value)
    setMuted(value === 0)
  }

  function toggleMute() {
    if (muted && volume === 0) setVolumeState(0.7)
    setMuted(!muted)
  }

  const audioProps = {
    ref: audioRef,
    preload: 'none',
    onLoadedMetadata: ({ currentTarget: audio }) => {
      if (Number.isFinite(audio.duration)) setDuration(audio.duration)
      if (startAtRef.current) audio.currentTime = startAtRef.current
    },
    onTimeUpdate: ({ currentTarget: audio }) => {
      // Emptying or loading the element also reports 0, which would lose the place to carry on from.
      if (audio.readyState) setTime(audio.currentTime)
    },
    onPlaying: () => {
      refreshedRef.current = false
      setState('playing')
    },
    onWaiting: () => setState('connecting'),
    // Also fired when headphones are unplugged or another app takes over the sound, and after a failed
    // link, where recover() is already asking for a new one.
    onPause: ({ currentTarget: audio }) => {
      if (audio.paused && !audio.ended && !audio.error && audio.getAttribute('src')) setState('paused')
    },
    onEnded,
    onError: ({ currentTarget: audio }) => {
      if (audio.getAttribute('src') && live) recover()
    },
  }

  return {
    audioProps, tracks, queue, track, state, live, direction, time, duration,
    message: state === 'failed' ? FAILED : '',
    volume, canSetVolume, muted, shuffle, repeat,
    open, play, pause, toggle, next: () => step(1), previous, seek, remove,
    setVolume, toggleMute, toggleShuffle, cycleRepeat, playList, showAll,
  }
}
