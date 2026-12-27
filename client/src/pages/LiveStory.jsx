import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import LeaveGuard from "../components/LeaveGuard";
import LiveStoryForm from "../components/LiveStoryForm";
import Toast from "../components/Toast";
import { articleBodyHtml } from "../lib/articleHtml";
import { formatDateTime } from "../lib/dates";
import { BODY_LIMIT, getStory, listUpdates, postUpdate, saveStory, textToHtml } from "../lib/live";

function Story({ id }) {
  const [story, setStory] = useState(null);
  const [loadState, setLoadState] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  const [feed, setFeed] = useState(null); // { updates, hasMore }, newest first
  const [feedFailed, setFeedFailed] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const running = useRef(false); // set at once, unlike state: a double click must not post twice
  const list = useRef(null);
  const firstOlder = useRef(null); // place in the list of the first update that was just added

  useEffect(() => {
    let active = true;
    Promise.all([getStory(id), listUpdates(id)])
      .then(([loaded, updates]) => {
        if (!active) return;
        setStory(loaded);
        setFeed(updates);
        setLoadState("ready");
      })
      .catch((failure) => {
        if (active) setLoadState(/HTTP 40[04]/.test(failure.message) ? "missing" : "failed");
      });
    return () => { active = false; };
  }, [id, attempt]);

  // The "earlier updates" button may be gone, so focus goes to the first update it added.
  useEffect(() => {
    if (firstOlder.current === null) return;
    list.current.children[firstOlder.current]?.focus();
    firstOlder.current = null;
  }, [feed]);

  function loadNewest() {
    setFeedFailed(false);
    return listUpdates(id).then(setFeed).catch(() => setFeedFailed(true));
  }

  async function loadOlder() {
    const before = feed.updates.at(-1).id;
    setFeedFailed(false);
    try {
      const older = await listUpdates(id, before);
      setFeed((current) => {
        // The list was loaded again in the meantime (a new post, or a second click).
        if (current.updates.at(-1).id !== before) return current;
        firstOlder.current = current.updates.length;
        return { updates: [...current.updates, ...older.updates], hasMore: older.hasMore };
      });
    } catch {
      setFeedFailed(true);
    }
  }

  function done(message) {
    setNotice(message);
    setToast({ key: Date.now(), message });
  }

  async function save(fields, message) {
    setNotice("");
    try {
      setStory(await saveStory(story, fields));
    } catch (failure) {
      if (failure.status === 409) await getStory(id).then(setStory, () => {});
      throw failure;
    }
    done(message);
  }

  async function run(action) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(failure.message);
    }
    running.current = false;
    setBusy(false);
  }

  function post(event) {
    event.preventDefault();
    run(async () => {
      const body = textToHtml(text);
      if (!body) throw new Error("Write the update first.");
      if (body.length > BODY_LIMIT) {
        throw new Error(`The update is too long: ${body.length} of ${BODY_LIMIT} characters, paragraphs and line breaks included.`);
      }
      try {
        await postUpdate(id, body);
      } catch (failure) {
        if (failure.status === 409) await getStory(id).then(setStory, () => {});
        // The update may have been saved although the answer was lost.
        if (!failure.status || failure.status >= 500) await loadNewest();
        throw failure;
      }
      setText("");
      done("Update posted.");
      await loadNewest(); // also shows what colleagues posted
    });
  }

  if (loadState !== "ready") {
    return (
      <section>
        <h1>Live story</h1>
        {loadState === "loading" && <p role="status">Loading live story...</p>}
        {loadState === "missing" && <p role="alert">This live story does not exist.</p>}
        {loadState === "failed" && (
          <>
            <p role="alert">The live story could not be loaded.</p>
            <div className="cms-actions">
              <button type="button" onClick={() => { setLoadState("loading"); setAttempt(attempt + 1); }}>Try again</button>
            </div>
          </>
        )}
        <p><Link to="/admin/live">Back to live updates</Link></p>
      </section>
    );
  }

  const live = story.status === "active";

  return (
    <section className="cms-editor">
      <p><Link to="/admin/live">Back to live updates</Link></p>
      <h1>{story.title}</h1>
      <p>
        <strong>Status: {story.status}</strong>
        {story.closedAt && `, closed ${formatDateTime(story.closedAt)}`}
        {story.article && <>. Linked article: <Link to={`/article/${story.article.id}`}>{story.article.title}</Link></>}
      </p>
      <div className="cms-actions">
        <button
          type="button"
          aria-disabled={busy}
          onClick={() => run(() => save({ status: live ? "closed" : "active" }, live ? "Story closed." : "Story reopened."))}
        >
          {live ? "Close story" : "Reopen story"}
        </button>
      </div>
      <details className="cms-details">
        <summary>Edit title and article</summary>
        <LiveStoryForm story={story} label="Save changes" onSave={(fields) => save(fields, "Changes saved.")} />
      </details>

      <h2>Post an update</h2>
      {!live && <p>This story is closed. Reopen it to post an update.</p>}
      {/* Text that was typed before a colleague closed the story stays on screen. */}
      {(live || text) && (
        <form onSubmit={post}>
          <fieldset>
            <legend className="visually-hidden">New update</legend>
            <label><span id="update-label">Update</span>
              {/* Named by the span alone: the whole label would also hold the typed text. */}
              <textarea aria-labelledby="update-label" rows={5} readOnly={busy} aria-describedby="update-help" value={text} onChange={(event) => setText(event.target.value)} />
            </label>
          </fieldset>
          <p id="update-help">Up to {BODY_LIMIT} characters. A blank line starts a new paragraph. A posted update cannot be changed or deleted; correct a mistake with a new update.</p>
          {live && (
            <div className="cms-actions">
              <button type="submit" className="cms-primary" aria-disabled={busy}>Post update</button>
            </div>
          )}
        </form>
      )}
      <div className="cms-feedback">
        <p role="status">{busy ? "Working..." : notice}</p>
        <p role="alert" className="cms-media-error">{error}</p>
      </div>

      <h2>Updates</h2>
      {!feed.updates.length && <p>No updates yet.</p>}
      <ul className="cms-article-list" role="list" ref={list}>
        {feed.updates.map((update) => (
          <li key={update.id} tabIndex={-1}>
            <p><time dateTime={update.createdAt}>{formatDateTime(update.createdAt)}</time> | {update.author}</p>
            <div className="cms-update" dangerouslySetInnerHTML={{ __html: articleBodyHtml(update.body) }} />
          </li>
        ))}
      </ul>
      {feedFailed && (
        <>
          <p role="alert">The updates could not be loaded.</p>
          <div className="cms-actions"><button type="button" onClick={loadNewest}>Load updates again</button></div>
        </>
      )}
      {feed.hasMore && (
        <div className="cms-actions"><button type="button" onClick={loadOlder}>Show earlier updates</button></div>
      )}
      {toast && <Toast key={toast.key} onDone={() => setToast(null)}>{toast.message}</Toast>}
      <LeaveGuard dirty={Boolean(text.trim())} />
    </section>
  );
}

// One live story in the CMS: post updates, edit, close or reopen it (T3.28, US-11). AdminShell only
// renders it for Admins and Editors; the API checks the role and cleans the text on every request.
export default function LiveStory() {
  const { id } = useParams();
  return <Story key={id} id={id} />;
}
