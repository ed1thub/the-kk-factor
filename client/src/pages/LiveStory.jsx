import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeftIcon, CircleAlertIcon, PencilIcon, SendIcon } from "lucide-react";
import { Alert, AlertAction, AlertDescription } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge, PageHeader, Panel } from "../components/CmsPage";
import LeaveGuard from "../components/LeaveGuard";
import LiveStoryForm from "../components/LiveStoryForm";
import Toast from "../components/Toast";
import { articleBodyHtml } from "../lib/articleHtml";
import { formatDateTime } from "../lib/dates";
import { BODY_LIMIT, getStory, listUpdates, postUpdate, saveStory, textToHtml } from "../lib/live";

const BackLink = () => (
  <Link to="/admin/live" className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4" aria-hidden="true" />Back to live updates</Link>
);

const Failure = ({ children, retry, onRetry }) => (
  <Alert variant="destructive">
    <CircleAlertIcon aria-hidden="true" />
    <AlertDescription>{children}</AlertDescription>
    {onRetry && <AlertAction><Button variant="outline" onClick={onRetry}>{retry}</Button></AlertAction>}
  </Alert>
);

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
  const [editing, setEditing] = useState(false);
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
      <section className="cms-ui flex flex-col gap-5">
        <BackLink />
        <PageHeader title="Live story" />
        {loadState === "loading" && <div role="status"><span className="visually-hidden">Loading live story...</span><Skeleton className="h-64 rounded-xl" /></div>}
        {loadState === "missing" && <Failure>This live story does not exist.</Failure>}
        {loadState === "failed" && <Failure retry="Try again" onRetry={() => { setLoadState("loading"); setAttempt(attempt + 1); }}>The live story could not be loaded.</Failure>}
      </section>
    );
  }

  const live = story.status === "active";

  return (
    <section className="cms-ui flex flex-col gap-5">
      <BackLink />
      <PageHeader
        title={story.title}
        actions={(
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" aria-haspopup="dialog" onClick={() => setEditing(true)}><PencilIcon data-icon="inline-start" aria-hidden="true" />Edit details</Button>
            <Button
              variant="outline"
              className="aria-disabled:opacity-50"
              aria-disabled={busy}
              onClick={() => run(() => save({ status: live ? "closed" : "active" }, live ? "Story closed." : "Story reopened."))}
            >
              {live ? "Close story" : "Reopen story"}
            </Button>
          </div>
        )}
      >
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
          {live ? <Badge tone="red">Live</Badge> : <Badge tone="grey">Closed</Badge>}
          <span>{live ? `Opened ${formatDateTime(story.createdAt)}` : `Closed ${formatDateTime(story.closedAt)}`}</span>
          {story.article && <span>Linked article: <Link className="text-ring underline underline-offset-4" to={`/article/${story.article.id}`}>{story.article.title}</Link></span>}
        </p>
      </PageHeader>

      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr] *:min-w-0">
        <Panel>
          <form className="grid gap-3 p-4 text-sm" onSubmit={post}>
            <h2 className="font-semibold">Post an update</h2>
            {!live && <p>This story is closed. Reopen it to post an update.</p>}
            {/* Text that was typed before a colleague closed the story stays on screen. */}
            {(live || text) && (
              <>
                <textarea
                  className="min-h-36 w-full resize-y rounded-lg border border-input bg-card px-3 py-2 text-base md:text-sm"
                  aria-label="Update"
                  aria-describedby="update-help"
                  placeholder="What just happened?"
                  rows={6}
                  readOnly={busy}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                />
                <p id="update-help" className="text-muted-foreground">Up to {BODY_LIMIT} characters. A blank line starts a new paragraph. A posted update cannot be changed or deleted; correct a mistake with a new update.</p>
              </>
            )}
            <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
              <p role="status" className="mr-auto">{busy ? "Working..." : notice}</p>
              {/* The API counts the paragraphs and line breaks too. */}
              {live && <span className="text-muted-foreground tabular-nums">{textToHtml(text).length} of {BODY_LIMIT}</span>}
              {live && <Button type="submit" className="aria-disabled:opacity-50" aria-disabled={busy}><SendIcon data-icon="inline-start" aria-hidden="true" />Post update</Button>}
            </div>
            <p role="alert" className="font-semibold text-destructive empty:hidden">{error}</p>
          </form>
        </Panel>

        <Panel>
          <h2 className="border-b p-4 text-sm font-semibold">Timeline</h2>
          {!feed.updates.length && <p className="p-4 text-sm text-muted-foreground">No updates yet.</p>}
          <ul role="list" ref={list}>
            {feed.updates.map((update) => (
              <li key={update.id} tabIndex={-1} className="flex gap-3 border-b px-4 py-3 text-sm -outline-offset-2 last:border-b-0">
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${live ? "bg-live-foreground" : "bg-input"}`} aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-muted-foreground"><time dateTime={update.createdAt}>{formatDateTime(update.createdAt)}</time>, {update.author}</p>
                  <div className="cms-update mt-0.5 wrap-anywhere [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-2 [&_ul]:list-disc [&_ul]:pl-5" dangerouslySetInnerHTML={{ __html: articleBodyHtml(update.body) }} />
                </div>
              </li>
            ))}
          </ul>
          {feedFailed && <div className="border-t p-4"><Failure retry="Load updates again" onRetry={loadNewest}>The updates could not be loaded.</Failure></div>}
          {feed.hasMore && <div className="border-t p-3"><Button variant="outline" className="w-full" onClick={loadOlder}>Show earlier updates</Button></div>}
        </Panel>
      </div>

      {/* A click beside the window does not close it, so typed text is not lost by accident. */}
      <Dialog open={editing} onOpenChange={setEditing} disablePointerDismissal>
        <DialogContent className="p-5 sm:max-w-lg">
          <DialogHeader><DialogTitle>Edit details</DialogTitle></DialogHeader>
          <LiveStoryForm story={story} label="Save changes" onSave={(fields) => save(fields, "Changes saved.").then(() => setEditing(false))} />
        </DialogContent>
      </Dialog>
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
