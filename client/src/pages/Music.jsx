import { useEffect } from "react";
import LoadingState from "../components/LoadingState";
import MusicPlayer from "../components/MusicPlayer";
import Playlists from "../components/Playlists";
import { usePlayers } from "../context/PlayerContext";

export default function Music() {
  const { music: player } = usePlayers();

  useEffect(() => {
    player.open();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    // The same dark room as the radio page.
    <div className="radio-room music-room">
      <p className="radio-eyebrow">MUSIC</p>
      <h1>The listening room.</h1>
      {player.state === "loading" ? (
        <LoadingState>Loading music...</LoadingState>
      ) : player.state === "unavailable" ? (
        <p className="radio-note" role="alert">Music is not available right now. Please try again later.</p>
      ) : player.track ? (
        <MusicPlayer player={player}>
          <Playlists player={player} />
        </MusicPlayer>
      ) : (
        <p className="radio-note">There is no music to play yet.</p>
      )}
    </div>
  );
}
