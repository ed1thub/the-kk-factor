// Pure helpers for the Top stories carousel (components/TopStories.jsx).
export const ROTATE_MS = 4000;

// Next index after moving `step` places, wrapping both ways. 0 for an empty list.
export function stepIndex(index, step, length) {
  if (length <= 0) return 0;
  return (((index + step) % length) + length) % length;
}

// Auto-rotate only with 2 or more stories and nothing asking it to hold still.
// Reduced motion is handled by starting the carousel paused, so Play still works.
export function shouldRotate({ length, paused, hovering, focused }) {
  return length >= 2 && !paused && !hovering && !focused;
}
