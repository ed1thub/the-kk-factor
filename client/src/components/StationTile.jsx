import { useState } from "react";
import { tagLine, tileColour } from "../lib/radio";

// Radio Browser logos are often missing or broken, so a lettered square on a fixed colour stands in.
// Callers showing different stations in one place pass key={station.id}, so a broken logo does not carry over.
export function StationArt({ station, className = "" }) {
  const [broken, setBroken] = useState(false);
  const lettered = !station.favicon || broken;

  return (
    <span
      className={`station-art ${className}`}
      style={lettered ? { background: tileColour(station.name) } : undefined}
      aria-hidden="true"
    >
      {lettered ? (
        station.name.charAt(0).toUpperCase()
      ) : (
        <img src={station.favicon} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      )}
    </span>
  );
}

// Three bars that move while a station plays (static under reduced motion).
export function Equaliser() {
  return (
    <span className="equaliser" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

export default function StationTile({ station, playing, connecting, onPlay }) {
  return (
    <button
      type="button"
      className="station-tile"
      aria-label={station.name}
      aria-pressed={playing || connecting}
      onClick={() => onPlay(station)}
    >
      <span className="station-tile-art">
        <StationArt station={station} />
        {playing && <Equaliser />}
        {connecting && <span className="station-connecting" aria-hidden="true" />}
      </span>
      <strong>{station.name}</strong>
      <small>{tagLine(station)}</small>
    </button>
  );
}
