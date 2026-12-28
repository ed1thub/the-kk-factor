import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ExternalLinkIcon, NewspaperIcon, PlusIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "cn";
import {
  Badge, Cell, Cover, DataTable, EmptyList, FilterTabs, LoadError, LoadingRows, PageHeader, Pager, Panel, Row, SearchField, Toolbar,
} from "../components/CmsPage";
import { STATUSES, listArticles, readFilters } from "../lib/articles";
import { formatDateTime, timeAgo } from "../lib/dates";
import { getCategories } from "../lib/news";

const TABS = [["", "All"], ["draft", "Drafts"], ["scheduled", "Scheduled"], ["published", "Published"], ["unpublished", "Unpublished"]];
const COLUMNS = [["Article"], ["Category", true], ["Status", true], ["Author", true], ["Updated", true], ["Actions"]];

// Straight from the address bar: a filter chosen just before may not be on the screen yet.
const addressFilters = () => readFilters(new URLSearchParams(window.location.search));

const Status = ({ status }) => <Badge tone={STATUSES[status].tone}>{STATUSES[status].name}</Badge>;

function ArticleRow({ article }) {
  const updated = <time dateTime={article.updatedAt} title={formatDateTime(article.updatedAt)}>{timeAgo(article.updatedAt)}</time>;
  return (
    <Row>
      <Cell className="w-full lg:w-auto">
        <div className="flex items-start gap-3 lg:items-center">
          <Cover url={article.imageUrl} />
          <div className="min-w-0">
            <Link to={`/admin/edit/${article.id}`} className="block font-semibold wrap-anywhere hover:underline hover:underline-offset-4">{article.title}</Link>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground lg:hidden"><Status status={article.status} /><span>{article.category && `${article.category.name}, `}{updated}</span></p>
          </div>
        </div>
      </Cell>
      <Cell wide>{article.category?.name}</Cell>
      <Cell wide><Status status={article.status} /></Cell>
      <Cell wide>{article.author?.name}</Cell>
      <Cell wide className="whitespace-nowrap text-muted-foreground">{updated}</Cell>
      <Cell className="w-px">
        {article.status === "published" && (
          <Link to={`/article/${article.id}`} data-slot="button" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "text-muted-foreground")} title="View on the website">
            <ExternalLinkIcon aria-hidden="true" /><span className="visually-hidden">View {article.title} on the website</span>
          </Link>
        )}
      </Cell>
    </Row>
  );
}

// CMS articles in every status, last changed first (T2.11, T3.29). The filters live in the page address, so
// Back, a reload and a copied link all show the same list.
export default function ArticleList() {
  const [params, setParams] = useSearchParams();
  const { status, category, search, page } = readFilters(params);
  const [attempt, setAttempt] = useState(0);
  const request = JSON.stringify([status, category, search, page, attempt]);
  const [answer, setAnswer] = useState(null); // { request, failed } or { request, articles, counts, pagination }
  const [categories, setCategories] = useState([]);
  const [query, setQuery] = useState(search);
  const [searched, setSearched] = useState(search);
  const [sent, setSent] = useState(search); // the last search that came from the field
  const heading = useRef(null);

  // Back or a link changed the search in the address, so the field follows. A search from the field itself does
  // not touch the field: more letters may have been typed since.
  if (searched !== search) {
    setSearched(search);
    if (sent !== search) {
      setSent(search);
      setQuery(search);
    }
  }

  useEffect(() => {
    let active = true;
    listArticles({ status, category, search, page })
      .then((data) => {
        if (!active) return;
        const { totalPages } = data.pagination;
        // The last article of the last page left this list: show the page before it.
        if (totalPages && page > totalPages) setParams((now) => { now.set("page", totalPages); return now; }, { replace: true });
        else setAnswer({ request, ...data });
      })
      .catch(() => { if (active) setAnswer({ request, failed: true }); });
    return () => { active = false; };
  }, [request, status, category, search, page, setParams]);

  // Without the categories only the filter is missing.
  useEffect(() => { getCategories().then(setCategories, () => {}); }, []);

  // What is typed in the search box counts, also when a tab is pressed before the search starts.
  function show(next, options) {
    const filters = { ...addressFilters(), search: query.trim(), page: 1, ...next };
    setSent(filters.search);
    if (filters.page === 1) delete filters.page;
    const wanted = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
    // A click on a tab reports twice, on focus and on click. One step back must be enough.
    if (wanted.toString() !== new URLSearchParams(window.location.search).toString()) setParams(wanted, options);
  }

  function searchFor(text) {
    const now = addressFilters().search;
    // One step back for the whole search, not one for each pause while typing.
    if (text.trim() !== now) show({ search: text.trim() }, { replace: Boolean(now) });
  }

  // The button that was pressed may disappear, so focus moves to the status line.
  function showAndFocus(next) {
    show(next);
    heading.current.focus();
  }

  const loading = answer?.request !== request;
  const failed = !loading && answer.failed;
  const { articles, counts, pagination } = answer ?? {};
  const chosen = categories.find(({ id }) => id === category);

  let summary = "";
  if (loading) summary = "Loading articles...";
  else if (!failed) {
    summary = `${pagination.total} ${(STATUSES[status]?.nouns ?? ["article", "articles"])[pagination.total === 1 ? 0 : 1]}`;
    if (chosen) summary += ` in ${chosen.name}`;
    if (search) summary += ` matching "${search}"`;
    if (pagination.totalPages > 1) summary += `, page ${page} of ${pagination.totalPages}`;
  }

  return (
    <section className="cms-ui flex flex-col gap-5">
      <PageHeader title="Articles">
        <p role="status" className="mt-1 text-sm text-muted-foreground" tabIndex={-1} ref={heading}>{summary}</p>
      </PageHeader>
      <Panel>
        <Toolbar>
          <FilterTabs
            label="Status"
            tabs={TABS}
            counts={counts && { ...counts, "": Object.values(counts).reduce((sum, count) => sum + count, 0) }}
            value={status}
            onChange={(next) => show({ status: next })}
          />
          <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-1 sm:basis-80 sm:flex-nowrap lg:justify-end">
            <SearchField className="sm:w-auto sm:max-w-72 sm:flex-1" label="Search by title or summary" value={query} onChange={setQuery} onSearch={searchFor} />
            {categories.length > 0 && (
              <NativeSelect className="w-full sm:w-40" aria-label="Category" value={category} onChange={(event) => show({ category: event.target.value })}>
                <option value="">All categories</option>
                {category && !chosen && <option value={category}>Unknown category</option>}
                {categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </NativeSelect>
            )}
          </div>
        </Toolbar>
        {failed && <LoadError onRetry={() => { setAttempt(attempt + 1); heading.current.focus(); }}>The articles could not be loaded.</LoadError>}
        {!articles && loading && <LoadingRows />}
        {articles?.length === 0 && !loading && (status || category || search ? (
          <EmptyList icon={NewspaperIcon} title="No matching articles" text="Try another word, status or category.">
            <Button variant="outline" onClick={() => { setQuery(""); showAndFocus({ status: "", category: "", search: "" }); }}>Show all articles</Button>
          </EmptyList>
        ) : (
          <EmptyList icon={NewspaperIcon} title="No articles yet" text="Drafts and published articles appear here.">
            <Link to="/admin/edit" data-slot="button" className={cn(buttonVariants({ variant: "outline" }))}><PlusIcon data-icon="inline-start" aria-hidden="true" />Write the first one</Link>
          </EmptyList>
        ))}
        {articles?.length > 0 && (
          <DataTable label="Articles" columns={COLUMNS} loading={loading}>
            {articles.map((article) => <ArticleRow key={article.id} article={article} />)}
          </DataTable>
        )}
        {pagination && <Pager label="Article pages" pagination={pagination} onPage={(next) => showAndFocus({ page: next })} />}
      </Panel>
    </section>
  );
}
