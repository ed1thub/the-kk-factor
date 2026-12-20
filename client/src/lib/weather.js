// Beaufort 5 (fresh breeze) starts at 29 km/h.
const WINDY_KMH = 29;

// Turns an /api/weather reading into the icon WeatherIcon draws and its label.
// Codes are the WMO weather codes Open-Meteo uses. Rain, snow and storms win over wind.
export function describeWeather({ weatherCode: code, windKmh, isDay }) {
  if (code >= 95) return { icon: "storm", label: "Thunderstorm" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { icon: "snow", label: "Snowing" };
  if (code >= 51) return { icon: "rain", label: "Raining" };
  if (windKmh >= WINDY_KMH) return { icon: "wind", label: "Windy" };
  if (code >= 2) return { icon: isDay === false ? "cloudy-night" : "cloudy", label: "Cloudy" };
  return isDay === false ? { icon: "moon", label: "Clear night" } : { icon: "sun", label: "Sunny" };
}
