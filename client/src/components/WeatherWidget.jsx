import { useEffect, useState } from "react";
import { BASE_URL } from "../lib/api";
import { describeWeather } from "../lib/weather";
import WeatherIcon from "./WeatherIcon";

const MELBOURNE = { label: "Melbourne", query: "" };
const NO_LOCATION = "Location unavailable. Keeping current weather.";

export default function WeatherWidget() {
  const [location, setLocation] = useState(MELBOURNE);
  // The last answer, kept with its own location so a new place never shows the old temperature.
  const [reading, setReading] = useState(null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(BASE_URL + "/api/weather" + location.query, { signal: controller.signal, credentials: "omit" })
      .then((response) => {
        if (!response.ok) throw new Error("Weather unavailable");
        return response.json();
      })
      .then((data) => { if (!controller.signal.aborted) setReading({ location, data }); })
      .catch(() => { if (!controller.signal.aborted) setReading({ location, data: null }); });
    return () => controller.abort();
  }, [location]);

  function locate() {
    if (!navigator.geolocation) { setNotice(NO_LOCATION); return; }
    setLocating(true);
    setNotice("");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setLocation({
        label: "Your area",
        query: "?" + new URLSearchParams({ lat: coords.latitude.toFixed(1), lon: coords.longitude.toFixed(1) }),
      });
      setLocating(false);
    }, () => {
      setNotice(NO_LOCATION);
      setLocating(false);
    }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 });
  }

  const loading = reading?.location !== location;
  const data = reading?.data;
  const place = (reading?.location ?? location).label;
  const { icon, label } = data ? describeWeather(data.weatherCode) : { icon: "cloudy", label: "" };
  const degrees = data ? `${Math.round(data.temperatureC)}°` : "--°";
  const condition = data
    ? label + (data.stale ? " (last reading)" : "")
    : reading ? "Weather unavailable" : "Loading weather";
  // A new key restarts the fade, so a changed reading eases in instead of snapping.
  const readingKey = `${place} ${degrees} ${condition}`;

  return (
    <div className="weather" data-loading={loading || undefined}>
      <button
        type="button"
        className="weather-trigger"
        popoverTarget="weather-panel"
        aria-label={`${place} ${degrees}${data ? "C" : ""} ${condition}. Weather details`}
      >
        <span key={readingKey} className="weather-reading">
          <WeatherIcon icon={icon} isDay={data?.isDay} />
          <span className="weather-degrees">{degrees}</span>
        </span>
      </button>

      <div id="weather-panel" className="weather-panel" popover="auto" role="dialog" aria-label="Weather">
        <div key={readingKey} className="weather-reading weather-now" role="status">
          <div>
            <p className="weather-place">{place}</p>
            <p className="weather-large">{degrees}</p>
            <p className="weather-condition">{condition}</p>
          </div>
          <WeatherIcon icon={icon} isDay={data?.isDay} />
        </div>

        <div className="weather-actions">
          <button type="button" disabled={locating} onClick={locate}>
            {locating ? "Locating..." : "Use my location"}
          </button>
          {location.query && (
            <button type="button" onClick={() => { setLocation(MELBOURNE); setNotice(""); }}>
              Use Melbourne
            </button>
          )}
        </div>
        {notice && <p className="weather-notice" role="status">{notice}</p>}

        <p className="weather-small">
          Use my location shares approximate coordinates with our server and Open-Meteo.
          Rounded coordinates may appear in request logs.
        </p>
        <p className="weather-small">
          <a href="https://open-meteo.com/">Weather data: Open-Meteo</a>{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
        </p>
      </div>
    </div>
  );
}
