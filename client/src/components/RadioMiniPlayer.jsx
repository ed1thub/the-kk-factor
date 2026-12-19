import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getFeaturedStations, pickHero, tagLine, warmUp } from "../lib/radio";
import { useRadioPlayer } from "../lib/useRadioPlayer";
import { StationArt } from "./StationTile";

function statusLine({ state, message, title }, station) {
  if (state === "failed") return message;
  if (state === "connecting") return message || "Connecting...";
  if (state === "paused") return "Paused";
  if (state === "playing") return title ? `Now playing: ${title}` : "Live";
  return tagLine(station) || "Live radio";
}

// The dark home panel (T2.02): the first playable featured station with a Play button.
export default function RadioMiniPlayer() {
  const player = useRadioPlayer();
  const [featured, setFeatured] = useState(null); // null while loading, [] when none or the API is down
  const { audioRef, state, play, pause, resume } = player;

  useEffect(() => {
    let active = true;
    getFeaturedStations()
      .then((list) => active && setFeatured(list))
      .catch(() => active && setFeatured([]));
    return () => {
      active = false;
    };
  }, []);

  const hero = featured ? pickHero(featured).hero : undefined;

  const live = state === "playing" || state === "connecting";
  const onToggle = live ? pause : state === "paused" ? resume : () => play(hero);

  return (
    <div className="radio-console">
      {/* Always rendered: the player hook attaches its listeners to this element once, on mount. */}
      <audio ref={audioRef} preload="none" />
      <p className="radio-status">
        <span className="live-dot" aria-hidden="true" /> LIVE RADIO
      </p>
      {hero ? (
        <>
          <div className="radio-mini">
            <StationArt station={hero} className="radio-mini-art" />
            <div className="radio-mini-text">
              <strong>{hero.name}</strong>
              <p role="status" className={state === "playing" ? undefined : "radio-mini-message"}>
                <span key={statusLine(player, hero)}>{statusLine(player, hero)}</span>
              </p>
            </div>
            <button
              type="button"
              className="now-playing-toggle radio-mini-toggle"
              onPointerEnter={() => warmUp(hero)}
              onFocus={() => warmUp(hero)}
              aria-label={`${live ? "Pause" : "Play"} ${hero.name}`}
              onClick={onToggle}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                {live ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5.5v13l11-6.5z" />}
              </svg>
            </button>
          </div>
          <Link className="radio-mini-all" to="/radio">All stations</Link>
        </>
      ) : (
        featured && (
          <>
            <h3>Listen to the world.</h3>
            <p>Discover public radio stations from around the world.</p>
            <Link className="radio-mini-cta" to="/radio">Listen live</Link>
          </>
        )
      )}
    </div>
  );
}
