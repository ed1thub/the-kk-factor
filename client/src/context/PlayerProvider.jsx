import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { PlayerContext } from "./PlayerContext";
import { isCms } from "../lib/adminAccess";
import { useMusicPlayer } from "../lib/useMusicPlayer";
import { useRadioPlayer } from "../lib/useRadioPlayer";

// Both players live above the routes, so the sound goes on when the page changes (T2.07).
export default function PlayerProvider({ children }) {
  const music = useMusicPlayer();
  const radio = useRadioPlayer();
  const [source, setSource] = useState(null); // "music" or "radio": the one started last
  const [open, setOpen] = useState(false); // the player bar shows
  const cms = isCms(useLocation().pathname);

  // The audio elements' own play event calls this, so every way to start one pauses the other.
  function take(name) {
    (name === "music" ? radio : music).pause();
    setSource(name);
    setOpen(true);
  }

  function close() {
    music.pause();
    radio.pause();
    setOpen(false);
  }

  useEffect(() => {
    if (!cms) return; // the CMS has no player bar, so nothing may play there without controls
    music.pause();
    radio.pause();
  });

  // A station the browser cannot play never sends a play event, but its message must still show.
  function playStation(station) {
    take("radio");
    radio.play(station);
  }

  return (
    <PlayerContext value={{ music, radio: { ...radio, play: playStation }, source, open: open && !cms, close }}>
      {/* Always rendered: both hooks need their element from the first render on. */}
      <audio {...music.audioProps} onPlay={() => take("music")} />
      <audio ref={radio.audioRef} preload="none" onPlay={() => take("radio")} />
      {children}
    </PlayerContext>
  );
}
