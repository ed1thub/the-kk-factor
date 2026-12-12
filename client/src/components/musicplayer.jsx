import { useCallback, useEffect, useRef, useState } from "react";
import { getSampleTracks } from "../lib/music";
import "./musicplayer.css";

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

export default function MusicPlayer() {
  const audioRef = useRef(null);
  const [queue, setQueue] = useState(getSampleTracks);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.7);
  const [isMuted, setIsMuted] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState("off");
  const [showQueue, setShowQueue] = useState(false);
  const [error, setError] = useState("");

  const currentTrack = queue[currentIndex];

  const playTrack = useCallback(() => {
    if (!audioRef.current || !currentTrack) return;
    setError("");
    setIsLoading(true);
    setIsPlaying(true);
  }, [currentTrack]);

  const pauseTrack = useCallback(() => {
    setIsLoading(false);
    setIsPlaying(false);
  }, []);

  const togglePlay = useCallback(() => {
    if (isPlaying) pauseTrack();
    else playTrack();
  }, [isPlaying, pauseTrack, playTrack]);

  const nextTrack = useCallback(() => {
    if (!queue.length) return;

    let nextIndex;
    if (isShuffle && queue.length > 1) {
      do {
        nextIndex = Math.floor(Math.random() * queue.length);
      } while (nextIndex === currentIndex);
    } else if (currentIndex < queue.length - 1) {
      nextIndex = currentIndex + 1;
    } else if (repeatMode === "all") {
      nextIndex = 0;
    } else {
      setIsPlaying(false);
      return;
    }

    setCurrentIndex(nextIndex);
    setCurrentTime(0);
  setDuration(0);
  setIsLoading(true);
    setError("");
  }, [queue.length, isShuffle, currentIndex, repeatMode]);

  const previousTrack = useCallback(() => {
    if (!queue.length) return;

    if (currentTime > 3) {
      if (audioRef.current) audioRef.current.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    setCurrentIndex(currentIndex > 0 ? currentIndex - 1 : queue.length - 1);
    setCurrentTime(0);
    setDuration(0);
    setIsLoading(true);
    setError("");
  }, [queue.length, currentIndex, currentTime]);

  const handleEnded = useCallback(() => {
    const audio = audioRef.current;
    if (
      (repeatMode === "one" || (repeatMode === "all" && queue.length === 1)) &&
      audio
    ) {
      audio.currentTime = 0;
      setIsLoading(true);
      audio.play().catch(() => {
        setIsLoading(false);
        setIsPlaying(false);
        setError("Unable to play this track. Please try again.");
      });
      return;
    }
    nextTrack();
  }, [repeatMode, queue.length, nextTrack]);

  const handleSeek = (event) => {
    const newTime = Number(event.target.value);
    if (!audioRef.current) return;
    audioRef.current.currentTime = newTime;
    setCurrentTime(newTime);
  };

  const handleVolume = (event) => {
    const newVolume = Number(event.target.value);
    setVolume(newVolume);
    setIsMuted(newVolume === 0);
  };

  const toggleMute = () => {
    if (isMuted && volume === 0) setVolume(0.7);
    setIsMuted((muted) => !muted);
  };
  const toggleShuffle = () => setIsShuffle((value) => !value);
  const cycleRepeat = () => {
    setRepeatMode((mode) =>
      mode === "off" ? "all" : mode === "all" ? "one" : "off"
    );
  };

  const removeFromQueue = (indexToRemove) => {
    if (queue.length <= 1) return;

    setQueue((previousQueue) =>
      previousQueue.filter((_, index) => index !== indexToRemove)
    );

    if (indexToRemove < currentIndex) {
      setCurrentIndex((index) => index - 1);
    } else if (indexToRemove === currentIndex) {
      setCurrentIndex(currentIndex >= queue.length - 1 ? 0 : currentIndex);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setIsLoading(true);
    }
  };

  const selectTrack = (index) => {
    setCurrentIndex(index);
    setCurrentTime(0);
    setDuration(0);
    setError("");
    setIsLoading(true);
    setIsPlaying(true);
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

    audio.pause();
    audio.src = currentTrack.audioUrl;
    audio.load();
  }, [currentTrack]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

    if (!isPlaying) {
      audio.pause();
      return;
    }

    audio.play().catch(() => {
      setIsLoading(false);
      setIsPlaying(false);
      setError("Unable to play this track. Please try again.");
    });
  }, [isPlaying, currentTrack]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = isMuted;
  }, [volume, isMuted]);

  useEffect(() => {
    function handleKeyDown(event) {
      const target = event.target;
      const isInteractive =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLButtonElement ||
        target instanceof HTMLAnchorElement ||
        target?.isContentEditable;

      if (isInteractive || event.altKey || event.ctrlKey || event.metaKey)
        return;

      if (event.code === "Space") {
        event.preventDefault();
        togglePlay();
      } else if (event.code === "ArrowRight" && audioRef.current) {
        event.preventDefault();
        audioRef.current.currentTime = Math.min(
          audioRef.current.currentTime + 10,
          duration
        );
      } else if (event.code === "ArrowLeft" && audioRef.current) {
        event.preventDefault();
        audioRef.current.currentTime = Math.max(
          audioRef.current.currentTime - 10,
          0
        );
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [togglePlay, duration]);

  if (!currentTrack) {
    return (
      <section className="music-player" aria-label="Music player">
        <p>Your queue is empty.</p>
      </section>
    );
  }

  return (
    <section
      className={`music-player${isPlaying ? " is-playing" : ""}`}
      aria-label="Music player"
    >
      <audio
        ref={audioRef}
        onTimeUpdate={(event) =>
          setCurrentTime(event.currentTarget.currentTime)
        }
        onLoadedMetadata={(event) =>
          setDuration(event.currentTarget.duration)
        }
        onCanPlay={() => setIsLoading(false)}
        onPlaying={() => {
          setIsLoading(false);
          setIsPlaying(true);
          setError("");
        }}
        onWaiting={() => {
          if (isPlaying) setIsLoading(true);
        }}
        onEnded={handleEnded}
        onError={() => {
          setIsLoading(false);
          setIsPlaying(false);
          setError("This audio track could not be loaded.");
        }}
        preload="metadata"
      />

      <div className="music-player__header">
        <div>
          <p className="music-player__eyebrow">THE KK FACTOR · AUDIO</p>
          <h2>The listening room</h2>
        </div>
        <button
          type="button"
          className="music-player__queue-toggle"
          onClick={() => setShowQueue((visible) => !visible)}
          aria-expanded={showQueue}
          aria-controls="music-player-queue"
        >
          <span className="music-player__queue-count">{queue.length}</span>
          <span>{showQueue ? "Hide queue" : "View queue"}</span>
        </button>
      </div>

      <div
        className="music-player__feature"
        aria-live="polite"
        aria-busy={isLoading}
      >
        <div
          className={`music-player__art music-player__art--${currentIndex % 3}`}
          aria-hidden="true"
        >
          <span className="music-player__art-mark">KK</span>
          <span className="music-player__art-caption">THE LISTENING ROOM</span>
          <span className="music-player__art-number">
            SIDE A · 0{currentIndex + 1}
          </span>
        </div>
        <div className="music-player__track-info">
          <p className="music-player__now-playing">
            <span className="music-player__status-dot" />
            {isLoading
              ? "LOADING AUDIO"
              : isPlaying
                ? "NOW PLAYING"
                : "READY TO PLAY"}
          </p>
          <h3>{currentTrack.title}</h3>
          <p>{currentTrack.artist}</p>
          <span className="music-player__album">{currentTrack.album}</span>
          <div className="music-player__visualizer" aria-hidden="true">
            {Array.from({ length: 24 }, (_, index) => (
              <i key={index} />
            ))}
          </div>
        </div>
      </div>

      {error && (
        <p className="music-player__error" role="alert">
          {error}
        </p>
      )}

      <div className="music-player__progress">
        <div className="music-player__progress-label">
          <span>TRACK POSITION</span>
          <span>{currentTrack.duration}</span>
        </div>
        <label className="visually-hidden" htmlFor="music-seek">
          Track position
        </label>
        <input
          id="music-seek"
          type="range"
          min="0"
          max={duration || 0}
          step="1"
          value={Math.min(currentTime, duration || 0)}
          onChange={handleSeek}
          disabled={!duration}
        />
        <div className="music-player__time">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      <div className="music-player__controls">
        <button
          type="button"
          className={isShuffle ? "is-active" : ""}
          onClick={toggleShuffle}
          aria-pressed={isShuffle}
          aria-label="Toggle shuffle"
          title="Shuffle"
        >
          ⇄
        </button>
        <button
          type="button"
          onClick={previousTrack}
          aria-label="Previous track"
          title="Previous track"
        >
          |◀
        </button>
        <button
          type="button"
          className="music-player__play"
          onClick={togglePlay}
          aria-label={isPlaying ? "Pause" : "Play"}
          title={isPlaying ? "Pause" : "Play"}
        >
          {isPlaying ? "Ⅱ" : "▶"}
        </button>
        <button
          type="button"
          onClick={nextTrack}
          aria-label="Next track"
          title="Next track"
        >
          ▶|
        </button>
        <button
          type="button"
          className={repeatMode !== "off" ? "is-active" : ""}
          onClick={cycleRepeat}
          aria-pressed={repeatMode !== "off"}
          aria-label={`Repeat mode: ${repeatMode}`}
          title={`Repeat: ${repeatMode}`}
        >
          {repeatMode === "one" ? "↻¹" : "↻"}
        </button>
      </div>

      <div className="music-player__footer">
        <p>DEMO ONLY · SAMPLE AUDIO, NOT THE PRODUCTION CATALOGUE</p>
        <div className="music-player__volume">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? "Unmute" : "Mute"}
            title={isMuted ? "Unmute" : "Mute"}
          >
            {isMuted || volume === 0 ? "Muted" : "Volume"}
          </button>
          <label className="visually-hidden" htmlFor="music-volume">
            Volume
          </label>
          <input
            id="music-volume"
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={isMuted ? 0 : volume}
            onChange={handleVolume}
          />
        </div>
      </div>

      <div
        className="music-player__queue"
        id="music-player-queue"
        hidden={!showQueue}
      >
        <h3>Up next</h3>
        <ul>
          {queue.map((track, index) => (
            <li
              key={track.id}
              className={index === currentIndex ? "is-current" : ""}
            >
              <button
                type="button"
                className="music-player__queue-track"
                onClick={() => selectTrack(index)}
                aria-current={index === currentIndex ? "true" : undefined}
              >
                <span>{track.title}</span>
                <small>{track.artist}</small>
              </button>
              <button
                type="button"
                className="music-player__remove"
                onClick={() => removeFromQueue(index)}
                disabled={queue.length <= 1}
                aria-label={`Remove ${track.title} from queue`}
                title="Remove from queue"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      </div>

      <p className="music-player__keyboard-help">
        Keyboard: Space to play/pause · ← and → to seek 10 seconds
      </p>
    </section>
  );
}
