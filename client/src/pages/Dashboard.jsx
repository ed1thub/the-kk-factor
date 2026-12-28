import { useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { ChevronRightIcon, CircleAlertIcon, CircleCheckIcon, ClockIcon, FilePenLineIcon, ImageIcon, ImagesIcon, NewspaperIcon, RadioTowerIcon, UploadIcon } from "lucide-react";
import { Alert, AlertAction, AlertDescription } from "@/components/reui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FilterTabs, PageHeader, Panel } from "../components/CmsPage";
import { cn } from "cn";
import { useAuth } from "../context/AuthContext";
import { timeAgo } from "../lib/dates";
import { initials } from "../lib/initials";
import { axisTicks, weekFigures } from "../lib/summary";

const DRAFTS = "/admin/articles?status=draft";
const PERIODS = [["7", "7 days"], ["30", "30 days"]];

// Merged by cn, because the plain list has two border colours.
const OUTLINE = cn(buttonVariants({ variant: "outline" }));

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const day = (date, options) => new Date(`${date}T00:00`).toLocaleDateString("en-AU", options);
const shortDay = (date) => day(date, { day: "numeric", month: "short" });

function greeting(hour) {
  if (hour < 12) return "Good morning";
  return hour < 18 ? "Good afternoon" : "Good evening";
}

function Figure({ to, icon: Icon, label, value, children }) {
  return (
    <li>
      <Link to={to} className="block h-full rounded-xl border bg-card p-3 transition-colors sm:p-4 hover:border-input">
        <span className="flex items-center justify-between gap-2 text-sm text-muted-foreground">{label}<Icon className="size-4 shrink-0" aria-hidden="true" /></span>
        <strong className="mt-1 block text-3xl leading-tight font-semibold tabular-nums">{value}</strong>
        <span className="mt-1 block text-sm text-muted-foreground">{children}</span>
      </Link>
    </li>
  );
}

function PublishedChart({ days }) {
  const [period, setPeriod] = useState("30");
  const [active, setActive] = useState(null); // the day whose number is shown
  const shown = days.slice(-Number(period));
  const ticks = axisTicks(Math.max(...shown.map(({ count }) => count)));
  const top = ticks.at(-1);
  // All seven days have a name; of thirty, the first and every tenth up to today.
  const label = ({ date }, index) => (period === "7" ? day(date, { weekday: "short" }) : (index === 0 || index % 10 === 9) && shortDay(date));

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-0">
        <h2 className="font-semibold">Articles published</h2>
        <FilterTabs label="Period" tabs={PERIODS} value={period} onChange={setPeriod} />
      </div>
      <div className="flex gap-2 p-4 text-xs text-muted-foreground tabular-nums" aria-hidden="true">
        <div className="relative mb-6 h-52 lg:h-60 w-6 shrink-0">
          {ticks.map((tick) => <span key={tick} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(tick / top) * 100}%` }}>{tick}</span>)}
        </div>
        <div className="relative h-52 lg:h-60 min-w-0 flex-1">
          {ticks.map((tick) => <span key={tick} className="absolute inset-x-0 border-t" style={{ bottom: `${(tick / top) * 100}%` }} />)}
          <div className="cms-chart absolute inset-0 flex" onPointerLeave={(event) => { if (event.pointerType === "mouse") setActive(null); }}>
            {shown.map((entry, index) => (
              // Pointer events and not CSS hover, so a tap on a phone shows the number too.
              <div key={entry.date} className="relative flex h-full flex-1 items-end justify-center px-px" onPointerEnter={() => setActive(entry.date)}>
                <span className={`w-full max-w-6 rounded-t-md ${active === entry.date ? "bg-chart-strong" : "bg-chart"}`} style={{ height: `${(entry.count / top) * 100}%` }} />
                {active === entry.date && <span className={`pointer-events-none absolute top-0 z-10 rounded-lg bg-primary px-2.5 py-1.5 whitespace-nowrap text-primary-foreground ${index < shown.length / 2 ? "left-0" : "right-0"}`}>
                  {shortDay(entry.date)}<strong className="block text-sm">{entry.count} published</strong>
                </span>}
                <span className={`absolute -bottom-6 whitespace-nowrap ${period === "30" && index === 0 ? "left-0" : ""} ${period === "30" && index === shown.length - 1 ? "right-0" : ""}`}>{label(entry, index)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <table className="visually-hidden">
        <caption>Articles published per day, last {period} days</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">Articles</th></tr></thead>
        <tbody>{shown.map(({ date, count }) => <tr key={date}><th scope="row">{shortDay(date)}</th><td>{count}</td></tr>)}</tbody>
      </table>
    </Panel>
  );
}

function Categories({ categories }) {
  const highest = Math.max(1, ...categories.map(({ count }) => count));
  return (
    <Panel>
      <h2 className="p-4 pb-0 font-semibold">Published by category</h2>
      <ul className="flex flex-col gap-3.5 p-4 text-sm">
        {categories.map(({ id, name, count }) => (
          <li key={id}>
            <span className="flex justify-between gap-2">{name}<strong className="font-semibold tabular-nums">{count}</strong></span>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
              <span className="block h-full rounded-full bg-chart" style={{ width: `${(count / highest) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ListPanel({ title, link, empty, children }) {
  return (
    <Panel>
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 className="font-semibold">{title}</h2>
        {link}
      </div>
      {children.length ? <ul className="divide-y">{children}</ul> : <div className="p-4 text-sm text-muted-foreground">{empty}</div>}
    </Panel>
  );
}

const ROW = "flex items-center gap-3 px-4 py-3";
const ROW_LINK = `${ROW} transition-colors hover:bg-secondary/50`;

function RowText({ title, children }) {
  return (
    <span className="min-w-0 flex-1 text-sm">
      <span className="block truncate font-semibold">{title}</span>
      <span className="block truncate text-muted-foreground">{children}</span>
    </span>
  );
}

function Task({ to, icon: Icon, tone, title, children }) {
  return (
    <li>
      <Link to={to} className={ROW_LINK}>
        <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="size-4" aria-hidden="true" /></span>
        <RowText title={title}>{children}</RowText>
        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}

function Cover({ url }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary text-muted-foreground">
      {url && !failed
        ? <img className="size-full object-cover" src={url} alt="" onError={() => setFailed(true)} />
        : <ImageIcon className="size-4" aria-hidden="true" />}
    </span>
  );
}

const ACTIONS = {
  "article-created": "started an article",
  "article-edited": "edited an article",
  "article-published": "published an article",
  "article-scheduled": "scheduled an article",
  "article-unpublished": "unpublished an article",
  "media-uploaded": "uploaded a file",
  "story-opened": "opened a live story",
  "update-posted": "posted a live update",
  "user-role": "changed a role",
  "user-suspend": "suspended an account",
  "user-unsuspend": "ended a suspension",
  "user-delete": "deleted an account",
};

function Summary({ summary }) {
  const { articles, liveStories, media, recentDrafts, activity } = summary;
  const { week, change } = weekFigures(summary.publishedPerDay);
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Figure to="/admin/articles?status=published" icon={NewspaperIcon} label="Published in 7 days" value={week}>
          {change ? `${Math.abs(change)} ${change > 0 ? "more" : "fewer"} than the 7 days before` : "Same as the 7 days before"}
        </Figure>
        <Figure to={DRAFTS} icon={FilePenLineIcon} label="Drafts" value={articles.draft}>{articles.draft ? `${articles.oldDrafts} not changed for a week` : "Nothing in progress"}</Figure>
        <Figure to="/admin/live" icon={RadioTowerIcon} label="Live stories" value={liveStories.active}>
          {liveStories.lastUpdateAt ? `Last update ${timeAgo(liveStories.lastUpdateAt)}` : "No story is live"}
        </Figure>
        <Figure to="/admin/media" icon={ImagesIcon} label="Media files" value={media.image + media.audio}>{plural(media.image, "picture", "pictures")}, {media.audio} audio</Figure>
      </ul>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr] *:min-w-0">
        <PublishedChart days={summary.publishedPerDay} />
        <Categories categories={summary.publishedByCategory} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3 *:min-w-0">
        <ListPanel title="Needs attention" empty={<span className="flex items-center gap-2"><CircleCheckIcon className="size-4" aria-hidden="true" />Nothing is waiting.</span>}>
          {[
            articles.oldDrafts > 0 && (
              <Task key="drafts" to={DRAFTS} icon={ClockIcon} tone="bg-warning text-warning-foreground" title={`${plural(articles.oldDrafts, "draft", "drafts")} not changed for a week`}>Open drafts</Task>
            ),
            ...liveStories.quiet.map((story) => (
              <Task key={story.id} to={`/admin/live/${story.id}`} icon={RadioTowerIcon} tone="bg-live text-live-foreground" title={story.title}>Live, last update {timeAgo(story.since)}</Task>
            )),
          ].filter(Boolean)}
        </ListPanel>
        <ListPanel
          title="Continue writing"
          link={recentDrafts.length > 0 && <Link to={DRAFTS} className="text-sm text-ring underline-offset-4 hover:underline">All drafts</Link>}
          empty={articles.total ? "No drafts." : <><p>No articles yet.</p><Link to="/admin/edit" className={cn(OUTLINE, "mt-3")} data-slot="button">Write the first article</Link></>}
        >
          {recentDrafts.map((draft) => (
            <li key={draft.id}>
              <Link to={`/admin/edit/${draft.id}`} className={ROW_LINK}>
                <Cover url={draft.imageUrl} />
                <RowText title={draft.title}>{[timeAgo(draft.updatedAt), draft.category].filter(Boolean).join(", ")}</RowText>
              </Link>
            </li>
          ))}
        </ListPanel>
        <ListPanel title="Recent activity" empty="Nothing has happened yet.">
          {activity.map((entry, index) => {
            const name = entry.by ?? "Deleted account";
            return (
              <li key={index} className={ROW}>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-person text-xs font-semibold text-person-foreground" aria-hidden="true">{initials(name)}</span>
                <RowText title={`${name} ${ACTIONS[entry.action] ?? "made a change"}`}>{[timeAgo(entry.at), entry.target?.name].filter(Boolean).join(", ")}</RowText>
              </li>
            );
          })}
        </ListPanel>
      </div>
    </>
  );
}

// First screen of the CMS (T3.29). AdminShell loads the figures, because the menu shows some of them too.
export default function Dashboard() {
  const { user } = useAuth();
  const { summary, failed, reload } = useOutletContext();
  const [now] = useState(() => new Date());

  return (
    <section className="cms-ui flex flex-col gap-4">
      <PageHeader
        title={`${greeting(now.getHours())}, ${user.name.split(" ")[0]}`}
        actions={(
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/media" state={{ upload: true }} data-slot="button" className={OUTLINE}><UploadIcon data-icon="inline-start" aria-hidden="true" />Upload media</Link>
            <Link to="/admin/live" data-slot="button" className={OUTLINE}><RadioTowerIcon data-icon="inline-start" aria-hidden="true" />Post live update</Link>
          </div>
        )}
      >
        <p className="mt-1 text-sm text-muted-foreground">{now.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}</p>
      </PageHeader>
      {failed && (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden="true" />
          <AlertDescription>{summary ? "The figures could not be updated." : "The figures could not be loaded."}</AlertDescription>
          <AlertAction><Button variant="outline" onClick={reload}>Try again</Button></AlertAction>
        </Alert>
      )}
      {summary && <Summary summary={summary} />}
      {!summary && !failed && (
        <div role="status" className="grid gap-4 xl:grid-cols-4">
          <span className="visually-hidden">Loading figures...</span>
          {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-30 rounded-xl" />)}
          <Skeleton className="h-76 rounded-xl xl:col-span-3" />
          <Skeleton className="h-76 rounded-xl" />
        </div>
      )}
    </section>
  );
}
