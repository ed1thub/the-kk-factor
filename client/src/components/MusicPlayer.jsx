import { useLayoutEffect, useRef } from "react";
import { MUSIC_STATUS, formatTime } from "../lib/music";
import { tileColour } from "../lib/radio";
import { Equaliser, StationArt } from "./StationTile";

const FILLED = {
  previous: "M6 5.5h2.2v13H6zM19 5.5v13l-9.6-6.5z",
  play: "M8 5.5v13l11-6.5z",
  pause: "M7 5.5h3.6v13H7zM13.4 5.5H17v13h-3.6z",
  next: "M5 5.5l9.6 6.5L5 18.5zM15.8 5.5H18v13h-2.2z",
};
const LINES = {
  shuffle: "M3 7h3.2c2 0 3.2 1 4.2 2.7l2.4 4.6c1 1.7 2.2 2.7 4.2 2.7H21M3 17h3.2c1.5 0 2.6-.6 3.4-1.6M13.6 8.6C14.4 7.6 15.5 7 17 7h4M18 4l3 3-3 3M18 14l3 3-3 3",
  repeat: "M4 11V9.5A3.5 3.5 0 0 1 7.5 6H20M17 3l3 3-3 3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H4M7 21l-3-3 3-3",
  remove: "M7 7l10 10M17 7L7 17",
  up: "M6 14.5l6-6 6 6",
  down: "M6 9.5l6 6 6-6",
  speaker: "M4 9.5v5h3.5l4.5 4v-13l-4.5 4z",
  low: "M15.2 9.2a4 4 0 0 1 0 5.6",
  high: "M17.8 6.6a7.6 7.6 0 0 1 0 10.8",
  off: "M15.5 9.5l5 5M20.5 9.5l-5 5",
};

export function Icon({ names }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      {names.map((name) => (
        <path key={name} d={FILLED[name] ?? LINES[name]} className={FILLED[name] ? undefined : "music-line"} />
      ))}
    </svg>
  );
}

// An icon whose name pops up on hover, on keyboard focus, and while a finger holds it.
export function IconButton({ label, tip = label, className = "", children, ...props }) {
  return (
    <button type="button" aria-label={label} className={`music-icon ${className}`} {...props}>
      {children}
      <span className="music-tip" aria-hidden="true">{tip}</span>
    </button>
  );
}

// A real range input (keyboard, screen reader, touch) under a drawn track. The drawing moves with
// transform only, so it stays smooth between the audio's four updates a second.
function Slider({ label, value, max, smooth = false, ...props }) {
  const share = max ? value / max : 0;
  return (
    <span className={`music-slider ${smooth ? "is-smooth" : ""}`}>
      <span className="music-track" aria-hidden="true">
        <span className="music-fill" style={{ transform: `scaleX(${share})` }} />
      </span>
      {/* Thumb at the right end, path pulled left: overflow on the left never makes the page scroll. */}
      <span className="music-thumb-path" aria-hidden="true" style={{ transform: `translateX(${(share - 1) * 100}%)` }}>
        <span className="music-thumb" />
      </span>
      <input type="range" aria-label={label} min="0" max={Math.floor(max)} value={Math.floor(value)} {...props} />
    </span>
  );
}

// Rows glide to their new places after a shuffle or a removal, so the eye can follow them.
function useGlide(queue) {
  const listRef = useRef(null);
  const topsRef = useRef(new Map());
  useLayoutEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tops = new Map();
    for (const row of listRef.current.children) {
      const top = row.offsetTop;
      const moved = (topsRef.current.get(row.dataset.id) ?? top) - top;
      tops.set(row.dataset.id, top);
      if (moved && !still) {
        row.animate([{ transform: `translateY(${moved}px)` }, { transform: "none" }], {
          duration: 280,
          easing: "cubic-bezier(0.77, 0, 0.175, 1)", // --ease-in-out
        });
      }
    }
    topsRef.current = tops;
  }, [queue]);
  return listRef;
}

// Draws the player; everything it knows or does comes from useMusicPlayer. Children go beside the queue.
export default function MusicPlayer({ player, children }) {
  const { queue, track, state, live, time, duration, volume, muted, repeat } = player;
  const now = Math.min(time, duration);
  const loud = muted ? 0 : Math.round(volume * 100);
  const listRef = useGlide(queue);

  // The pressed button goes away with its row, so focus moves to the neighbouring track.
  function remove(event, item) {
    const row = event.currentTarget.closest("li");
    (row.nextElementSibling ?? row.previousElementSibling).querySelector("button").focus();
    player.remove(item);
  }

  // The pressed button goes away, so focus moves to a track.
  function showAll(event) {
    event.currentTarget.closest("section").querySelector(".music-pick").focus();
    player.showAll();
  }

  return (
    <>
      <section
        className={`music-player is-${state}`}
        aria-label="Music player"
        style={{ "--tile": tileColour(track.title), "--from": player.direction }}
      >
        <div className="music-stage" aria-hidden="true">
          <span className="music-glow" />
          {/* Keyed: a new track arrives as a new record, from the side it was asked for. */}
          <div className="music-cover" key={track.id}>
            <span className="music-disc"><span className="music-spin" /></span>
            <span className="music-sleeve">{Array.from(track.title)[0]}</span>
          </div>
        </div>

        <div className="music-panel-main">
          <div className="music-text" key={track.id}>
            <h2>{track.title}</h2>
            <p>{track.artist}</p>
          </div>
          <p className={player.message ? "music-status" : "music-status visually-hidden"} role="status">
            {player.message || `${MUSIC_STATUS[state]}: ${track.title}`}
          </p>

          <Slider
            label="Seek"
            value={now}
            max={duration}
            smooth={state === "playing"}
            aria-valuetext={`${formatTime(now)} of ${formatTime(duration)}`}
            disabled={!duration || state === "idle" || state === "failed"}
            onChange={(event) => player.seek(Number(event.target.value))}
          />
          <p className="music-times">
            <span>{formatTime(now)}</span>
            <span>{formatTime(duration)}</span>
          </p>

          <div className="music-controls">
            <IconButton label="Shuffle" aria-pressed={player.shuffle} onClick={player.toggleShuffle}>
              <Icon names={["shuffle"]} />
            </IconButton>
            <IconButton label="Previous track" onClick={player.previous}><Icon names={["previous"]} /></IconButton>
            <IconButton label={live ? "Pause" : "Play"} className="music-play" onClick={player.toggle}>
              <span className="music-ring" />
              <span className="music-swap" data-shown={!live}><Icon names={["play"]} /></span>
              <span className="music-swap" data-shown={live}><Icon names={["pause"]} /></span>
            </IconButton>
            <IconButton label="Next track" onClick={player.next}><Icon names={["next"]} /></IconButton>
            {/* Three states, so the name says which one; aria-pressed has only two. */}
            <IconButton label={`Repeat: ${repeat}`} className={repeat === "off" ? "" : "is-on"} onClick={player.cycleRepeat}>
              <Icon names={["repeat"]} />
              {repeat === "one" && <span className="music-one" aria-hidden="true">1</span>}
            </IconButton>
          </div>

          <div className="music-volume">
            <IconButton label="Mute" tip={muted ? "Unmute" : "Mute"} aria-pressed={muted} onClick={player.toggleMute}>
              <Icon names={["speaker", ...(loud === 0 ? ["off"] : loud > 50 ? ["low", "high"] : ["low"])]} />
            </IconButton>
            {player.canSetVolume ? (
              <Slider label="Volume" value={loud} max={100} onChange={(event) => player.setVolume(Number(event.target.value) / 100)} />
            ) : (
              <p className="music-note">Use the buttons on your device to change the volume.</p>
            )}
          </div>
        </div>
      </section>

      <div className="music-lists">
        <section className="music-queue" aria-labelledby="music-queue-title">
          <h2 id="music-queue-title">Queue</h2>
          {/* The role looks redundant, but VoiceOver in Safari drops the list when it has no markers. */}
          <ol ref={listRef} role="list">
            {queue.map((item) => (
              <li key={item.id} data-id={item.id}>
                <button
                  type="button"
                  className="music-pick"
                  aria-current={item === track ? "true" : undefined}
                  onClick={() => player.play(item)}
                >
                  <span className="music-thumbnail">
                    <StationArt station={{ name: item.title }} />
                    {item === track && state === "playing" && <Equaliser />}
                  </span>
                  <span className="music-pick-text">
                    <strong>{item.title}</strong>
                    <small>{item.artist}</small>
                  </span>
                  <span className="music-length">{formatTime(item.durationSeconds)}</span>
                </button>
                <IconButton
                  label={`Remove ${item.title} from queue`}
                  tip="Remove"
                  disabled={queue.length < 2}
                  onClick={(event) => remove(event, item)}
                >
                  <Icon names={["remove"]} />
                </IconButton>
              </li>
            ))}
          </ol>
          {queue.length < player.tracks.length && (
            <button type="button" className="music-button" onClick={showAll}>Show all music</button>
          )}
        </section>
        {children}
      </div>
    </>
  );
}
