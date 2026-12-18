// Avatar initials: first letters of the first two words, upper case; "?" when there is no name.
// NFC joins a letter and its separate accent, and the segmenter keeps a letter made of several
// code points (an accented or combined character) whole.
const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function initials(name) {
  const words = String(name ?? "").normalize("NFC").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return words
    .slice(0, 2)
    .map((word) => letters.segment(word)[Symbol.iterator]().next().value.segment.toUpperCase())
    .join("");
}
