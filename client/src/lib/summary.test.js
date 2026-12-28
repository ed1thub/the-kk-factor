import { test } from "node:test";
import assert from "node:assert/strict";
import { axisTicks, weekFigures } from "./summary.js";
import { timeAgo } from "./dates.js";

test("weekFigures compares the last 7 days with the 7 before", () => {
  const days = Array.from({ length: 30 }, (_, index) => ({ count: index >= 23 ? 2 : index >= 16 ? 1 : 50 }));
  assert.deepEqual(weekFigures(days), { week: 14, change: 7 });
});

test("axisTicks gives whole numbers that reach the highest day", () => {
  assert.deepEqual(axisTicks(0), [0, 1]);
  assert.deepEqual(axisTicks(3), [0, 1, 2, 3]);
  assert.deepEqual(axisTicks(6), [0, 2, 4, 6]);
  assert.deepEqual(axisTicks(17), [0, 5, 10, 15, 20]);
  assert.deepEqual(axisTicks(41), [0, 20, 40, 60]);
});

test("timeAgo uses minutes, hours and days, then the date", () => {
  const now = Date.parse("2026-12-28T12:00:00Z");
  const ago = (minutes) => timeAgo(new Date(now - minutes * 60000).toISOString(), now);
  assert.equal(ago(-1), "just now"); // the clock of the computer is behind
  assert.equal(ago(0.5), "just now");
  assert.equal(ago(12), "12 min ago");
  assert.equal(ago(59.9), "59 min ago");
  assert.equal(ago(60), "1 h ago");
  assert.equal(ago(24 * 60), "1 day ago");
  assert.equal(ago(3 * 24 * 60), "3 days ago");
  assert.match(ago(9 * 24 * 60), /19 Dec 2026/);
});
