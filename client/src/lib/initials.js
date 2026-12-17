// Avatar initials: first letters of the first two words, upper case; "?" when there is no name.
// Array.from keeps a letter made of two UTF-16 units whole.
export function initials(name) {
  const words = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return words.slice(0, 2).map((word) => Array.from(word)[0].toUpperCase()).join("");
}
