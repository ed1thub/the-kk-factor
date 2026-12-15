const CLOUD = "M10 22h12a5 5 0 0 0 .6-9.96A7 7 0 0 0 9.2 13.1 4.5 4.5 0 0 0 10 22Z";
const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

function Sun() {
  return (
    <>
      <g className="weather-rays">
        {RAYS.map((angle) => (
          <path key={angle} d="M16 4v3" transform={`rotate(${angle} 16 16)`} />
        ))}
      </g>
      <circle className="weather-sun" cx="16" cy="16" r="5.5" />
    </>
  );
}

function Moon() {
  return <path className="weather-sun" d="M25 18.5A9.5 9.5 0 1 1 13.5 7a7.5 7.5 0 0 0 11.5 11.5Z" />;
}

// Decorative: the text beside it always names the condition.
export default function WeatherIcon({ icon, isDay = true }) {
  const Sky = isDay ? Sun : Moon;
  const falling = ["rain", "snow", "storm"].includes(icon);

  return (
    <svg className="weather-icon" viewBox="0 0 32 32" aria-hidden="true">
      {icon === "clear" && <Sky />}
      {icon === "partly" && <g transform="translate(10 -1) scale(.7)"><Sky /></g>}

      {icon !== "clear" && (
        <g transform={icon === "partly" ? "translate(-1 4)" : falling || icon === "fog" ? "translate(0 -3)" : undefined}>
          <path className="weather-cloud" d={CLOUD} />
        </g>
      )}

      {icon === "fog" && <path className="weather-cloud" d="M8 23h16M11 27h10" />}
      {icon === "rain" && (
        <g className="weather-fall"><path d="m11 23-1.5 4M17 23l-1.5 4M23 23l-1.5 4" /></g>
      )}
      {icon === "snow" && (
        <g className="weather-fall"><path d="M10 24v.01M16 27v.01M22 24v.01" strokeWidth="2.8" /></g>
      )}
      {icon === "storm" && <path className="weather-bolt" d="m17 17-4 6h4l-2 6 6-8h-4l2-4Z" />}
    </svg>
  );
}
