// WMO weather codes used by Open-Meteo, grouped into the icons WeatherIcon draws.
// Each row: [highest code in the group, icon, label].
const CONDITIONS = [
  [0, "clear", "Clear"],
  [2, "partly", "Partly cloudy"],
  [3, "cloudy", "Overcast"],
  [48, "fog", "Fog"],
  [57, "rain", "Drizzle"],
  [67, "rain", "Rain"],
  [77, "snow", "Snow"],
  [82, "rain", "Showers"],
  [86, "snow", "Snow showers"],
  [99, "storm", "Thunderstorm"],
];

export function describeWeather(code) {
  const [, icon, label] = CONDITIONS.find(([highest]) => code <= highest) ?? [0, "cloudy", ""];
  return { icon, label };
}
