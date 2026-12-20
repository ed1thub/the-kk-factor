import LoadingState from "../components/LoadingState";
import MusicPlayer from "../components/MusicPlayer";
import { useMusicPlayer } from "../lib/useMusicPlayer";

export default function Music() {
  const player = useMusicPlayer();

  return (
    // The same dark room as the radio page.
    <div className="radio-room music-room">
      <p className="radio-eyebrow">MUSIC</p>
      <h1>The listening room.</h1>
      {/* Always rendered: the hook needs the element from the first render on. */}
      <audio {...player.audioProps} />
      {player.state === "loading" ? (
        <LoadingState>Loading music...</LoadingState>
      ) : player.state === "unavailable" ? (
        <p className="radio-note" role="alert">Music is not available right now. Please try again later.</p>
      ) : player.track ? (
        <MusicPlayer player={player} />
      ) : (
        <p className="radio-note">There is no music to play yet.</p>
      )}
    </div>
  );
}
