import test from "node:test";
import assert from "node:assert/strict";
import { initials } from "./initials.js";

test("initials takes the first letters of the first two words", () => {
  assert.equal(initials("KK Staging Admin"), "KS");
  assert.equal(initials("élodie durand"), "ÉD");
});

test("initials handles one word, blank and missing names", () => {
  assert.equal(initials("Ana"), "A");
  assert.equal(initials("  "), "?");
  assert.equal(initials(undefined), "?");
});
