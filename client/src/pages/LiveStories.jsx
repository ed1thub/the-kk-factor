import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PlusIcon, RadioTowerIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Badge, Cell, DataTable, EmptyList, FilterTabs, LoadError, LoadingRows, PageHeader, Pager, Panel, Row, Toolbar,
} from "../components/CmsPage";
import LiveStoryForm from "../components/LiveStoryForm";
import { formatDateTime, timeAgo } from "../lib/dates";
import { createStory, listStories } from "../lib/live";

const TABS = [["active", "Active"], ["closed", "Closed"], ["", "All"]];
const COLUMNS = [["Story"], ["Status", true], ["Last update", true], ["Opened", true]];

function StoryRow({ story }) {
  const badge = story.status === "active" ? <Badge tone="red">Live</Badge> : <Badge tone="grey">Closed</Badge>;
  const last = story.lastUpdateAt
    ? <time dateTime={story.lastUpdateAt} title={formatDateTime(story.lastUpdateAt)}>{timeAgo(story.lastUpdateAt)}</time>
    : "No updates yet";
  return (
    <Row>
      <Cell className="w-full lg:w-auto">
        <Link to={`/admin/live/${story.id}`} className="block py-1 font-semibold wrap-anywhere hover:underline hover:underline-offset-4">{story.title}</Link>
        <p className="flex flex-wrap items-center gap-2 text-muted-foreground lg:hidden">{badge}<span>{last}</span></p>
      </Cell>
      <Cell wide>{badge}</Cell>
      <Cell wide className="whitespace-nowrap text-muted-foreground">{last}</Cell>
      <Cell wide className="whitespace-nowrap text-muted-foreground">{formatDateTime(story.createdAt)}</Cell>
    </Row>
  );
}

// Live stories in the CMS, newest first (T3.28, US-11).
export default function LiveStories() {
  const navigate = useNavigate();
  // A new object, even with the same values, loads the list again.
  const [request, setRequest] = useState({ status: "active", page: 1 });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false); // the window for a new story
  const heading = useRef(null);

  useEffect(() => {
    let active = true;
    listStories(request)
      .then((data) => {
        if (!active) return;
        setResult({ ...data, status: request.status });
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setResult(null);
        setFailed(true);
        setLoading(false);
      });
    return () => { active = false; };
  }, [request]);

  // The old list stays on screen, faded, until the new one arrives, so the page does not jump.
  function load(next) {
    setLoading(true);
    setFailed(false);
    setRequest(next);
  }

  // The button that was pressed may disappear, so focus moves to the status line.
  function loadAndFocus(next) {
    load(next);
    heading.current.focus();
  }

  const open = async (fields) => navigate(`/admin/live/${(await createStory(fields)).id}`);

  const { stories = [], pagination } = result ?? {};
  let summary = "Loading live stories...";
  if (failed) summary = "";
  else if (!loading) {
    const { total, totalPages } = pagination;
    summary = `${total} ${result.status && `${result.status} `}${total === 1 ? "story" : "stories"}`;
    if (totalPages > 1) summary += `, page ${request.page} of ${totalPages}`;
  }

  return (
    <section className="cms-ui flex flex-col gap-5">
      <PageHeader
        title="Live updates"
        actions={<Button onClick={() => setOpening(true)} aria-haspopup="dialog"><PlusIcon data-icon="inline-start" aria-hidden="true" />New live story</Button>}
      >
        <p role="status" className="mt-1 text-sm text-muted-foreground" tabIndex={-1} ref={heading}>{summary}</p>
      </PageHeader>
      <Panel>
        <Toolbar>
          <FilterTabs label="Status" tabs={TABS} value={request.status} onChange={(status) => load({ status, page: 1 })} />
        </Toolbar>
        {failed && <LoadError onRetry={() => loadAndFocus({ ...request })}>The live stories could not be loaded.</LoadError>}
        {!result && loading && <LoadingRows />}
        {result && !stories.length && (
          <EmptyList icon={RadioTowerIcon} title="No stories" text={result.status === "active" ? "No story is live now." : "Stories appear here once they are opened."} />
        )}
        {stories.length > 0 && (
          <DataTable label="Live stories" columns={COLUMNS} loading={loading}>
            {stories.map((story) => <StoryRow key={story.id} story={story} />)}
          </DataTable>
        )}
        {pagination && <Pager label="Live story pages" pagination={pagination} onPage={(page) => loadAndFocus({ ...request, page })} />}
      </Panel>
      {/* A click beside the window does not close it, so a typed title is not lost by accident. */}
      <Dialog open={opening} onOpenChange={setOpening} disablePointerDismissal>
        <DialogContent className="p-5 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New live story</DialogTitle>
            <DialogDescription>Readers can see the story as soon as it is open.</DialogDescription>
          </DialogHeader>
          <LiveStoryForm label="Open story" onSave={open} />
        </DialogContent>
      </Dialog>
    </section>
  );
}
