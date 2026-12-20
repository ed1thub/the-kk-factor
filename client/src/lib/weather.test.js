import test from "node:test";
import assert from "node:assert/strict";
import { describeWeather } from "./weather.js";

const icon = (weatherCode, windKmh = 5, isDay = true) =>
  describeWeather({ weatherCode, windKmh, isDay }).icon;

test("weather codes map to the right icon", () => {
  const cases = [
    [0, "sun"], [1, "sun"], [2, "cloudy"], [3, "cloudy"], [45, "cloudy"], [51, "rain"], [67, "rain"],
    [71, "snow"], [77, "snow"], [80, "rain"], [82, "rain"], [85, "snow"], [95, "storm"], [99, "storm"],
  ];
  for (const [code, expected] of cases) assert.equal(icon(code), expected, `code ${code}`);
});

test("night shows the moon, alone or behind cloud", () => {
  assert.equal(icon(0, 5, false), "moon");
  assert.equal(icon(3, 5, false), "cloudy-night");
});

test("wind shows from 29 km/h, but never hides rain or a storm", () => {
  assert.equal(icon(0, 28.9), "sun");
  assert.equal(icon(0, 29), "wind");
  assert.equal(icon(61, 60), "rain");
  assert.equal(icon(95, 60), "storm");
});

test("a reading without wind or day data still gets an icon", () => {
  assert.equal(describeWeather({ weatherCode: 0 }).icon, "sun");
});
