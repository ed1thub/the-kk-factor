import { createContext, useContext } from "react";

export const PlayerContext = createContext(null);

export function usePlayers() {
  return useContext(PlayerContext);
}
