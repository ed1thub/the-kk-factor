import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import LiveStoryForm from "../components/LiveStoryForm";
import { formatDateTime } from "../lib/dates";
import { createStory, listStories } from "../lib/live";

// Live stories in the CMS, newest first (T3.28, US-11).
export default function LiveStories() {
  const navigate = useNavigate();
  // A new object, even with the same values, loads the list again.
  const [request, setRequest] = useState({ status: "active", page: 1 });
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const status = useRef(null);

  useEffect(() => {
    let active = true;
    listStories(request)
      .then((data) => { if (active) setResult(data); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [request]);

  function load(next) {
    setResult(null);
    setFailed(false);
    setRequest(next);
  }

  // The button that was pressed disappears, so focus moves to the status line.
  function loadAndFocus(next) {
    load(next);
    status.current.focus();
  }

  const open = async (fields) => navigate(`/admin/live/${(await createStory(fields)).id}`);

  let summary = "Loading live stories...";
  if (failed) summary = "";
  else if (result) {
    const { total, totalPages } = result.pagination;
    summary = `${total} ${request.status && `${request.status} `}${total === 1 ? "story" : "stories"}`;
    if (totalPages > 1) summary += `, page ${request.page} of ${totalPages}`;
  }

  return (
    <section className="cms-editor">
      <h1>Live updates</h1>
      <details className="cms-details">
        <summary>Open a new live story</summary>
        <p>Readers can see the story as soon as it is open.</p>
        <LiveStoryForm label="Open story" onSave={open} />
      </details>
      <label className="cms-filter">
        Show
        <select value={request.status} onChange={(event) => load({ status: event.target.value, page: 1 })}>
          <option value="active">Active stories</option>
          <option value="closed">Closed stories</option>
          <option value="">All stories</option>
        </select>
      </label>
      <p role="status" tabIndex={-1} ref={status}>{summary}</p>
      {failed && (
        <>
          <p role="alert">The live stories could not be loaded.</p>
          <div className="cms-actions"><button type="button" onClick={() => loadAndFocus({ ...request })}>Try again</button></div>
        </>
      )}
      <ul className="cms-article-list" role="list">
        {result?.stories.map((story) => (
          <li key={story.id}>
            <Link to={`/admin/live/${story.id}`}>{story.title}</Link>
            <p>
              {story.status} | opened {formatDateTime(story.createdAt)} | {story.lastUpdateAt ? `last update ${formatDateTime(story.lastUpdateAt)}` : "no updates yet"}
            </p>
          </li>
        ))}
      </ul>
      {result?.pagination.totalPages > 1 && (
        <nav className="cms-actions" aria-label="Live story pages">
          <button type="button" disabled={request.page === 1} onClick={() => loadAndFocus({ ...request, page: request.page - 1 })}>Previous</button>
          <button type="button" disabled={request.page >= result.pagination.totalPages} onClick={() => loadAndFocus({ ...request, page: request.page + 1 })}>Next</button>
        </nav>
      )}
    </section>
  );
}
