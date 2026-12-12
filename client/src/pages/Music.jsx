import { Link } from "react-router-dom";
import MusicPlayer from "../components/musicplayer";
import "../components/music.css";

export default function Music() {
  return (
    <article className="music-page">
      <header className="music-page__hero">
        <div>
          <p className="music-page__eyebrow">THE KK FACTOR · LISTEN</p>
          <h1>Find your frequency.</h1>
          <p className="music-page__intro">
            A little room for the sounds behind the stories. Press play and
            settle in.
          </p>
        </div>
        <div className="music-page__stamp" aria-label="The listening room">
          <span>KK</span>
          <small>LISTENING<br />ROOM</small>
        </div>
      </header>

      <div className="music-page__body">
        <MusicPlayer />

        <aside className="music-page__sidebar" aria-label="About the player">
          <section className="music-page__note">
            <p className="music-page__note-label">THE ROTATION</p>
            <h2>Three sample tracks. One place to press play.</h2>
            <p>
              Move through the queue, set the pace, or let shuffle choose what
              comes next.
            </p>
          </section>

          <section className="music-page__shortcuts">
            <p className="music-page__note-label">PLAYBACK NOTES</p>
            <ul>
              <li><span>SPACE</span> Play or pause</li>
              <li><span>← / →</span> Seek 10 seconds</li>
              <li><span>QUEUE</span> Select or remove a track</li>
            </ul>
          </section>
        </aside>
      </div>

      <footer className="music-page__footer">
        <span>THE LISTENING ROOM · SAMPLE EDITION</span>
        <Link to="/">Back to today’s edition <span aria-hidden="true">↗</span></Link>
      </footer>
    </article>
  );
}
