// Guardian thumbnails end in /500.jpg; the same path serves larger widths.
// Returns a srcset for sharp pictures, or null for any other URL.
const GUARDIAN_THUMB = /^(https:\/\/media\.guim\.co\.uk\/.+)\/500\.jpg$/

export function guardianSrcSet(url) {
  const match = GUARDIAN_THUMB.exec(url ?? '')
  if (!match) return null
  const base = match[1]
  return [500, 1000, 2000].map((w) => `${base}/${w}.jpg ${w}w`).join(', ')
}
