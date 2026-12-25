import assert from "node:assert/strict";
import { test } from "node:test";
import { daysLeft, suspensionEnd } from "./users.js";

test("days left counts a started day as a whole one, and is never below 1", () => {
  const now = Date.parse("2026-12-23T00:00:00Z");
  assert.equal(daysLeft("2026-12-30T00:00:00Z", now), 7);
  assert.equal(daysLeft("2026-12-29T01:00:00Z", now), 7);
  assert.equal(daysLeft("2026-12-22T00:00:00Z", now), 1);
});

test("the end of a suspension is a date, or indefinitely", () => {
  assert.equal(suspensionEnd("2027-01-05T09:00:00.000Z"), "until 5 Jan 2027");
  assert.equal(suspensionEnd(null), "indefinitely");
});
