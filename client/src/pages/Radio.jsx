import { useEffect, useRef, useState } from "react";
import LoadingState from "../components/LoadingState";
import {
  countClick,
  getFeaturedStations,
  searchStations,
  stationMeta,
  streamSources,
} from "../lib/radio";

// Genre chips from the T2.18 wireframe; each is a Radio Browser tag.
const GENRES = ["Pop", "News", "Jazz", "Rock", "Talk", "Classical"];

// Radio Browser logos are often missing or broken, so a lettered tile stands in.
function StationLogo({ station }) {
  const [broken, setBroken] = useState(false);

  if (!station.favicon || broken) {
    return (
      <span className="station-logo station-logo-empty" aria-hidden="true">
        {station.name.charAt(0)}
      </span>
    );
  }
  return (
    <img
      className="station-logo"
      src={station.favicon}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  );
}

function StationButton({ station, onSelect, card }) {
  return (
    <button
      type="button"
      className={card ? "station-card" : "station-row"}
      onClick={() => onSelect(station)}
    >
      <StationLogo station={station} />
      <span className="station-text">
        <strong>{station.name}</strong>
        <span className="station-meta">{stationMeta(station)}</span>
      </span>
      {station.hls && <span className="station-badge">HLS</span>}
    </button>
  );
}

export default function Radio() {
  const [featured, setFeatured] = useState([]);
  const [filters, setFilters] = useState({ q: "", tag: "" });
  const [query, setQuery] = useState("");
  const [stations, setStations] = useState(null);
  const [directoryDown, setDirectoryDown] = useState(false);
  const [selected, setSelected] = useState(null);
  const [player, setPlayer] = useState({ state: "idle", text: "" });

  const audioRef = useRef(null);
  const sourcesRef = useRef([]);
  const detailsRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    getFeaturedStations().then(setFeatured, () => setFeatured([]));
  }, []);

  useEffect(() => {
    let active = true;
    searchStations(filters)
      .then((items) => {
        if (!active) return;
        setStations(items);
        setDirectoryDown(false);
      })
      .catch(() => {
        if (!active) return;
        setStations([]);
        setDirectoryDown(true);
      });
    return () => {
      active = false;
    };
  }, [filters]);

  // Stop the stream when the reader leaves the page (a player that keeps going is T2.06/T2.07).
  useEffect(() => () => stop(), []);

  function stop() {
    const audio = audioRef.current;
    sourcesRef.current = [];
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load(); // closes the connection, so a live stream stops downloading
  }

  function select(station) {
    stop();
    setSelected(station);
    setPlayer({ state: "idle", text: "" });
    // Wait for the panel to render, then move focus to it so keyboard and screen reader users follow.
    requestAnimationFrame(() => detailsRef.current?.focus());
  }

  function playNext() {
    const audio = audioRef.current;
    const next = sourcesRef.current.shift();

    if (!next) {
      stop();
      setPlayer({ state: "failed", text: "This station is not available right now." });
      return;
    }
    audio.src = next;
    audio.play().catch(() => {
      // A failed stream also fires the error event, which moves on to the next address.
    });
  }

  function play() {
    const audio = audioRef.current;

    // Chrome and Firefox need hls.js for most HLS streams (decided in T2.04); Safari plays them natively.
    if (selected.hls && !audio.canPlayType("application/vnd.apple.mpegurl")) {
      setPlayer({ state: "failed", text: "This browser cannot play this station yet. Try another station." });
      return;
    }
    sourcesRef.current = streamSources(selected);
    setPlayer({ state: "connecting", text: `Connecting to ${selected.name}...` });
    countClick(selected.id);
    playNext();
  }

  function stopPlaying() {
    stop();
    setPlayer({ state: "idle", text: "Stopped." });
  }

  function onError() {
    if (sourcesRef.current.length || player.state === "connecting") playNext();
  }

  // Clears the list so the loading note shows while the new search runs.
  function changeFilters(update) {
    setStations(null);
    setFilters(update);
  }

  function search(event) {
    event.preventDefault();
    changeFilters((current) => ({ ...current, q: query }));
  }

  function toggleGenre(genre) {
    const tag = genre.toLowerCase();
    changeFilters((current) => ({ ...current, tag: current.tag === tag ? "" : tag }));
  }

  function tryAnother() {
    stop();
    setSelected(null);
    setPlayer({ state: "idle", text: "" });
    requestAnimationFrame(() => searchRef.current?.focus());
  }

  const busy = player.state === "connecting" || player.state === "playing";

  return (
    <div className="radio-page">
      <div className="section-heading">
        <h1>LIVE RADIO</h1>
        <span>Public stations from around the world</span>
      </div>

      <audio
        ref={audioRef}
        preload="none"
        onPlaying={() => setPlayer({ state: "playing", text: `Playing: ${selected?.name} (live)` })}
        onError={onError}
      />

      {selected && (
        <section className="station-details" aria-labelledby="station-name">
          <div className="station-details-head">
            <StationLogo station={selected} />
            <div>
              <h2 id="station-name" ref={detailsRef} tabIndex={-1}>
                {selected.name}
              </h2>
              <p className="station-meta">{stationMeta(selected)}</p>
              {/* The server already keeps only http(s) homepages; checked again because it is a link. */}
              {/^https?:\/\//i.test(selected.homepage ?? "") && (
                <a href={selected.homepage} target="_blank" rel="noopener noreferrer">
                  Station website<span className="visually-hidden"> (opens in a new tab)</span>
                </a>
              )}
            </div>
          </div>

          <div className="station-controls">
            {busy ? (
              <button type="button" className="station-play" onClick={stopPlaying}>
                Stop
              </button>
            ) : (
              <button type="button" className="station-play" onClick={play}>
                Play
              </button>
            )}
            <p className="station-status" role="status">
              {player.text}
            </p>
          </div>

          <p className="station-note">Live radio. Song titles are not shown.</p>

          {player.state === "failed" && (
            <button type="button" className="station-retry" onClick={tryAnother}>
              Try another station
            </button>
          )}
        </section>
      )}

      <form className="station-search" role="search" onSubmit={search}>
        <input
          ref={searchRef}
          type="search"
          aria-label="Search stations by name"
          placeholder="Search stations"
          maxLength={100}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="submit">Search</button>
      </form>

      <div className="genre-chips" role="group" aria-label="Genres">
        {GENRES.map((genre) => (
          <button
            key={genre}
            type="button"
            aria-pressed={filters.tag === genre.toLowerCase()}
            onClick={() => toggleGenre(genre)}
          >
            {genre}
          </button>
        ))}
      </div>

      {featured.length > 0 && (
        <section aria-labelledby="featured-stations">
          <h2 className="box-label" id="featured-stations">Featured stations</h2>
          <div className="station-cards">
            {featured.map((station) => (
              <StationButton key={station.id} station={station} onSelect={select} card />
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="all-stations">
        <h2 className="box-label" id="all-stations">
          {filters.q || filters.tag ? "Search results" : "Popular stations"}
        </h2>

        {stations === null ? (
          <LoadingState>Loading stations...</LoadingState>
        ) : directoryDown ? (
          <p className="box-note" role="alert">
            The radio directory is not available right now. The featured stations still play.
          </p>
        ) : stations.length === 0 ? (
          <p className="box-note">No stations found. Try another name or genre.</p>
        ) : (
          <ul className="station-list">
            {stations.map((station) => (
              <li key={station.id}>
                <StationButton station={station} onSelect={select} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
