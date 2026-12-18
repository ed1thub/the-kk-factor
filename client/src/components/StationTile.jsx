import { useState } from "react";
import { tagLine, tileColour, warmUp } from "../lib/radio";

// Radio Browser logos are often missing, broken or tiny favicons. Those get a coloured square
// instead: the station name on big tiles (named), its first letter on small ones.
// Callers showing different stations in one place pass key={station.id}, so a broken logo does not carry over.
export function StationArt({ station, className = "", named = false }) {
  const [broken, setBroken] = useState(false);
  const lettered = !station.favicon || broken;

  // A logo smaller than the space it fills would show blurred, so it counts as missing.
  function checkSize({ currentTarget: img }) {
    if (img.clientWidth && img.naturalWidth < img.clientWidth) setBroken(true);
  }

  return (
    <span
      className={`station-art ${lettered ? "station-art-lettered" : "station-art-logo"} ${className}`}
      style={lettered ? { background: tileColour(station.name) } : undefined}
      aria-hidden="true"
    >
      {lettered ? (
        named ? <span className="station-art-name">{station.name}</span> : Array.from(station.name)[0]?.toUpperCase()
      ) : (
        <img src={station.favicon} alt="" loading="lazy" referrerPolicy="no-referrer" onLoad={checkSize} onError={() => setBroken(true)} />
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
      data-station-id={station.id}
      onPointerEnter={() => warmUp(station)}
      onFocus={() => warmUp(station)}
      onClick={() => onPlay(station)}
    >
      <span className="station-tile-art">
        <StationArt station={station} named />
        {playing && <Equaliser />}
        {connecting && <span className="station-connecting" aria-hidden="true" />}
      </span>
      <strong>{station.name}</strong>
      <small>{tagLine(station)}</small>
    </button>
  );
}
