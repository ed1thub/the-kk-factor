import { useEffect, useRef, useState } from "react";
import { ImagesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { listMedia } from "../lib/media";
import { Cover, EmptyList, FilterTabs, LoadError, Pager, SearchField } from "./CmsPage";
import MediaUpload from "./MediaUpload";

const SOURCES = [["library", "Media library"], ["upload", "Upload"]];
const GRID = "grid grid-cols-2 gap-3 p-1 sm:grid-cols-4";

function Library({ current, onChoose }) {
  const [query, setQuery] = useState("");
  const [request, setRequest] = useState({ search: "", page: 1 }); // a new object loads the list again
  const [answer, setAnswer] = useState(null); // { request, failed } or { request, media, pagination }
  const status = useRef(null);

  useEffect(() => {
    let active = true;
    listMedia({ ...request, kind: "image" })
      .then((data) => { if (active) setAnswer({ request, ...data }); })
      .catch(() => { if (active) setAnswer({ request, failed: true }); });
    return () => { active = false; };
  }, [request]);

  // The button that was pressed may disappear, so focus moves to the status line.
  function loadAndFocus(next) {
    setRequest({ ...request, page: 1, ...next });
    status.current.focus();
  }

  const loading = answer?.request !== request;
  const failed = !loading && answer.failed;
  const { pagination } = answer ?? {};
  // A file whose deletion did not finish cannot be a cover.
  const media = answer?.media?.filter((item) => !item.deleting);

  let summary = "";
  if (loading) summary = "Loading pictures...";
  else if (!failed) {
    summary = `${pagination.total} ${pagination.total === 1 ? "picture" : "pictures"}`;
    if (request.search) summary += ` matching "${request.search}"`;
    if (pagination.totalPages > 1) summary += `, page ${pagination.page} of ${pagination.totalPages}`;
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SearchField label="Search file name" value={query} onChange={setQuery} onSearch={(text) => { if (text.trim() !== request.search) setRequest({ search: text.trim(), page: 1 }); }} />
        <p role="status" className="text-muted-foreground" tabIndex={-1} ref={status}>{summary}</p>
      </div>
      {/* One height, so the window does not jump between pages. */}
      <div className="-mx-1 h-[min(50dvh,27rem)] overflow-y-auto">
        {failed && <LoadError onRetry={() => loadAndFocus({ page: request.page })}>The pictures could not be loaded.</LoadError>}
        {!media && !failed && <div className={GRID} aria-hidden="true">{[1, 2, 3, 4, 5, 6, 7, 8].map((number) => <Skeleton key={number} className="aspect-4/3 rounded-xl" />)}</div>}
        {media?.length === 0 && (
          <EmptyList icon={ImagesIcon} title={request.search ? "No matching pictures" : "No pictures"} text={request.search ? "Try another file name." : "Upload the first picture in the other tab."}>
            {request.search && <Button variant="outline" onClick={() => { setQuery(""); loadAndFocus({ search: "" }); }}>Show all pictures</Button>}
          </EmptyList>
        )}
        {media?.length > 0 && (
          <ul role="list" aria-busy={loading} className={`${GRID} transition-opacity duration-150 aria-busy:opacity-50`}>
            {media.map((item) => (
              <li key={item.id} className="min-w-0">
                <button type="button" className="group w-full rounded-xl text-left" aria-pressed={item.id === current} onClick={() => onChoose(item)}>
                  <Cover url={item.url} className="aspect-4/3 h-auto w-full rounded-xl ring-ring group-hover:ring-2 group-aria-pressed:ring-3" />
                  <span className="mt-1 block truncate px-0.5" title={item.originalName}>{item.originalName}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {pagination?.totalPages > 1 && <div className="-mx-5 -mb-5"><Pager label="Picture pages" pagination={pagination} onPage={(page) => loadAndFocus({ page })} /></div>}
    </>
  );
}

// Window to choose the cover of an article from the media library, or to upload a new one (T3.29).
// Render it outside the article form: a submit inside a window still reaches the React parent.
export default function CoverPicker({ open, onOpenChange, current, onChoose }) {
  const [source, setSource] = useState("library");
  const busy = useRef(false); // a file is on its way

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy.current) onOpenChange(next); }} onOpenChangeComplete={(next) => { if (!next) setSource("library"); }}>
      {/* Fixed at the top, so the tabs stay in place when the height changes. */}
      <DialogContent className="cms-ui top-4 flex max-h-[calc(100dvh-2rem)] translate-y-0 flex-col gap-4 overflow-y-auto p-5 sm:top-[6dvh] sm:max-h-[88dvh] sm:max-w-3xl">
        <DialogHeader><DialogTitle>Choose a cover picture</DialogTitle></DialogHeader>
        <FilterTabs label="Source of the picture" tabs={SOURCES} value={source} onChange={(next) => { if (!busy.current) setSource(next); }} />
        {source === "library"
          ? <Library current={current} onChoose={onChoose} />
          : <MediaUpload imagesOnly onUploaded={onChoose} onBusy={(next) => { busy.current = next; }} />}
      </DialogContent>
    </Dialog>
  );
}
