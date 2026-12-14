import { useEffect, useState } from "react";
import { BASE_URL } from "../lib/api";

export default function WeatherWidget() {
  const [location, setLocation] = useState({label: "Melbourne", query: ""});
  const [temperature, setTemperature] = useState(null);
  const [status, setStatus] = useState("Loading weather");
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch(BASE_URL + "/api/weather" + location.query, {signal: controller.signal, credentials: "omit"})
      .then(response => { if (!response.ok) throw new Error("Weather unavailable"); return response.json(); })
      .then(data => { if (!controller.signal.aborted) { setTemperature(data.temperatureC); setStatus(data.stale ? " (last reading)" : ""); } })
      .catch(() => { if (!controller.signal.aborted) { setTemperature(null); setStatus("Weather unavailable"); } });
    return () => controller.abort();
  }, [location]);
  function locate() {
    if (!navigator.geolocation) { setNotice("Location unavailable. Keeping current weather."); return; }
    setLocating(true);
    setNotice("");
    navigator.geolocation.getCurrentPosition(({coords}) => {
      setTemperature(null);
      setStatus("Loading weather");
      setLocation({label:"Your area", query:"?" + new URLSearchParams({lat:coords.latitude.toFixed(1),lon:coords.longitude.toFixed(1)})});
      setLocating(false);
    }, () => { setNotice("Location unavailable. Keeping current weather."); setLocating(false); }, {enableHighAccuracy:false,timeout:8000,maximumAge:600000});
  }
  return <div className="weather-slot">
    <span role="status">{location.label} {temperature === null ? status : Math.round(temperature) + "°C" + status}</span>{" "}
    <button type="button" disabled={locating} onClick={locate}>{locating ? "Locating..." : "Use my location"}</button>{" "}
    {location.query && <button type="button" onClick={() => {setTemperature(null);setStatus("Loading weather");setLocation({label:"Melbourne",query:""});setNotice("");}}>Use Melbourne</button>}{" "}
    <a href="https://open-meteo.com/">Weather data: Open-Meteo</a>{" "}
    <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
    <small>Temperature rounded to whole degrees. Use my location shares approximate coordinates with our server and Open-Meteo. Rounded coordinates may appear in request logs.</small>
    {notice && <span role="status">{notice}</span>}
  </div>;
}
