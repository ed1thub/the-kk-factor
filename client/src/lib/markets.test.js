import test from "node:test";
import assert from "node:assert/strict";
import {
  chartLine, dateLabels, digitsFor, direction, formatChange, formatNumber, INDEX_TABS, RANGES, rangePoints, widgetUrl,
} from "./markets.js";

const points = (...dates) => dates.map((date, index) => ({ date, value: index + 1 }));

test("direction follows the percentage the reader sees", () => {
  assert.deepEqual([0.45, -0.69, 0.004, -0.004, 0, null].map(direction), ["up", "down", "flat", "flat", "flat", "flat"]);
});

test("numbers have two decimals, and a missing figure is not shown as zero", () => {
  assert.deepEqual([161.623237, 0, null].map((value) => formatNumber(value)), ["161.62", "0.00", "--"]);
  assert.deepEqual([digitsFor("fx", 0.866443), digitsFor("fx", 161.6), digitsFor("rates", 5.02)], [4, 2, 2]);
});

test("a change always shows its sign, and none when it rounds to zero", () => {
  assert.deepEqual([0.0003, -0.0017, 0].map((value) => formatChange(value, 4)), ["+0.0003", "\u22120.0017", "0.0000"]);
  assert.equal(formatChange(-0.001), "0.00");
});

test("ranges count back from the newest figure, also over a short month", () => {
  const list = points("2015-05-29", "2021-05-31", "2025-05-30", "2025-11-28", "2026-02-27", "2026-02-28", "2026-04-30", "2026-05-31");
  const first = (range) => rangePoints(list, range)[0].date;
  assert.deepEqual(RANGES, ["1M", "3M", "1Y", "5Y", "All"]);
  assert.deepEqual(RANGES.map(first), ["2026-04-30", "2026-02-28", "2025-11-28", "2021-05-31", "2015-05-29"]);
  assert.deepEqual(rangePoints([], "1Y"), []);
});

test("the chart places figures by date, highest at the top", () => {
  const chart = [{ date: "2026-12-01", value: 2 }, { date: "2026-12-02", value: 4 }, { date: "2026-12-05", value: 3 }];
  assert.equal(chartLine(chart, 100, 48), "0,44 25,4 100,24");
  assert.equal(chartLine([{ date: "2026-12-01", value: 5 }, { date: "2026-12-02", value: 5 }], 100, 48), "0,24 100,24");
});

const daily = (from, to) => {
  const list = [];
  for (let time = Date.parse(from); time <= Date.parse(to); time += 86400000) list.push({ date: new Date(time).toISOString().slice(0, 10), value: 1 });
  return list;
};

test("the dates under the chart match the range", () => {
  const texts = (from, range) => dateLabels(daily(from, "2026-12-21"), range).map((label) => label.text);
  assert.deepEqual(texts("2026-11-21", "1M"), ["Dec", "10", "20"]);
  assert.deepEqual(texts("2026-09-21", "3M"), ["Oct", "Nov", "Dec"]);
  assert.deepEqual(texts("2025-12-21", "1Y"), ["2026", "May", "Sep"]);
  assert.deepEqual(texts("2021-12-21", "5Y"), ["2022", "2024", "2026"]);
  assert.deepEqual(texts("2016-12-19", "All"), ["2019", "2022", "2025"]);
});

test("a date label sits at its place in time, and never past the edges", () => {
  const labels = dateLabels(daily("2026-09-21", "2026-12-21"), "3M");
  assert.equal(Math.round(labels[0].left), 11); // 1 October is day 10 of 91
  for (const range of RANGES) {
    for (const { left } of dateLabels(daily("2016-12-19", "2026-12-21"), range)) assert.ok(left >= 6 && left <= 94);
  }
});

test("each index tab sends its named symbols to the widget", () => {
  for (const tab of Object.keys(INDEX_TABS)) {
    const url = new URL(widgetUrl(tab));
    const { tabs } = JSON.parse(decodeURIComponent(url.hash.slice(1)));
    assert.equal(url.host, "www.tradingview-widget.com");
    assert.deepEqual(tabs[0].symbols.map(({ s, d }) => [s, d]), INDEX_TABS[tab]);
    assert.equal(tabs[0].symbols.length, 5, `${tab}: five rows, so the chart is as tall as in the other tabs`);
  }
});
