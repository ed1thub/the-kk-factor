import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { AudioLinesIcon, CircleAlertIcon, ImageOffIcon, ImagesIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { Alert, AlertAction, AlertDescription } from "@/components/reui/alert";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { FilterTabs, PageHeader, Pager, Panel, SearchField, Toolbar } from "../components/CmsPage";
import MediaPreview from "../components/MediaPreview";
import MediaUpload from "../components/MediaUpload";
import Toast from "../components/Toast";
import { countMedia, deleteMedia, formatSize, listMedia, typeName } from "../lib/media";

const TABS = [["", "All"], ["image", "Pictures"], ["audio", "Audio"]];
const NOUNS = { "": ["file", "files"], image: ["picture", "pictures"], audio: ["audio file", "audio files"] };
const GRID = "grid grid-cols-2 gap-3 p-3 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] sm:gap-4 sm:p-4";

// The Delete button of a card and of the preview, with its question.
function DeleteButton({ item, onDeleted, children, ...button }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const deleteButton = useRef(null);
  const cancelButton = useRef(null);
  const gone = useRef(false);

  function cancel() {
    if (deleting) return;
    setConfirming(false);
    setError("");
  }

  async function confirm() {
    if (deleting) return;
    setDeleting(true);
    setError("");
    try {
      await deleteMedia(item.id);
      gone.current = true;
      onDeleted(item);
    } catch (failure) {
      setError(failure.message);
      setDeleting(false);
    }
  }

  return (
    <>
      <Button {...button} ref={deleteButton} aria-haspopup="dialog" onClick={() => setConfirming(true)}>
        <Trash2Icon aria-hidden="true" />
        {children}
      </Button>
      <AlertDialog open={confirming} onOpenChange={(open) => { if (!open) cancel(); }}>
        {/* Focus starts on Cancel, so pressing Enter twice never deletes a file. After a deletion the page moves the focus. */}
        <AlertDialogContent initialFocus={cancelButton} finalFocus={() => (gone.current ? false : deleteButton.current)}>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this file?</AlertDialogTitle>
            <AlertDialogDescription className="wrap-anywhere">{item.originalName} will be deleted. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {error && <Alert variant="destructive"><CircleAlertIcon aria-hidden="true" /><AlertDescription>{error}</AlertDescription></Alert>}
          <AlertDialogFooter>
            <AlertDialogCancel className="aria-disabled:opacity-50" ref={cancelButton} aria-disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90 aria-disabled:opacity-50" aria-disabled={deleting} onClick={confirm}>
              {deleting ? "Deleting..." : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Thumbnail({ item }) {
  const [failed, setFailed] = useState(false);
  if (item.kind === "audio") {
    return (
      <span className="flex size-full items-center justify-center bg-audio text-audio-foreground">
        <AudioLinesIcon className="size-14" strokeWidth={1.5} aria-hidden="true" />
      </span>
    );
  }
  if (failed) {
    return (
      <span className="flex size-full flex-col items-center justify-center gap-2 bg-muted text-sm text-muted-foreground">
        <ImageOffIcon className="size-6" aria-hidden="true" />Preview unavailable
      </span>
    );
  }
  // The button around it has the file name as its name; the preview gives the alt text.
  return <img className="size-full bg-muted object-cover" src={item.url} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

function MediaCard({ item, onOpen, onDeleted }) {
  return (
    <li className="cms-media-item relative flex min-w-0 flex-col rounded-xl border bg-card transition-colors hover:border-input">
      <div className="aspect-4/3 overflow-hidden rounded-t-[7px]"><Thumbnail item={item} /></div>
      <div className="flex flex-1 items-start gap-1 border-t py-2 pr-1 pl-3 text-sm">
        <div className="min-w-0 flex-1 py-0.5">
          <h2 className="font-semibold" title={item.originalName}>
            {/* The link area covers the whole card; Delete lies above it. */}
            <button type="button" className="max-w-full rounded-sm text-left after:absolute after:inset-0" aria-haspopup="dialog" onClick={() => onOpen(item)}>
              <span className="line-clamp-2 wrap-anywhere sm:line-clamp-1">{item.originalName}</span>
            </button>
          </h2>
          <p className="truncate text-muted-foreground">{typeName(item)}, {formatSize(item.sizeBytes)}</p>
          {item.deleting && <p className="font-semibold text-destructive">Deleting this file did not finish. Delete it again.</p>}
        </div>
        <DeleteButton item={item} onDeleted={onDeleted} variant="ghost" size="icon" className="relative text-muted-foreground hover:bg-destructive/10 hover:text-destructive" title="Delete">
          <span className="visually-hidden">Delete {item.originalName}</span>
        </DeleteButton>
      </div>
    </li>
  );
}

// CMS media library (T2.13): list, search and delete, with upload (T2.26). AdminShell only renders it for Admins and
// Editors, and the API checks the role again on every request.
export default function MediaLibrary() {
  const [query, setQuery] = useState("");
  // A new object, even with the same values, loads the list again.
  const [request, setRequest] = useState({ kind: "", search: "", page: 1 });
  const [result, setResult] = useState(null);
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [toast, setToast] = useState(null);
  const [preview, setPreview] = useState({ open: false, item: null }); // the item stays while the window fades out
  const { state } = useLocation();
  const { reload: reloadMenu } = useOutletContext(); // the menu shows the number of files
  const navigate = useNavigate();
  const [uploading, setUploading] = useState(Boolean(state?.upload)); // the upload window is open; "Upload media" on the dashboard opens it
  const busy = useRef(false); // a file is on its way
  const deleted = useRef(false); // the file in the preview was just deleted
  const status = useRef(null);

  // Once is enough: a reload of the page must not open the window again.
  useEffect(() => { if (state?.upload) navigate(".", { replace: true, state: null }); }, [state, navigate]);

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
        setResult({ media, pagination, search: request.search, kind: request.kind });
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setResult(null);
        setFailed(true);
        setLoading(false);
      });
    // The tabs also work without their numbers.
    countMedia(request.search).then((next) => { if (active) setCounts(next); }, () => { if (active) setCounts(null); });
    return () => { active = false; };
  }, [request]);

  // The old list stays on screen, faded, until the new one arrives, so the page does not jump.
  function load(next, message = "") {
    setLoading(true);
    setFailed(false);
    setNotice(message);
    setRequest({ ...request, page: 1, ...next });
  }

  // The button that was pressed may disappear, so focus moves to the status line.
  function loadAndFocus(next, message) {
    load(next, message);
    status.current.focus();
  }

  function clearSearch() {
    setQuery("");
    loadAndFocus({ search: "" });
  }

  function say(text) {
    setToast({ text, key: Date.now() });
    return `${text} `;
  }

  // Newest first: the first page of all files always shows the new one.
  function uploaded(item) {
    reloadMenu();
    setUploading(false);
    setQuery("");
    load({ kind: "", search: "" }, say(`${item.originalName} uploaded.`));
  }

  function removed(item) {
    reloadMenu();
    deleted.current = preview.open;
    setPreview({ ...preview, open: false });
    loadAndFocus({ page: request.page }, say(`${item.originalName} deleted.`));
  }

  function open(item) {
    deleted.current = false;
    setPreview({ open: true, item });
  }

  const { media = [], pagination } = result ?? {};
  let summary = "Loading media...";
  if (failed) summary = "";
  else if (!loading) {
    summary = `${pagination.total} ${NOUNS[result.kind][pagination.total === 1 ? 0 : 1]}`;
    if (result.search) summary += ` matching "${result.search}"`;
    if (pagination.totalPages > 1) summary += `, page ${pagination.page} of ${pagination.totalPages}`;
  }

  return (
    <section className="cms-media cms-ui flex flex-col gap-5">
      <PageHeader
        title="Media library"
        actions={<Button onClick={() => setUploading(true)} aria-haspopup="dialog"><UploadIcon data-icon="inline-start" aria-hidden="true" />Upload</Button>}
      >
        <p role="status" className="mt-1 text-sm text-muted-foreground" tabIndex={-1} ref={status}>{notice}{summary}</p>
      </PageHeader>
      <Panel>
        <Toolbar>
          {/* What is typed in the search box counts, also when a tab is pressed before the search starts. */}
          <FilterTabs label="Type of file" tabs={TABS} counts={counts} value={request.kind} onChange={(kind) => load({ kind, search: query.trim() })} />
          <SearchField label="Search file name" value={query} onChange={setQuery} onSearch={(text) => { if (text.trim() !== request.search) load({ search: text.trim() }); }} />
        </Toolbar>
        {failed && (
          <div className="p-4">
            <Alert variant="destructive">
              <CircleAlertIcon aria-hidden="true" />
              <AlertDescription>The media library could not be loaded.</AlertDescription>
              <AlertAction><Button variant="outline" onClick={() => loadAndFocus({ page: request.page })}>Try again</Button></AlertAction>
            </Alert>
          </div>
        )}
        {!result && !failed && (
          <div className={GRID} aria-hidden="true">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((number) => <Skeleton key={number} className="aspect-6/5 rounded-xl" />)}
          </div>
        )}
        {result && !media.length && (
          <Empty className="py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon"><ImagesIcon aria-hidden="true" /></EmptyMedia>
              <EmptyTitle>{result.search ? "No matching files" : "No files"}</EmptyTitle>
              <EmptyDescription>{result.search ? "Try another file name." : `No ${result.kind ? NOUNS[result.kind][1] : "media"} ${result.kind ? "have" : "has"} been uploaded yet.`}</EmptyDescription>
            </EmptyHeader>
            {result.search && <Button variant="outline" onClick={clearSearch}>Show all files</Button>}
          </Empty>
        )}
        {media.length > 0 && (
          // role: Safari drops the list meaning of a list without bullets.
          <ul role="list" aria-busy={loading} className={`${GRID} transition-opacity duration-150 aria-busy:opacity-50`}>
            {media.map((item) => <MediaCard key={item.id} item={item} onOpen={open} onDeleted={removed} />)}
          </ul>
        )}
        {pagination && <Pager label="Media pages" pagination={pagination} onPage={(page) => loadAndFocus({ page })} />}
      </Panel>
      {preview.item && (
        <MediaPreview
          media={media}
          item={preview.item}
          open={preview.open}
          onItem={(item) => setPreview({ open: true, item })}
          onClose={() => setPreview({ ...preview, open: false })}
          finalFocus={() => (deleted.current ? status.current : true)}
        >
          <DeleteButton key={preview.item.id} item={preview.item} onDeleted={removed} variant="outline" className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive">Delete</DeleteButton>
        </MediaPreview>
      )}
      <Dialog open={uploading} onOpenChange={(next) => { if (!busy.current) setUploading(next); }}>
        <DialogContent className="gap-4 p-5 sm:max-w-lg">
          <DialogHeader><DialogTitle>Upload a file</DialogTitle></DialogHeader>
          <MediaUpload onUploaded={uploaded} onBusy={(next) => { busy.current = next; }} />
        </DialogContent>
      </Dialog>
      {toast && <Toast key={toast.key} onDone={() => setToast(null)}>{toast.text}</Toast>}
    </section>
  );
}
