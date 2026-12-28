import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeftIcon, CircleAlertIcon, EyeIcon, ImageIcon, SaveIcon, SendIcon } from "lucide-react";
import { Alert, AlertAction, AlertDescription } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge, Cover, PageHeader } from "../components/CmsPage";
import CoverPicker from "../components/CoverPicker";
import LeaveGuard from "../components/LeaveGuard";
import RichTextEditor from "../components/RichTextEditor";
import Toast from "../components/Toast";
import { useAuth } from "../context/AuthContext";
import { articleBodyHtml } from "../lib/articleHtml";
import { changedFields, CONTENT_LIMIT, EMPTY_FORM, getArticle, saveArticle, setPublished, STATUSES, toForm } from "../lib/articles";
import { formatDateTime } from "../lib/dates";
import { getCategories } from "../lib/news";

const BackLink = () => (
  <Link to="/admin/articles" className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" aria-hidden="true" />Back to articles</Link>
);

const PANEL = "rounded-xl border bg-card p-4";

// CMS article editor (T2.11), for /admin/edit and /admin/edit/:id. AdminShell only renders it for
// Admins and Editors; the API checks the role and cleans the HTML again on every request.
export default function ArticleEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [loadState, setLoadState] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  const [categories, setCategories] = useState([]);
  const [cover, setCover] = useState(null); // { id, url } of the last picture that was loaded or chosen
  const [picking, setPicking] = useState(false); // the picture window is open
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
  const chooseButton = useRef(null);

  const dirty = Object.keys(changedFields(form, saved)).length > 0;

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
        setCover(loaded && { id: loaded.image, url: loaded.imageUrl });
        setPicking(false);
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
    return () => { active = false; };
  }, [id, attempt]);

  useEffect(() => {
    if (previewing) preview.current.focus();
  }, [previewing]);

  function set(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function chooseCover(item) {
    setCover(item);
    set("image", item.id);
    setPicking(false);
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
    const stored = await saveArticle(article, article ? changedFields(form, saved) : form);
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
    // Image links stop working after 15 minutes, so the preview of a saved cover gets a new one.
    if (!previewing && article?.image && article.image === form.image) {
      getArticle(article.id).then(({ image, imageUrl }) => setCover((current) => (current?.id === image ? { id: image, url: imageUrl } : current)), () => {});
    }
    setPreviewing(!previewing);
  }

  const title = id ? "Edit article" : "New article";
  if (loadState !== "ready") {
    return (
      <section className="cms-ui flex flex-col gap-5">
        <BackLink />
        <PageHeader title={title} />
        {loadState === "loading" && <div role="status"><span className="visually-hidden">Loading editor...</span><Skeleton className="h-96 rounded-xl" /></div>}
        {loadState !== "loading" && (
          <Alert variant="destructive">
            <CircleAlertIcon aria-hidden="true" />
            <AlertDescription>{loadState === "missing" ? "This article does not exist." : "The editor could not be loaded."}</AlertDescription>
            {loadState === "failed" && <AlertAction><Button variant="outline" onClick={() => setAttempt(attempt + 1)}>Try again</Button></AlertAction>}
          </Alert>
        )}
      </section>
    );
  }

  const status = STATUSES[article?.status] ?? { name: "New", tone: "grey" };
  const published = article?.status === "published";
  const draft = !article || article.status === "draft";
  const coverUrl = cover?.id === form.image ? cover?.url : null;

  return (
    <section>
      <div className="cms-ui flex flex-col gap-5">
        <BackLink />
        <PageHeader title={title}>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <Badge tone={status.tone}>{status.name}</Badge>
            <span>{article ? `Last changed ${formatDateTime(article.updatedAt)}` : "Not saved yet"}</span>
            {published && <Link className="text-ring underline underline-offset-4" to={`/article/${article.id}`}>View on the site</Link>}
          </p>
        </PageHeader>

        <form className="grid items-start gap-4 text-sm lg:grid-cols-[minmax(0,1fr)_20rem]" onSubmit={submit}>
          <fieldset disabled={busy} className={`grid min-w-0 gap-4 ${PANEL}`}>
            <legend className="visually-hidden">Text</legend>
            <div className="grid gap-1.5">
              <Label htmlFor="article-title">Title</Label>
              <Input id="article-title" className="h-11 md:text-lg font-semibold" required maxLength={200} value={form.title} onChange={(event) => set("title", event.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="article-summary">Summary</Label>
              <textarea id="article-summary" className="min-h-20 w-full resize-y rounded-lg border border-input bg-card px-3 py-2 text-base md:text-sm" required maxLength={500} rows={3} value={form.summary} onChange={(event) => set("summary", event.target.value)} />
            </div>
            <div className="grid min-w-0 gap-1.5">
              <p className="font-medium" aria-hidden="true">Article</p>
              <RichTextEditor value={form.content} onChange={(content) => set("content", content)} disabled={busy} />
            </div>
          </fieldset>

          {/* Stays in view beside a long text, but only where all of it fits. */}
          <div className={`grid min-w-0 gap-4 lg:[@media(min-height:45rem)]:sticky lg:top-4 ${PANEL}`}>
            <fieldset disabled={busy} className="grid min-w-0 gap-4">
              <legend className="visually-hidden">Details</legend>
              <div className="grid gap-1.5">
                <Label htmlFor="article-category">Category</Label>
                <NativeSelect id="article-category" required value={form.category} onChange={(event) => set("category", event.target.value)}>
                  <option value="">Choose a category</option>
                  {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5" role="group" aria-labelledby="article-cover">
                <p id="article-cover" className="font-medium">Cover picture</p>
                <Cover key={coverUrl} url={coverUrl} className="aspect-video h-auto w-full rounded-lg" />
                <div className="flex flex-wrap gap-2">
                  <Button ref={chooseButton} variant="outline" className="flex-1" aria-haspopup="dialog" onClick={() => setPicking(true)}>
                    <ImageIcon data-icon="inline-start" aria-hidden="true" />{form.image ? "Change picture" : "Choose picture"}
                  </Button>
                  {form.image && <Button variant="ghost" onClick={() => { set("image", null); chooseButton.current.focus(); }}>Remove</Button>}
                </div>
              </div>
              <label className="flex min-h-9 w-fit cursor-pointer items-center gap-2.5 font-medium pointer-coarse:min-h-11">
                <input type="checkbox" className="size-5 accent-primary" checked={form.isBreaking} onChange={(event) => set("isBreaking", event.target.checked)} />
                Breaking news
              </label>
            </fieldset>
            <div className="grid gap-3 border-t pt-4">
              {published && <p className="text-muted-foreground">Saved changes go live straight away.</p>}
              <div ref={feedback} tabIndex={-1} className="cms-feedback rounded-sm">
                <p role="status">{busy ? "Working..." : dirty ? "Unsaved changes" : notice}</p>
                <p role="alert" className="font-semibold text-destructive empty:hidden">{error}</p>
              </div>
              <div className="flex flex-wrap gap-2 *:flex-1">
                <Button type="submit" variant={published ? "default" : "outline"} className="aria-disabled:opacity-50" aria-disabled={busy}>
                  <SaveIcon data-icon="inline-start" aria-hidden="true" />{draft ? "Save draft" : "Save changes"}
                </Button>
                <Button variant="outline" aria-expanded={previewing} onClick={togglePreview}><EyeIcon data-icon="inline-start" aria-hidden="true" />Preview</Button>
              </div>
              {(draft || article.status === "unpublished") && (
                <Button type="submit" value="publish" className="aria-disabled:opacity-50" aria-disabled={busy}><SendIcon data-icon="inline-start" aria-hidden="true" />Publish now</Button>
              )}
              {published && user.role === "admin" && (
                <Button variant="outline" className="text-destructive hover:bg-destructive/10 hover:text-destructive aria-disabled:opacity-50" aria-disabled={busy} onClick={unpublish}>Unpublish</Button>
              )}
            </div>
          </div>
        </form>
      </div>
      {/* Outside .cms-ui, so it has the styles of the public article page and not those of the CMS. */}
      {previewing && (
        <section className="mt-4 rounded-xl border border-border bg-card p-4 md:px-8" aria-label="Preview" ref={preview} tabIndex={-1}>
          <p className="m-0 text-sm text-muted-foreground">Preview: readers see this once the article is published and saved.</p>
          <article className="article-page">
            <p className="eyebrow">{categories.find((category) => category.id === form.category)?.name}</p>
            <h2 className="cms-preview-title">{form.title}</h2>
            <p className="article-intro">{form.summary}</p>
            {coverUrl && <div className="image-frame article-image"><img src={coverUrl} alt="" /></div>}
            {/* The same cleaning as the public article page. */}
            <div className="article-body" dangerouslySetInnerHTML={{ __html: articleBodyHtml(form.content) }} />
          </article>
        </section>
      )}
      {/* The key gives each article its own window, so a late upload never reaches the next article. */}
      <CoverPicker key={article?.id ?? "new"} open={picking} onOpenChange={setPicking} current={form.image} onChoose={chooseCover} />
      {toast && <Toast key={toast.id} onDone={() => setToast(null)}>{toast.text}</Toast>}
      <LeaveGuard dirty={dirty} allow={(pathname) => pathname === `/admin/edit/${created.current}`} />
    </section>
  );
}
