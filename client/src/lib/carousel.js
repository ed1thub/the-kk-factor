// Pure helpers for the Top stories carousel (components/TopStories.jsx).
export const ROTATE_MS = 7000;

// Next index after moving `step` places, wrapping both ways. 0 for an empty list.
export function stepIndex(index, step, length) {
  if (length <= 0) return 0;
  return (((index + step) % length) + length) % length;
}

const SWIPE_PX = 40;

// Step for a finger or mouse that moved dx, dy: left is next (1), right is previous (-1),
// and 0 while the move is short or mostly up or down.
export function swipeStep(dx, dy) {
  if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

// Auto-rotate only with 2 or more stories and nothing asking it to hold still.
// There is no pause button: hover and keyboard focus are the only holds.
export function shouldRotate({ length, hovering, focused }) {
  return length >= 2 && !hovering && !focused;
}
