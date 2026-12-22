import test from "node:test";
import assert from "node:assert/strict";
import { ROTATE_MS, stepIndex, shouldRotate, swipeStep } from "./carousel.js";

const idle = { length: 8, hovering: false, focused: false };

test("ROTATE_MS is seven seconds", () => {
  assert.equal(ROTATE_MS, 7000);
});

test("stepIndex wraps both ways and handles empty", () => {
  assert.equal(stepIndex(7, 1, 8), 0);
  assert.equal(stepIndex(0, -1, 8), 7);
  assert.equal(stepIndex(2, 1, 8), 3);
  assert.equal(stepIndex(0, 1, 0), 0);
});

test("swipeStep: left is next, right is previous, short or mostly vertical is nothing", () => {
  assert.equal(swipeStep(-40, 10), 1);
  assert.equal(swipeStep(40, -10), -1);
  assert.equal(swipeStep(-39, 0), 0);
  assert.equal(swipeStep(50, 60), 0);
});

test("shouldRotate ignores any paused flag and needs 2+ items and nothing holding it", () => {
  assert.equal(shouldRotate(idle), true);
  assert.equal(shouldRotate({ ...idle, length: 1 }), false);
  assert.equal(shouldRotate({ ...idle, paused: true }), true);
  for (const key of ["hovering", "focused"]) {
    assert.equal(shouldRotate({ ...idle, [key]: true }), false, key);
  }
});
