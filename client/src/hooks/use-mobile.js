import { useSyncExternalStore } from "react"

const query = window.matchMedia("(max-width: 767px)")

function subscribe(onChange) {
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

export function useIsMobile() {
  return useSyncExternalStore(subscribe, () => query.matches)
}
