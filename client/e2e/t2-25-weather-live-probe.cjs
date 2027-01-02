const assert = require("node:assert/strict");

const base = "https://blue-plant-05f65f500.4.azurestaticapps.net";

(async () => {
  const response = await fetch(base + "/api/weather", {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  console.log("T2.25 staging weather", JSON.stringify({ status: response.status }));
  assert.equal(response.status, 200);
  const data = await response.json();
  const valid = Number.isFinite(data.temperatureC) &&
    Number.isInteger(data.weatherCode) &&
    typeof data.isDay === "boolean" &&
    Number.isFinite(data.windKmh) &&
    data.source === "Open-Meteo";
  console.log("T2.25 staging weather shape", JSON.stringify({
    valid,
    source: data.source,
    temperatureNumeric: Number.isFinite(data.temperatureC),
    weatherCodeInteger: Number.isInteger(data.weatherCode),
    isDayBoolean: typeof data.isDay === "boolean",
    windNumeric: Number.isFinite(data.windKmh),
    stale: data.stale === true,
  }));
  assert(valid);
})().catch(error => {
  console.error("T2.25 deployed weather probe did not pass:", error.name);
  process.exitCode = 1;
});
