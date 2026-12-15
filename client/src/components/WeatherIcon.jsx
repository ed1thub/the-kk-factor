const CLOUD = "M10 22h12a5 5 0 0 0 .6-9.96A7 7 0 0 0 9.2 13.1 4.5 4.5 0 0 0 10 22Z";
const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];
const MOON = <path className="weather-sun" d="M25 18.5A9.5 9.5 0 1 1 13.5 7a7.5 7.5 0 0 0 11.5 11.5Z" />;
const RAISED_CLOUD = <path className="weather-cloud" d={CLOUD} transform="translate(0 -3)" />;

// Parts with a weather-move class shift a little when the reader points at the weather.
const ICONS = {
  sun: (
    <>
      <g className="weather-rays">
        {RAYS.map((angle) => (
          <path key={angle} d="M16 4v3" transform={`rotate(${angle} 16 16)`} />
        ))}
      </g>
      <circle className="weather-sun" cx="16" cy="16" r="5.5" />
    </>
  ),
  moon: <g className="weather-move-x">{MOON}</g>,
  cloudy: <g className="weather-move-x"><path className="weather-cloud" d={CLOUD} /></g>,
  "cloudy-night": (
    <>
      <g transform="translate(10 -1) scale(.7)">{MOON}</g>
      <g className="weather-move-x"><path className="weather-cloud" d={CLOUD} transform="translate(-1 4)" /></g>
    </>
  ),
  wind: (
    <path className="weather-move-x" d="M5 12h13a3.5 3.5 0 1 0-3.5-3.5M5 17h19a3.5 3.5 0 1 1-3.5 3.5M5 22h9a3 3 0 1 1-3 3" />
  ),
  rain: <>{RAISED_CLOUD}<path className="weather-move-y" d="m11 23-1.5 4M17 23l-1.5 4M23 23l-1.5 4" /></>,
  snow: <>{RAISED_CLOUD}<path className="weather-move-y" d="M10 24v.01M16 27v.01M22 24v.01" strokeWidth="2.8" /></>,
  storm: <>{RAISED_CLOUD}<path className="weather-bolt weather-move-y" d="m17 17-4 6h4l-2 6 6-8h-4l2-4Z" /></>,
};

// Decorative: the button around it names the condition.
export default function WeatherIcon({ icon }) {
  return <svg className="weather-icon" viewBox="0 0 32 32" aria-hidden="true">{ICONS[icon]}</svg>;
}
