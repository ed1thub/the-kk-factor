import { useEffect, useState } from "react";
import { BASE_URL } from "../lib/api";
import { describeWeather } from "../lib/weather";
import WeatherIcon from "./WeatherIcon";

// Shown, with its name, only while or when the reader's own location is not available.
const MELBOURNE = { label: "Melbourne", query: "" };

export default function WeatherWidget() {
  const [location, setLocation] = useState(null);
  // The last answer, kept with its own location so a new place never shows the old temperature.
  const [reading, setReading] = useState(null);

  useEffect(() => {
    let active = true;
    const showMelbourne = () => { if (active) setLocation((current) => current ?? MELBOURNE); };

    async function locate() {
      // Readers who already allowed it skip Melbourne; the others see it while the browser asks.
      const permission = await navigator.permissions?.query({ name: "geolocation" }).catch(() => null);
      if (!active) return;
      if (permission?.state !== "granted") showMelbourne();
      if (!navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(({ coords }) => {
        // One decimal is about 11 km: enough for weather, not enough to find a home.
        const query = "?" + new URLSearchParams({ lat: coords.latitude.toFixed(1), lon: coords.longitude.toFixed(1) });
        if (active) setLocation({ label: "", query });
      }, showMelbourne, { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 });
    }

    locate();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!location) return undefined;
    const controller = new AbortController();
    fetch(BASE_URL + "/api/weather" + location.query, { signal: controller.signal, credentials: "omit" })
      .then((response) => {
        if (!response.ok) throw new Error("Weather unavailable");
        return response.json();
      })
      .then((data) => { if (!controller.signal.aborted) setReading({ location, data }); })
      .catch(() => {
        if (controller.signal.aborted) return;
        if (location.query) setLocation(MELBOURNE);
        else setReading({ location, data: null });
      });
    return () => controller.abort();
  }, [location]);

  const data = reading?.data;
  const place = reading?.location.label ?? "";
  const { icon, label } = data ? describeWeather(data) : { icon: "cloudy", label: "" };
  const degrees = data ? `${Math.round(data.temperatureC)}°` : "--°";
  const condition = data
    ? label + (data.stale ? " (last reading)" : "")
    : reading ? "Weather unavailable" : "Loading weather";

  return (
    <div className="weather" title={condition} data-loading={reading?.location !== location || undefined}>
      {/* A new key restarts the fade, so a changed reading eases in instead of snapping. */}
      <span key={`${place} ${degrees} ${condition}`} className="weather-reading">
        <WeatherIcon icon={icon} />
        <span className="visually-hidden">{condition}</span>
        <span className="weather-degrees">{degrees}</span>
        {place && <span className="weather-place">{place}</span>}
      </span>
    </div>
  );
}
