// Pure helpers for the Top stories carousel (components/TopStories.jsx).
export const ROTATE_MS = 7000;

// Next index after moving `step` places, wrapping both ways. 0 for an empty list.
export function stepIndex(index, step, length) {
  if (length <= 0) return 0;
  return (((index + step) % length) + length) % length;
}

// Auto-rotate only with 2 or more stories and nothing asking it to hold still.
// There is no pause button: hover and keyboard focus are the only holds.
export function shouldRotate({ length, hovering, focused }) {
  return length >= 2 && !hovering && !focused;
}
