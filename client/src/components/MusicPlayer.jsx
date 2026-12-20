import { formatTime } from "../lib/music";
import { StationArt } from "./StationTile";

const ICONS = {
  previous: "M7 5h2.5v14H7zM19 5v14l-9-7z",
  play: "M8 5.5v13l11-6.5z",
  pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z",
  next: "M5 5l9 7-9 7zM14.5 5H17v14h-2.5z",
};

function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

const STATUS = { connecting: "Loading...", playing: "Playing", paused: "Paused", idle: "Ready to play" };

// Draws the player; everything it knows or does comes from useMusicPlayer.
export default function MusicPlayer({ player }) {
  const { queue, track, state, live, time, duration, volume, muted } = player;
  const { licence } = track;
  const now = Math.min(time, duration);

  // The pressed button goes away with its row, so focus moves to the neighbouring track.
  function remove(event, item) {
    const row = event.currentTarget.closest("li");
    (row.nextElementSibling ?? row.previousElementSibling).querySelector("button").focus();
    player.remove(item);
  }

  return (
    <div className="music-layout">
      <section className="music-player" aria-label="Music player">
        <div className="music-now">
          <StationArt station={{ name: track.title }} className="music-art" />
          <div className="music-text">
            <p className="music-status" role="status">
              {player.message || STATUS[state]}
              <span className="visually-hidden">: {track.title}</span>
            </p>
            <h2>{track.title}</h2>
            <p>{track.artist}</p>
          </div>
        </div>

        <label className="music-slider">
          Seek
          <input
            type="range"
            min="0"
            max={Math.floor(duration)}
            value={Math.floor(now)}
            aria-valuetext={`${formatTime(now)} of ${formatTime(duration)}`}
            disabled={!duration || state === "idle" || state === "failed"}
            onChange={(event) => player.seek(Number(event.target.value))}
          />
        </label>
        <p className="music-time">{formatTime(now)} / {formatTime(duration)}</p>

        <div className="music-controls">
          <button type="button" aria-label="Previous track" onClick={player.previous}><Icon name="previous" /></button>
          <button type="button" className="music-play" aria-label={live ? "Pause" : "Play"} onClick={player.toggle}>
            <Icon name={live ? "pause" : "play"} />
          </button>
          <button type="button" aria-label="Next track" onClick={player.next}><Icon name="next" /></button>
        </div>

        <div className="music-options">
          <button type="button" aria-pressed={player.shuffle} onClick={player.toggleShuffle}>Shuffle</button>
          {/* Three states, so the name says which one; aria-pressed has only two. */}
          <button type="button" className={player.repeat === "off" ? undefined : "is-on"} onClick={player.cycleRepeat}>
            Repeat: {player.repeat}
          </button>
          <button type="button" aria-pressed={muted} onClick={player.toggleMute}>Mute</button>
        </div>

        {player.canSetVolume ? (
          <label className="music-slider">
            Volume
            <input
              type="range"
              min="0"
              max="100"
              value={muted ? 0 : Math.round(volume * 100)}
              onChange={(event) => player.setVolume(Number(event.target.value) / 100)}
            />
          </label>
        ) : (
          <p className="music-note">Use the buttons on your device to change the volume.</p>
        )}

        <p className="music-note">
          Licence: {licence.name} |{" "}
          <a href={licence.sourceUrl} target="_blank" rel="noopener noreferrer">
            Source<span className="visually-hidden"> (opens in a new tab)</span>
          </a>
          {licence.attribution && ` | ${licence.attribution}`}
        </p>
      </section>

      <section className="music-queue" aria-labelledby="music-queue-title">
        <h2 id="music-queue-title">Queue</h2>
        <ol>
          {queue.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="music-pick"
                aria-current={item === track ? "true" : undefined}
                onClick={() => player.play(item)}
              >
                <strong>{item.title}</strong>
                <small>{item.artist} | {formatTime(item.durationSeconds)}</small>
              </button>
              <button
                type="button"
                className="music-remove"
                aria-label={`Remove ${item.title} from queue`}
                disabled={queue.length < 2}
                onClick={(event) => remove(event, item)}
              >
                &times;
              </button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
