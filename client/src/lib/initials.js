// Avatar initials: first letters of the first two words, upper case; "?" when there is no name.
// NFC joins a letter and its separate accent, and the segmenter keeps a letter made of several
// code points (an accented or combined character) whole.
// Firefox before 125 has no Intl.Segmenter: there the first code point is used.
const letters = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

function firstLetter(word) {
  return letters ? letters.segment(word)[Symbol.iterator]().next().value.segment : Array.from(word)[0];
}

export function initials(name) {
  const words = String(name ?? "").normalize("NFC").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return words
    .slice(0, 2)
    .map((word) => firstLetter(word).toUpperCase())
    .join("");
}
