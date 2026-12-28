import { useEffect, useRef } from "react";
import { ChevronLeftIcon, ChevronRightIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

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

// tabs: [value, name] pairs. counts may be missing while they load or when they could not be loaded.
export function FilterTabs({ label, tabs, counts, value, onChange }) {
  return (
    <Tabs value={value} onValueChange={onChange} className="max-w-full">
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
export function SearchField({ label, value, onChange, onSearch }) {
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  function change(event) {
    const text = event.target.value;
    onChange(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onSearch(text), 300);
  }

  function submit(event) {
    event.preventDefault();
    clearTimeout(timer.current);
    onSearch(value);
  }

  return (
    <form role="search" className="relative w-full sm:w-72" onSubmit={submit}>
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
