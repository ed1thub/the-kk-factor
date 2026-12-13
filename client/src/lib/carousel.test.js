import test from "node:test";
import assert from "node:assert/strict";
import { ROTATE_MS, stepIndex, shouldRotate } from "./carousel.js";

const idle = { length: 8, paused: false, hovering: false, focused: false, reducedMotion: false };

test("ROTATE_MS is four seconds", () => {
  assert.equal(ROTATE_MS, 4000);
});

test("stepIndex wraps both ways and handles empty", () => {
  assert.equal(stepIndex(7, 1, 8), 0);
  assert.equal(stepIndex(0, -1, 8), 7);
  assert.equal(stepIndex(2, 1, 8), 3);
  assert.equal(stepIndex(0, 1, 0), 0);
});

test("shouldRotate needs 2+ items and nothing holding it", () => {
  assert.equal(shouldRotate(idle), true);
  assert.equal(shouldRotate({ ...idle, length: 1 }), false);
  for (const key of ["paused", "hovering", "focused", "reducedMotion"]) {
    assert.equal(shouldRotate({ ...idle, [key]: true }), false, key);
  }
});
