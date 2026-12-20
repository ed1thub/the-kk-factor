import { stationMeta } from "../lib/radio";
import { StationArt } from "./StationTile";

function statusLine({ state, message, title }) {
  if (state === "failed") return message;
  if (state === "connecting") return message || "Connecting...";
  if (state === "paused") return "Paused";
  return title ? `Now playing: ${title}` : "Live";
}

// Floating, frosted bar for the current station. It stays in the page while closed so it can slide out.
export default function NowPlayingBar({ player, onTryAnother }) {
  const { station, state, pause, resume } = player;
  const open = station !== null && state !== "idle";
  const live = state === "playing" || state === "connecting";
  const line = statusLine(player);

  return (
    <div className="now-playing" role="region" aria-label="Now playing" hidden={!open}>
      {station && (
        <>
          <StationArt key={station.id} station={station} className="now-playing-art" />
          <div className="now-playing-text">
            <p className="now-playing-name">
              <strong>{station.name}</strong>
              {state === "playing" && <span className="live-dot" aria-hidden="true" />}
            </p>
            <p className="now-playing-line" role="status">
              {/* The key re-mounts the text so a new title fades in. */}
              <span key={line}>{line}</span>
            </p>
            <p className="now-playing-meta">
              <span>{stationMeta(station)}</span>
              {/* The server already keeps only http(s) homepages; checked again because it is a link. */}
              {/^https?:\/\//i.test(station.homepage ?? "") && (
                <a href={station.homepage} target="_blank" rel="noopener noreferrer">
                  Station website<span className="visually-hidden"> (opens in a new tab)</span>
                </a>
              )}
            </p>
          </div>
          {state === "failed" ? (
            <button type="button" className="now-playing-retry" onClick={onTryAnother}>
              Try another station
            </button>
          ) : (
            <button
              type="button"
              className="now-playing-toggle"
              aria-label={`${live ? "Pause" : "Play"} ${station.name}`}
              onClick={live ? pause : resume}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                {live ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5.5v13l11-6.5z" />}
              </svg>
            </button>
          )}
        </>
      )}
    </div>
  );
}
