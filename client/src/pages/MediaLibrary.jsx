import { useEffect, useRef, useState } from "react";
import MediaUpload from "../components/MediaUpload";
import Toast from "../components/Toast";
import { deleteMedia, formatSize, listMedia } from "../lib/media";
import { formatDate } from "../lib/dates";


function MediaCard({ item, onDeleted }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [previewFailed, setPreviewFailed] = useState(false);
  const deleteButton = useRef(null);

  function cancel() {
    if (deleting) return;
    setConfirming(false);
    setError("");
    deleteButton.current.focus();
  }

  async function confirm() {
    if (deleting) return;
    setDeleting(true);
    setError("");
    try {
      await deleteMedia(item.id);
      onDeleted(item);
    } catch (failure) {
      setError(failure.message);
      setDeleting(false);
    }
  }

  return (
    <li className="cms-media-item">
      {item.kind === "image" && !previewFailed ? (
        <img src={item.url} alt={item.altText} loading="lazy" onError={() => setPreviewFailed(true)} />
      ) : (
        <div className="cms-media-placeholder">{item.kind === "audio" ? "Audio" : "Preview unavailable"}</div>
      )}
      <h2>{item.originalName}</h2>
      <p>Alt text: {item.altText || "none"}</p>
      <p>{item.contentType} | {formatSize(item.sizeBytes)}</p>
      <p>Uploaded {formatDate(item.createdAt)}</p>
      {item.deleting && <p className="cms-media-error">Deleting this file did not finish. Delete it again.</p>}
      <button type="button" ref={deleteButton} aria-expanded={confirming} onClick={() => setConfirming(true)}>
        Delete<span className="visually-hidden"> {item.originalName}</span>
      </button>
      {confirming && (
        <div
          className="cms-media-confirm"
          role="group"
          aria-label={`Delete ${item.originalName}? This cannot be undone.`}
          onKeyDown={(event) => { if (event.key === "Escape") cancel(); }}
        >
          <p>Delete this file? This cannot be undone.</p>
          {error && <p role="alert" className="cms-media-error">{error}</p>}
          {/* Focus starts on Cancel, so pressing Enter twice never deletes a file. */}
          <button type="button" autoFocus aria-disabled={deleting} onClick={cancel}>Cancel</button>
          <button type="button" className="cms-danger" aria-disabled={deleting} onClick={confirm}>
            {deleting ? "Deleting..." : "Delete permanently"}
          </button>
        </div>
      )}
    </li>
  );
}

// CMS media library (T2.13): list, search and delete, with upload (T2.26). AdminShell only renders it for Admins and
// Editors, and the API checks the role again on every request.
export default function MediaLibrary() {
  const [query, setQuery] = useState("");
  // A new object, even with the same values, loads the list again.
  const [request, setRequest] = useState({ search: "", page: 1 });
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [toast, setToast] = useState(null);
  const status = useRef(null);

  useEffect(() => {
    let active = true;
    listMedia(request)
      .then(({ media, pagination }) => {
        if (!active) return;
        // The last file of the last page was deleted: show the page before it.
        if (pagination.totalPages && request.page > pagination.totalPages) {
          setRequest({ ...request, page: pagination.totalPages });
          return;
        }
        setResult({ media, pagination });
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [request]);

  // Clears the list so the loading message shows while the new request runs.
  function load(next) {
    setResult(null);
    setFailed(false);
    setNotice("");
    setRequest(next);
  }

  // The button that was pressed disappears, so focus moves to the status line.
  function loadAndFocus(next) {
    load(next);
    status.current.focus();
  }

  function search(event) {
    event.preventDefault();
    load({ search: query.trim(), page: 1 });
  }

  function clearSearch() {
    setQuery("");
    loadAndFocus({ search: "", page: 1 });
  }

  // Newest first: the first page without a search always shows the new file.
  function uploaded() {
    setQuery("");
    load({ search: "", page: 1 });
  }

  function removed(item) {
    loadAndFocus({ ...request });
    setNotice(`${item.originalName} deleted. `);
    setToast({ text: `${item.originalName} deleted.`, id: item.id });
  }

  const { media = [], pagination } = result ?? {};
  let summary = "Loading media...";
  if (failed) summary = "";
  else if (result) {
    summary = `${pagination.total} ${pagination.total === 1 ? "file" : "files"}`;
    if (request.search) summary += ` matching "${request.search}"`;
    if (pagination.totalPages > 1) summary += `, page ${pagination.page} of ${pagination.totalPages}`;
  }

  return (
    <section className="cms-media">
      <h1>Media library</h1>
      <MediaUpload onUploaded={uploaded} />
      <form role="search" onSubmit={search}>
        <label htmlFor="media-search">Search by file name</label>
        <input id="media-search" type="search" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} />
        <button type="submit">Search</button>
      </form>
      <p role="status" tabIndex={-1} ref={status}>{notice}{summary}</p>
      {failed && (
        <>
          <p role="alert">The media library could not be loaded.</p>
          <button type="button" onClick={() => loadAndFocus({ ...request })}>Try again</button>
        </>
      )}
      {result && !media.length && !request.search && <p>No media has been uploaded yet.</p>}
      {result && request.search && <button type="button" onClick={clearSearch}>Show all files</button>}
      <ul className="cms-media-grid">
        {media.map((item) => <MediaCard key={item.id} item={item} onDeleted={removed} />)}
      </ul>
      {pagination?.totalPages > 1 && (
        <nav className="cms-media-pages" aria-label="Media pages">
          <button type="button" disabled={pagination.page === 1} onClick={() => loadAndFocus({ ...request, page: pagination.page - 1 })}>Previous</button>
          <button type="button" disabled={pagination.page === pagination.totalPages} onClick={() => loadAndFocus({ ...request, page: pagination.page + 1 })}>Next</button>
        </nav>
      )}
      {toast && <Toast key={toast.id} onDone={() => setToast(null)}>{toast.text}</Toast>}
    </section>
  );
}
