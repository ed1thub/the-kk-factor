import { Link, useMatch } from "react-router-dom";
import { usePlayers } from "../context/PlayerContext";
import { MUSIC_STATUS } from "../lib/music";
import { stationMeta } from "../lib/radio";
import { StationArt } from "./StationTile";

function radioLine({ state, message, title }) {
  if (state === "failed") return message;
  if (state === "connecting") return message || "Connecting...";
  if (state === "paused") return "Paused";
  return title ? `Now playing: ${title}` : "Live";
}

// First grid tile that is not the failed station, or the hero when there are no other tiles.
function focusAnotherStation(failedId) {
  const other = [...document.querySelectorAll(".station-tile")].find((el) => el.dataset.stationId !== failedId);
  (other ?? document.querySelector(".radio-hero"))?.focus();
}

// Floating, frosted bar for the station or track. It stays in the page while closed so it can slide out.
export default function NowPlayingBar() {
  const { music, radio, source, open, close } = usePlayers();
  const onMusicPage = useMatch("/music");
  const onRadioPage = useMatch("/radio");
  const isMusic = source === "music";
  const { state } = isMusic ? music : radio;
  const { station } = radio;
  const live = state === "playing" || state === "connecting";
  const name = isMusic ? music.track.title : station?.name;
  const line = isMusic ? music.message || MUSIC_STATUS[state] : radioLine(radio);

  // The close button goes away with the bar, so focus moves to the page.
  function closeBar() {
    document.getElementById("main-content").focus({ preventScroll: true });
    close();
  }

  return (
    // The music page has the full player, so the bar would only repeat it there.
    <div className="now-playing" role="region" aria-label="Now playing" hidden={!open || (isMusic && onMusicPage !== null)}>
      {source && (
        <>
          <StationArt key={isMusic ? name : station.id} station={isMusic ? { name } : station} className="now-playing-art" />
          <div className="now-playing-text">
            <p className="now-playing-name">
              <strong>{name}</strong>
              {!isMusic && state === "playing" && <span className="live-dot" aria-hidden="true" />}
            </p>
            <p className="now-playing-line" role="status">
              {/* The key re-mounts the text so a new title fades in. */}
              <span key={`${name} ${line}`}>
                {line}
                {/* The next track only changes the name, which is outside this announced line. */}
                {isMusic && <span className="visually-hidden">: {name}</span>}
              </span>
            </p>
            <p className="now-playing-meta">
              <span>{isMusic ? `Music · ${music.track.artist}` : stationMeta(station)}</span>
              {!onRadioPage || isMusic ? (
                <Link to={isMusic ? "/music" : "/radio"}>Open player</Link>
              ) : (
                // The server already keeps only http(s) homepages; checked again because it is a link.
                /^https?:\/\//i.test(station.homepage ?? "") && (
                  <a href={station.homepage} target="_blank" rel="noopener noreferrer">
                    Station website<span className="visually-hidden"> (opens in a new tab)</span>
                  </a>
                )
              )}
            </p>
          </div>
          {isMusic || state !== "failed" ? (
            <button
              type="button"
              className="now-playing-toggle"
              aria-label={`${live ? "Pause" : "Play"} ${name}`}
              onClick={isMusic ? music.toggle : live ? radio.pause : radio.resume}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                {live ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5.5v13l11-6.5z" />}
              </svg>
            </button>
          ) : onRadioPage ? (
            <button type="button" className="now-playing-retry" onClick={() => focusAnotherStation(station.id)}>
              Try another station
            </button>
          ) : (
            <Link className="now-playing-retry" to="/radio">Try another station</Link>
          )}
          <button type="button" className="now-playing-close" aria-label="Close player" onClick={closeBar}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M7 7l10 10M17 7L7 17" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}
