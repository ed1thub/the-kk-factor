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

test("initials keeps accented and combined letters whole", () => {
  // "e" followed by a separate combining accent, as some keyboards type it.
  assert.equal(initials("e\u0301lodie Durand"), "ÉD");
  assert.equal(initials("नमस्ते दुनिया"), "नदु"); // "दु" is one letter: consonant and vowel sign
});

test("initials still works in a browser without Intl.Segmenter", async () => {
  const saved = Intl.Segmenter;
  delete Intl.Segmenter;
  try {
    // A fresh copy of the module, loaded while Intl.Segmenter is missing.
    const { initials: plain } = await import("./initials.js?no-segmenter");
    assert.equal(plain("Élodie Durand"), "ÉD");
  } finally {
    Intl.Segmenter = saved;
  }
});
