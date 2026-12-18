import { useEffect, useRef, useState } from "react";
import NowPlayingBar from "../components/NowPlayingBar";
import StationTile, { Equaliser, StationArt } from "../components/StationTile";
import { GENRES, REGIONS, getFeaturedStations, loadRegion, pickHero, tagLine, tileColour, warmUp } from "../lib/radio";
import { useRadioPlayer } from "../lib/useRadioPlayer";

const LIST_TITLES = { au: "Popular in Australia", us: "Popular in the US", world: "Popular around the world" };

// Hero and side cards for featured stations: the whole card is the play button.
function FeaturedCard({ station, hero, playing, connecting, onPlay }) {
  return (
    <button
      type="button"
      className={hero ? "radio-hero" : "radio-side"}
      aria-label={station.name}
      aria-pressed={playing || connecting}
      onPointerEnter={() => warmUp(station)}
      onFocus={() => warmUp(station)}
      onClick={() => onPlay(station)}
      style={{ "--tile": tileColour(station.name) }}
    >
      {hero && (
        <span className="radio-hero-tag">
          <span className="live-dot" aria-hidden="true" />
          FEATURED · ON AIR
        </span>
      )}
      <StationArt station={station} className="radio-card-art" />
      <span className="radio-card-text">
        <strong>{station.name}</strong>
        <small>{[tagLine(station), station.countryCode].filter(Boolean).join(" · ")}</small>
      </span>
      {hero && (
        <span className="radio-hero-play" aria-hidden="true">
          {playing ? (
            <Equaliser />
          ) : (
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M8 5.5v13l11-6.5z" />
            </svg>
          )}
        </span>
      )}
    </button>
  );
}

export default function Radio() {
  const player = useRadioPlayer();
  const [featured, setFeatured] = useState([]);
  const [region, setRegion] = useState(REGIONS[0]);
  const [filters, setFilters] = useState({ q: "", tag: "" });
  const [query, setQuery] = useState("");
  const [stations, setStations] = useState(null);
  const [directoryDown, setDirectoryDown] = useState(false);

  useEffect(() => {
    getFeaturedStations().then(setFeatured, () => setFeatured([]));
  }, []);

  // Pointing at or tabbing to a region loads it ahead of the click (once per region), so the server
  // has it cached by the time the reader switches. Only on intent: each load counts toward the
  // shared search limit, and readers behind one address share it.
  const warmed = useRef(new Map()); // region key -> pending list, used once by the next switch
  function warmRegion(next) {
    if (next.key === region.key || warmed.current.has(next.key)) return;
    const pending = loadRegion(next);
    pending.catch(() => warmed.current.delete(next.key));
    warmed.current.set(next.key, pending);
  }

  useEffect(() => {
    let active = true;
    // A region loaded on hover is used once, then dropped, so a later visit asks again.
    const early = !filters.q && !filters.tag && warmed.current.get(region.key);
    warmed.current.delete(region.key);
    (early || loadRegion(region, filters))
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
  }, [region, filters]);

  // Clears the list so the skeleton shows while the new request runs (set here, not in the effect).
  function changeRegion(next) {
    if (next.key === region.key) return;
    setStations(null);
    setRegion(next);
  }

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

  // Pressing the current station pauses or resumes it; any other station plays straight away.
  function press(station) {
    const current = player.station?.id === station.id;
    if (current && (player.state === "playing" || player.state === "connecting")) player.pause();
    else if (current && player.state === "paused") player.resume();
    else player.play(station);
  }

  // First grid tile that is not the failed station, or the hero when there are no other tiles.
  function tryAnother() {
    const others = [...document.querySelectorAll(".station-tile")].filter((el) => el.dataset.stationId !== player.station?.id);
    (others[0] ?? document.querySelector(".radio-hero"))?.focus();
  }

  const isPlaying = (station) => player.station?.id === station.id && player.state === "playing";
  const isConnecting = (station) => player.station?.id === station.id && player.state === "connecting";
  const cardProps = (station) => ({ station, playing: isPlaying(station), connecting: isConnecting(station), onPlay: press });

  const { hero, side, rest } = pickHero(featured);
  const filtered = filters.q || filters.tag;
  // Stations already on screen are not repeated in the grid. Search and genre results leave out the
  // unfiltered featured tiles, but a featured station that matches still shows as a result.
  const shown = new Set([hero, ...side, ...(filtered ? [] : rest)].filter(Boolean).map((s) => s.id));
  const tiles = [...(filtered ? [] : rest), ...(stations ?? []).filter((s) => !shown.has(s.id))];

  // The bar sits outside the dark area, whose clip-path would otherwise clip it.
  return (
    <>
    <div className="radio-room">
      <div className="radio-head">
        <div>
          <p className="radio-eyebrow">LIVE RADIO</p>
          <h1>Listen to the world.</h1>
        </div>
        <form className="radio-search" role="search" onSubmit={search}>
          <input
            type="search"
            aria-label="Search stations by name"
            placeholder="Search stations"
            maxLength={100}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button type="submit">Search</button>
        </form>
      </div>

      <div
        className="radio-regions"
        role="group"
        aria-label="Region"
        style={{ "--region": REGIONS.indexOf(region) }}
      >
        <span className="radio-regions-indicator" aria-hidden="true" />
        {REGIONS.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={item.key === region.key}
            onPointerEnter={() => warmRegion(item)}
            onFocus={() => warmRegion(item)}
            onClick={() => changeRegion(item)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="radio-genres" role="group" aria-label="Genres">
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

      {hero && (
        <section className="radio-featured" aria-label="Featured stations">
          <FeaturedCard {...cardProps(hero)} hero />
          {side.length > 0 && (
            <div className="radio-side-list">
              {side.map((station) => (
                <FeaturedCard key={station.id} {...cardProps(station)} />
              ))}
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="radio-list-title">
        <h2 className="radio-list-title" id="radio-list-title">
          {filtered ? `Results in ${region.label}` : LIST_TITLES[region.key]}
        </h2>

        {directoryDown && (
          <p className="radio-note" role="alert">
            The radio directory is not available right now. The featured stations still play.
          </p>
        )}
        {stations !== null && tiles.length === 0 && !directoryDown && (
          <p className="radio-note">No stations found. Try another name or genre.</p>
        )}

        {stations === null ? (
          <div className="radio-grid" role="status">
            <span className="visually-hidden">Loading stations...</span>
            {Array.from({ length: 12 }, (_, i) => (
              <span key={i} className="radio-skeleton" aria-hidden="true" />
            ))}
          </div>
        ) : (
          tiles.length > 0 && (
            // Keyed by the request, so the stagger fade runs again when the region or filters change.
            <ul className="radio-grid" key={`${region.key}|${filters.q}|${filters.tag}`}>
              {tiles.map((station, index) => (
                <li key={station.id} style={{ "--i": Math.min(index, 11) }}>
                  <StationTile {...cardProps(station)} />
                </li>
              ))}
            </ul>
          )
        )}
      </section>
    </div>
    <audio ref={player.audioRef} preload="none" />
    <NowPlayingBar player={player} onTryAnother={tryAnother} />
    </>
  );
}
