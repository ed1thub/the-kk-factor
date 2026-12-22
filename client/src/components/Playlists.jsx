import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { MAX_PLAYLISTS, createPlaylist, deletePlaylist, getPlaylists, swapped, tracksOf, updatePlaylist } from "../lib/playlists";
import { Icon, IconButton } from "./MusicPlayer";

// One saved playlist. run(request, done) sends a change and shows its error; done gets the answer.
function Playlist({ playlist, player, run, onChanged, onDeleted }) {
  const [mode, setMode] = useState(""); // "", "rename" or "delete"
  const renameButton = useRef(null);
  const deleteButton = useRef(null);
  const list = tracksOf(playlist, player.tracks);

  function close(button) {
    setMode("");
    button.current.focus();
  }

  function rename(event) {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get("name").trim();
    run(name && (() => updatePlaylist(playlist.id, { name })), (saved) => {
      onChanged(saved, `Renamed to "${saved.name}".`);
      close(renameButton);
    });
  }

  function move(item, by) {
    const other = list[list.indexOf(item) + by];
    if (!other) return;
    run(() => updatePlaylist(playlist.id, { tracks: swapped(playlist.tracks, item.id, other.id) }), (saved) => {
      onChanged(saved, `"${item.title}" is now ${list.indexOf(other) + 1} of ${list.length}.`);
    });
  }

  function remove(event, item) {
    const row = event.currentTarget.closest("li");
    run(() => updatePlaylist(playlist.id, { tracks: playlist.tracks.filter((id) => id !== item.id) }), (saved) => {
      // The pressed button goes away with its row, so focus moves to the neighbour, or to the playlist.
      const neighbour = row.nextElementSibling ?? row.previousElementSibling;
      (neighbour?.querySelector("button:last-of-type") ?? row.closest("details").querySelector("summary")).focus();
      onChanged(saved, `"${item.title}" removed from "${saved.name}".`);
    });
  }

  return (
    <li>
      <details>
        <summary>
          <h3>{playlist.name}</h3>
          <span>{list.length} {list.length === 1 ? "track" : "tracks"}</span>
        </summary>
        <div className="playlist-actions">
          {list.length > 0 && (
            <button type="button" className="music-button is-main" onClick={() => player.playList(list)}>
              Play<span className="visually-hidden"> {playlist.name}</span>
            </button>
          )}
          <button type="button" className="music-button" ref={renameButton} aria-expanded={mode === "rename"} onClick={() => setMode("rename")}>
            Rename<span className="visually-hidden"> {playlist.name}</span>
          </button>
          <button type="button" className="music-button" ref={deleteButton} aria-expanded={mode === "delete"} onClick={() => setMode("delete")}>
            Delete<span className="visually-hidden"> {playlist.name}</span>
          </button>
        </div>
        {mode === "rename" && (
          <form className="playlist-form" onSubmit={rename} onKeyDown={(event) => { if (event.key === "Escape") close(renameButton); }}>
            <label>
              New name
              <input name="name" defaultValue={playlist.name} maxLength={100} required autoFocus autoComplete="off" />
            </label>
            <div className="playlist-actions">
              <button type="submit" className="music-button is-main">Save name</button>
              <button type="button" className="music-button" onClick={() => close(renameButton)}>Cancel</button>
            </div>
          </form>
        )}
        {mode === "delete" && (
          <div role="group" aria-label={`Delete ${playlist.name}?`} onKeyDown={(event) => { if (event.key === "Escape") close(deleteButton); }}>
            <p className="music-note">Delete this playlist? This cannot be undone.</p>
            <div className="playlist-actions">
              {/* Focus starts on Cancel, so pressing Enter twice never deletes a playlist. */}
              <button type="button" className="music-button" autoFocus onClick={() => close(deleteButton)}>Cancel</button>
              <button type="button" className="music-button is-main" onClick={() => run(() => deletePlaylist(playlist.id), () => onDeleted(playlist))}>
                Delete playlist
              </button>
            </div>
          </div>
        )}
        {list.length === 0 && <p className="music-note">No tracks in this playlist yet.</p>}
        <ol className="playlist-tracks" role="list">
          {list.map((item, at) => (
            <li key={item.id}>
              <span className="music-pick-text">{item.title}</span>
              {/* aria-disabled, not disabled: a track that reaches the end keeps the keyboard focus. */}
              <IconButton label={`Move ${item.title} up`} tip="Up" aria-disabled={at === 0} onClick={() => move(item, -1)}>
                <Icon names={["up"]} />
              </IconButton>
              <IconButton label={`Move ${item.title} down`} tip="Down" aria-disabled={at === list.length - 1} onClick={() => move(item, 1)}>
                <Icon names={["down"]} />
              </IconButton>
              <IconButton label={`Remove ${item.title} from ${playlist.name}`} tip="Remove" onClick={(event) => remove(event, item)}>
                <Icon names={["remove"]} />
              </IconButton>
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}

function ReaderPlaylists({ player }) {
  const [lists, setLists] = useState(null);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState("");
  const [picked, setPicked] = useState(null); // track ID; the current track until the reader picks one
  const [target, setTarget] = useState(""); // playlist ID, or "" for a new one
  const [name, setName] = useState("");
  const busy = useRef(false);
  const status = useRef(null);
  const saveButton = useRef(null);

  function load() {
    getPlaylists().then(setLists, () => setFailed(true));
  }
  useEffect(load, []);

  // One change at a time: each one sends the whole track list, so two at once would undo each other.
  // No request means that the name was only spaces.
  async function run(request, done) {
    if (busy.current) return;
    if (!request) return setMessage("Give the playlist a name.");
    busy.current = true;
    setMessage("");
    try {
      done(await request());
    } catch (error) {
      setMessage(error.message);
    } finally {
      busy.current = false;
    }
  }

  function changed(saved, text) {
    setLists((all) => (all.some(({ id }) => id === saved.id) ? all.map((one) => (one.id === saved.id ? saved : one)) : [...all, saved]));
    setMessage(text);
  }

  function deleted({ id, name: gone }) {
    status.current.focus();
    setLists((all) => all.filter((one) => one.id !== id));
    if (target === id) setTarget("");
    setMessage(`"${gone}" deleted.`);
  }

  const track = player.tracks.find(({ id }) => id === picked) ?? player.track;

  function save(event) {
    event.preventDefault();
    const list = lists.find(({ id }) => id === target);
    if (list?.tracks.includes(track.id)) return setMessage(`"${track.title}" is already in "${list.name}".`);
    if (!list && lists.length >= MAX_PLAYLISTS) return setMessage(`You can have ${MAX_PLAYLISTS} playlists. Delete one first.`);
    const request = list
      ? () => updatePlaylist(list.id, { tracks: [...list.tracks, track.id] })
      : name.trim() && (() => createPlaylist(name.trim(), [track.id]));
    run(request, (saved) => {
      saveButton.current.focus(); // the name field goes away
      changed(saved, `"${track.title}" saved to "${saved.name}".`);
      setTarget(saved.id);
      setPicked(null);
      setName("");
    });
  }

  if (failed) {
    return (
      <>
        <p className="playlist-status" role="alert">Your playlists could not be loaded.</p>
        <button type="button" className="music-button" onClick={() => { setFailed(false); load(); }}>Try again</button>
      </>
    );
  }
  if (!lists) return <p className="music-note">Loading playlists...</p>;

  return (
    <>
      <form className="playlist-form" onSubmit={save}>
        {/* Not wrapped in the label: its text would then include every option. */}
        <label htmlFor="playlist-track">Track</label>
        <select id="playlist-track" value={track.id} onChange={(event) => setPicked(event.target.value)}>
          {player.tracks.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <label htmlFor="playlist-target">Playlist</label>
        <select id="playlist-target" value={target} onChange={(event) => setTarget(event.target.value)}>
          <option value="">New playlist</option>
          {lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
        </select>
        {!target && (
          <>
            <label htmlFor="playlist-name">Playlist name</label>
            <input id="playlist-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required autoComplete="off" />
          </>
        )}
        <button type="submit" className="music-button is-main" ref={saveButton}>Save to playlist</button>
      </form>
      <p className="playlist-status" role="status" tabIndex={-1} ref={status}>{message}</p>
      <ul className="playlist-list" role="list">
        {lists.map((list) => (
          <Playlist key={list.id} playlist={list} player={player} run={run} onChanged={changed} onDeleted={deleted} />
        ))}
      </ul>
    </>
  );
}

// Playlists panel of the music page (T2.08). The API gives playlists to Readers only, and checks that on every request.
export default function Playlists({ player }) {
  const { user, loading } = useAuth();
  return (
    <section className="music-playlists" aria-labelledby="music-playlists-title">
      <h2 id="music-playlists-title">Playlists</h2>
      {loading ? null : !user ? (
        <p className="music-note"><Link to="/login">Log in</Link> to save playlists</p>
      ) : user.role !== "reader" ? (
        <p className="music-note">Playlists are for Reader accounts.</p>
      ) : (
        <ReaderPlaylists key={user.id} player={player} />
      )}
    </section>
  );
}
