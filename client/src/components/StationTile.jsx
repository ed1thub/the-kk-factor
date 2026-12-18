import { useState } from "react";
import { tagLine, tileColour, warmUp } from "../lib/radio";

// Radio Browser logos are often missing, broken or tiny favicons. Those get a coloured square
// instead: the station name on big tiles (named), its first letter on small ones.
// Callers showing different stations in one place pass key={station.id}, so a broken logo does not carry over.
export function StationArt({ station, className = "", named = false }) {
  const [broken, setBroken] = useState(false);
  const lettered = !station.favicon || broken;

  // A logo that would be drawn larger than its own pixels shows blurred, so it counts as missing.
  // object-fit: contain scales by the tighter side, so a tall logo in a square box is judged by height.
  // No size (hidden, or an SVG without one): kept.
  function checkSize({ currentTarget: img }) {
    const { naturalWidth: w, naturalHeight: h, clientWidth: boxW, clientHeight: boxH } = img;
    if (!w || !h || !boxW || !boxH) return;
    if (Math.min(boxW / w, boxH / h) > 1) setBroken(true);
  }

  return (
    <span
      className={`station-art ${lettered ? "" : "station-art-logo"} ${className}`}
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
