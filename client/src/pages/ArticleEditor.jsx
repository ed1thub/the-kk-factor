import { useEffect, useRef, useState } from "react";
import { Link, useBlocker, useNavigate, useParams } from "react-router-dom";
import MediaUpload from "../components/MediaUpload";
import RichTextEditor from "../components/RichTextEditor";
import Toast from "../components/Toast";
import { useAuth } from "../context/AuthContext";
import { articleBodyHtml } from "../lib/articleHtml";
import { changedFields, CONTENT_LIMIT, EMPTY_FORM, getArticle, saveArticle, setPublished, toForm } from "../lib/articles";
import { listImages } from "../lib/media";
import { getCategories } from "../lib/news";

// Asks before unsaved text is lost. The dialog is the browser's own, so Escape and keyboard
// focus already work; closing it any way other than Leave keeps the reader on the page.
function LeaveDialog({ blocker }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return (
    <dialog ref={dialog} className="cms-dialog" aria-labelledby="leave-title" onClose={() => blocker.reset()}>
      <h2 id="leave-title">Leave without saving?</h2>
      <p>Your unsaved changes will be lost.</p>
      <div className="cms-actions">
        <button type="button" onClick={() => dialog.current.close()}>Keep editing</button>
        <button type="button" onClick={() => blocker.proceed()}>Leave</button>
      </div>
    </dialog>
  );
}

// CMS article editor (T2.11), for /admin/edit and /admin/edit/:id. AdminShell only renders it for
// Admins and Editors; the API checks the role and cleans the HTML again on every request.
export default function ArticleEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [loadState, setLoadState] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  const [categories, setCategories] = useState([]);
  const [images, setImages] = useState([]);
  const [article, setArticle] = useState(null); // as stored by the server; null for a new one
  const [saved, setSaved] = useState(EMPTY_FORM);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const created = useRef(null);
  const feedback = useRef(null);
  const preview = useRef(null);

  const dirty = Object.keys(changedFields(form, saved)).length > 0;

  // The article still works without a cover list, so a failure only leaves the list empty.
  function loadImages() {
    listImages().then(setImages).catch(() => {});
  }

  useEffect(() => {
    // This page just created the draft and moved to its address: it is already on screen.
    if (id && id === created.current) return;
    created.current = null;
    let active = true;
    setLoadState("loading");
    Promise.all([getCategories(), id ? getArticle(id) : null])
      .then(([categoryList, loaded]) => {
        if (!active) return;
        const next = loaded ? toForm(loaded) : EMPTY_FORM;
        setCategories(categoryList);
        setArticle(loaded);
        setSaved(next);
        setForm(next);
        setNotice("");
        setError("");
        setPreviewing(false);
        setLoadState("ready");
      })
      .catch((failure) => {
        if (active) setLoadState(/HTTP 40[04]/.test(failure.message) ? "missing" : "failed");
      });
    loadImages();
    return () => { active = false; };
  }, [id, attempt]);

  useEffect(() => {
    if (previewing) preview.current.focus();
  }, [previewing]);

  // Reload and closing the tab: only the browser can ask here.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty
    && nextLocation.pathname !== currentLocation.pathname
    && nextLocation.pathname !== `/admin/edit/${created.current}`);

  function set(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function coverUploaded(item) {
    setImages((current) => [item, ...current]);
    set("image", item.id);
  }

  async function run(action) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const text = await action();
      setNotice(text);
      setToast({ text, id: Date.now() });
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(false);
    feedback.current?.focus();
  }

  async function save() {
    const stored = await saveArticle(article?.id, article ? changedFields(form, saved) : form);
    const next = toForm(stored);
    setArticle(stored);
    setSaved(next);
    setForm(next);
    if (!article) {
      created.current = stored.id;
      navigate(`/admin/edit/${stored.id}`, { replace: true });
    }
    return stored;
  }

  function submit(event) {
    event.preventDefault();
    const publish = event.nativeEvent.submitter?.value === "publish";
    run(async () => {
      if (!form.content) throw new Error("Write the article body first.");
      if (form.content.length > CONTENT_LIMIT) {
        throw new Error(`The article body is too long: ${form.content.length} of ${CONTENT_LIMIT} characters, formatting included.`);
      }
      // A draft saved here stays saved if publishing then fails, so a retry never makes a second one.
      const current = dirty || !article ? await save() : article;
      if (!publish) return current.status === "draft" ? "Saved as draft." : "Changes saved.";
      setArticle(await setPublished(current.id, true));
      return "Published.";
    });
  }

  function unpublish() {
    run(async () => {
      setArticle(await setPublished(article.id, false));
      return "Unpublished. Readers can no longer see this article.";
    });
  }

  function togglePreview() {
    if (!previewing) loadImages(); // image links stop working after 15 minutes
    setPreviewing(!previewing);
  }

  const heading = <h1>{id ? "Edit article" : "New article"}</h1>;
  if (loadState === "loading") return <section>{heading}<p role="status">Loading editor...</p></section>;
  if (loadState === "missing") return <section>{heading}<p role="alert">This article does not exist.</p><Link to="/admin/articles">Back to articles</Link></section>;
  if (loadState === "failed") {
    return (
      <section>
        {heading}
        <p role="alert">The editor could not be loaded.</p>
        <div className="cms-actions"><button type="button" onClick={() => setAttempt(attempt + 1)}>Try again</button></div>
      </section>
    );
  }

  const status = article?.status ?? "new, not saved yet";
  const published = status === "published";
  const cover = images.find((image) => image.id === form.image);

  return (
    <section className="cms-editor">
      {heading}
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <legend className="visually-hidden">Article</legend>
          <label>Title
            <input required maxLength={200} value={form.title} onChange={(event) => set("title", event.target.value)} />
          </label>
          <label>Summary
            <textarea required maxLength={500} rows={3} value={form.summary} onChange={(event) => set("summary", event.target.value)} />
          </label>
          <label>Category
            <select required value={form.category} onChange={(event) => set("category", event.target.value)}>
              <option value="">Choose a category</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label>Cover image (from the media library)
            <select value={form.image ?? ""} onChange={(event) => set("image", event.target.value || null)}>
              <option value="">No image</option>
              {form.image && !cover && <option value={form.image}>Current image</option>}
              {images.map((image) => <option key={image.id} value={image.id}>{image.originalName}</option>)}
            </select>
          </label>
          {/* The key gives each article its own form, so a late upload never reaches the next article. */}
          <MediaUpload key={article?.id ?? "new"} imagesOnly onUploaded={coverUploaded} />
          <label className="cms-check">
            <input type="checkbox" checked={form.isBreaking} onChange={(event) => set("isBreaking", event.target.checked)} />
            Breaking news
          </label>
          <RichTextEditor value={form.content} onChange={(content) => set("content", content)} disabled={busy} />
        </fieldset>
        <p>
          <strong>Status: {status}</strong>
          {published && <>. Saved changes go live straight away. <Link to={`/article/${article.id}`}>View on the site</Link></>}
        </p>
        <div ref={feedback} tabIndex={-1} className="cms-feedback">
          <p role="status">{busy ? "Working..." : dirty ? "Unsaved changes" : notice}</p>
          <p role="alert" className="cms-media-error">{error}</p>
        </div>
        <div className="cms-actions">
          <button type="submit" aria-disabled={busy}>{!article || status === "draft" ? "Save draft" : "Save changes"}</button>
          <button type="button" aria-expanded={previewing} onClick={togglePreview}>Preview</button>
          {(!article || status === "draft" || status === "unpublished") && (
            <button type="submit" value="publish" className="cms-primary" aria-disabled={busy}>Publish now</button>
          )}
          {published && user.role === "admin" && (
            <button type="button" aria-disabled={busy} onClick={unpublish}>Unpublish</button>
          )}
        </div>
      </form>
      {previewing && (
        <section className="cms-preview" aria-label="Preview" ref={preview} tabIndex={-1}>
          <p>Preview: readers see this once the article is published and saved.</p>
          <article className="article-page">
            <p className="eyebrow">{categories.find((category) => category.id === form.category)?.name}</p>
            <h2 className="cms-preview-title">{form.title}</h2>
            <p className="article-intro">{form.summary}</p>
            {cover && <div className="image-frame article-image"><img src={cover.url} alt="" /></div>}
            {/* The same cleaning as the public article page. */}
            <div className="article-body" dangerouslySetInnerHTML={{ __html: articleBodyHtml(form.content) }} />
          </article>
        </section>
      )}
      {toast && <Toast key={toast.id} onDone={() => setToast(null)}>{toast.text}</Toast>}
      {blocker.state === "blocked" && <LeaveDialog blocker={blocker} />}
    </section>
  );
}
