import { useEffect, useState } from "react";
import { BASE_URL } from "../lib/api";
import { describeWeather } from "../lib/weather";
import WeatherIcon from "./WeatherIcon";

const MELBOURNE = { label: "Melbourne", query: "" };
const NO_LOCATION = "Location unavailable";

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

  const data = reading?.data;
  const place = (reading?.location ?? location).label;
  const { icon, label } = data ? describeWeather(data) : { icon: "cloudy", label: "" };
  const degrees = data ? `${Math.round(data.temperatureC)}°` : "--°";
  const condition = data
    ? label + (data.stale ? " (last reading)" : "")
    : reading ? "Weather unavailable" : "Loading weather";
  const action = location.query ? "Use Melbourne" : "Use my location";
  const note = notice || (place === MELBOURNE.label ? "" : place);

  return (
    <div className="weather" data-loading={locating || reading?.location !== location || undefined}>
      <button
        type="button"
        className="weather-trigger"
        disabled={locating}
        onClick={location.query ? () => { setLocation(MELBOURNE); setNotice(""); } : locate}
        title={`${place}: ${condition}. ${action}`}
        aria-label={`${place} ${degrees}${data ? "C" : ""} ${condition}. ${action}`}
      >
        {/* A new key restarts the fade, so a changed reading eases in instead of snapping. */}
        <span key={`${place} ${degrees} ${condition}`} className="weather-reading">
          <WeatherIcon icon={icon} />
          <span className="weather-degrees">{degrees}</span>
        </span>
      </button>
      <span className="weather-note" role="status">{note}</span>
    </div>
  );
}
