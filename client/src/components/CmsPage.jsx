import { useEffect, useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, CircleAlertIcon, ImageIcon, SearchIcon } from "lucide-react";
import { Alert, AlertAction, AlertDescription } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "cn";
import { initials } from "../lib/initials";

// The parts every CMS list screen shares (T3.29): title with actions, one white panel, one toolbar, page buttons.

export function PageHeader({ title, children, actions }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="font-display text-[2rem] leading-tight font-normal">{title}</h1>
        {children}
      </div>
      {actions}
    </header>
  );
}

export const Panel = ({ children }) => <div className="overflow-hidden rounded-xl border bg-card">{children}</div>;

export const Toolbar = ({ children }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">{children}</div>
);

// On a phone the tabs scroll sideways inside their bar; the extra space keeps the focus ring visible.
// tabs: [value, name] pairs. counts may be missing while they load or when they could not be loaded.
export function FilterTabs({ label, tabs, counts, value, onChange }) {
  return (
    <Tabs value={value} onValueChange={onChange} className="no-scrollbar -m-1 max-w-[calc(100%+8px)] overflow-x-auto p-1">
      <TabsList aria-label={label} activateOnFocus>
        {tabs.map(([tab, name]) => (
          <TabsTrigger key={tab} value={tab}>
            {name}
            {counts && <span className="text-xs font-normal text-muted-foreground tabular-nums">{counts[tab]}</span>}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

// Searches 300 ms after the last key, or at once with Enter.
export function SearchField({ label, value, onChange, onSearch, className }) {
  const timer = useRef(null);
  // The search starts later, so it needs the filters of that moment: a tab may have been chosen since.
  const latest = useRef(onSearch);
  useEffect(() => { latest.current = onSearch; });
  useEffect(() => () => clearTimeout(timer.current), []);

  function change(event) {
    const text = event.target.value;
    onChange(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => latest.current(text), 300);
  }

  function submit(event) {
    event.preventDefault();
    clearTimeout(timer.current);
    onSearch(value);
  }

  return (
    <form role="search" className={cn("relative w-full sm:w-72", className)} onSubmit={submit}>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input type="search" className="pl-9" aria-label={label} placeholder={label} maxLength={100} value={value} onChange={change} />
    </form>
  );
}

export function Pager({ label, pagination, onPage }) {
  const { page, limit, total, totalPages } = pagination;
  if (totalPages < 2) return null;
  return (
    <nav className="flex items-center gap-2 border-t p-3" aria-label={label}>
      <p className="mr-auto pl-1 text-sm text-muted-foreground tabular-nums">{(page - 1) * limit + 1} to {Math.min(page * limit, total)} of {total}</p>
      <Button variant="outline" disabled={page === 1} onClick={() => onPage(page - 1)}><ChevronLeftIcon data-icon="inline-start" aria-hidden="true" />Previous</Button>
      <Button variant="outline" disabled={page === totalPages} onClick={() => onPage(page + 1)}>Next<ChevronRightIcon data-icon="inline-end" aria-hidden="true" /></Button>
    </nav>
  );
}

export function LoadError({ children, onRetry }) {
  return (
    <div className="p-4">
      <Alert variant="destructive">
        <CircleAlertIcon aria-hidden="true" />
        <AlertDescription>{children}</AlertDescription>
        <AlertAction><Button variant="outline" onClick={onRetry}>Try again</Button></AlertAction>
      </Alert>
    </div>
  );
}

// children: a button or link that leads on.
export function EmptyList({ icon: Icon, title, text, children }) {
  return (
    <Empty className="py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Icon aria-hidden="true" /></EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
      {children}
    </Empty>
  );
}

// Lines in the place of a table that is still loading.
export const LoadingRows = () => (
  <div className="flex flex-col gap-3 p-4" aria-hidden="true">
    {[1, 2, 3, 4, 5, 6].map((number) => <Skeleton key={number} className="h-10 rounded-lg" />)}
  </div>
);

// Columns that a phone or tablet has no room for; the first cell repeats what matters.
const WIDE = "hidden lg:table-cell";

// columns: [name, wide only] pairs. The last column can hold buttons; its name is only read out.
export function DataTable({ label, columns, loading, children }) {
  return (
    <table aria-label={label} aria-busy={loading} className="w-full border-collapse text-left text-sm transition-opacity duration-150 aria-busy:opacity-50">
      <thead className="bg-background/50 text-muted-foreground">
        <tr className="border-b">
          {columns.map(([name, wide]) => (
            <th key={name} scope="col" className={`h-9 px-2 font-medium first:pl-4 last:pr-4 ${wide ? WIDE : ""}`}>
              {name === "Actions" ? <span className="visually-hidden">{name}</span> : name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

export const Row = ({ children }) => <tr className="border-b transition-colors last:border-b-0 hover:bg-background/60">{children}</tr>;

export const Cell = ({ wide, className, children }) => (
  <td className={cn("px-2 py-2.5 first:pl-4 last:pr-4", wide && WIDE, className)}>{children}</td>
);

const TONES = {
  green: "bg-success text-success-foreground",
  blue: "bg-person text-person-foreground",
  grey: "bg-secondary text-muted-foreground",
  amber: "bg-warning text-warning-foreground",
  red: "bg-live text-live-foreground",
};

export const Badge = ({ tone, children }) => (
  <span className={`inline-flex items-center gap-1.5 rounded-[10px] px-2 py-0.5 text-xs font-semibold ${TONES[tone]}`}>
    <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />{children}
  </span>
);

export const Avatar = ({ name }) => (
  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-person text-xs font-semibold text-person-foreground" aria-hidden="true">{initials(name)}</span>
);

// Small cover picture beside a title, so it needs no text of its own.
export function Cover({ url, className }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={cn("flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary text-muted-foreground", className)}>
      {url && !failed
        ? <img className="size-full object-cover" src={url} alt="" loading="lazy" onError={() => setFailed(true)} />
        : <ImageIcon className="size-4" aria-hidden="true" />}
    </span>
  );
}
