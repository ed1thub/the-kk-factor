import test from "node:test";
import assert from "node:assert/strict";
import { describeWeather } from "./weather.js";

test("weather codes map to the right icon and label", () => {
  const cases = [
    [0, "clear", "Clear"], [1, "partly", "Partly cloudy"], [3, "cloudy", "Overcast"],
    [45, "fog", "Fog"], [51, "rain", "Drizzle"], [61, "rain", "Rain"], [71, "snow", "Snow"],
    [80, "rain", "Showers"], [85, "snow", "Snow showers"], [95, "storm", "Thunderstorm"],
  ];
  for (const [code, icon, label] of cases) {
    assert.deepEqual(describeWeather(code), { icon, label });
  }
});

test("an unknown weather code still gets an icon", () => {
  assert.deepEqual(describeWeather(120), { icon: "cloudy", label: "" });
});
