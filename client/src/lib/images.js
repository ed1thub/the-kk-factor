// Guardian thumbnails end in /500.jpg; the same path serves larger widths, but
// only up to the width of the crop (the x_y_w_h segment before the file name).
// Returns a srcset for sharp pictures, or null for any other URL.
const GUARDIAN_THUMB = /^(https:\/\/media\.guim\.co\.uk\/.+)\/500\.jpg$/
const CROP_WIDTH = /\/\d+_\d+_(\d+)_\d+$/

export function guardianSrcSet(url) {
  const match = GUARDIAN_THUMB.exec(url ?? '')
  if (!match) return null
  const base = match[1]
  const cropWidth = Number(CROP_WIDTH.exec(base)?.[1] ?? 0)
  // 500 always exists; larger widths only when the crop is at least that wide.
  return [500, 1000, 2000]
    .filter((w) => w === 500 || w <= cropWidth)
    .map((w) => `${base}/${w}.jpg ${w}w`)
    .join(', ')
}
