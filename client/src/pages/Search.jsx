import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { categories } from "../data/categories";
import { loadFeed } from "../lib/feed";
import ArticleCard from "../components/ArticleCard";

const LIMIT = 50;
const PERIODS = [
  ["1", "Last 24 hours"],
  ["7", "Last 7 days"],
  ["30", "Last 30 days"],
];

// Keyword search with filters (T2.14, US-09). The address holds the whole search, so it can be
// shared, reloaded and reached again with the Back button.
export default function Search() {
  const [params] = useSearchParams();
  // A new key starts again with a loading message and the form filled from the address.
  return <SearchContent key={params.toString()} params={params} />;
}

function SearchContent({ params }) {
  const [, setParams] = useSearchParams();
  const q = (params.get("q") ?? "").trim();
  const category = params.get("category") ?? "";
  const days = params.get("days") ?? "";
  const searchable = /[\p{L}\p{N}]/u.test(q);

  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!searchable) return undefined;
    let active = true;
    loadFeed({ q, category, days, limit: LIMIT })
      .then((data) => { if (active) setResult(data); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [q, category, days, searchable]);

  function submit(event) {
    event.preventDefault();
    const entries = [...new FormData(event.currentTarget)].map(([name, value]) => [name, value.trim()]);
    setParams(entries.filter(([, value]) => value));
  }

  let summary = "Searching...";
  if (!q) summary = "Type a word to search the news.";
  else if (!searchable) summary = "Type at least one letter or number.";
  else if (failed) summary = "";
  else if (result) {
    const count = result.items.length;
    if (count === LIMIT) summary = `Newest ${LIMIT} stories for "${q}". Add a word or a filter to see fewer.`;
    else if (count) summary = `${count} ${count === 1 ? "story" : "stories"} for "${q}"`;
    else summary = `No stories found for "${q}". Try fewer or different words.`;
    if (result.partial) summary += " Some stories could not be searched. Try again soon.";
  }

  return (
    <section className="search-page">
      <div className="page-heading">
        <h1>Search</h1>
        <form className="search-form" role="search" aria-label="News" onSubmit={submit}>
          <label>
            Keywords
            <input type="search" name="q" maxLength={100} defaultValue={q} />
          </label>
          <label>
            Category
            <select name="category" defaultValue={category}>
              <option value="">All categories</option>
              {categories.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
            </select>
          </label>
          <label>
            Published
            <select name="days" defaultValue={days}>
              <option value="">Any time</option>
              {PERIODS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
          <button type="submit">Search</button>
        </form>
      </div>

      <p role="status">{summary}</p>
      {failed && <p role="alert">Search is not available right now. Please try again soon.</p>}

      {result?.items.length > 0 && (
        <section aria-labelledby="search-results-heading">
          <h2 id="search-results-heading" className="visually-hidden">Results</h2>
          <div className="article-grid">
            {result.items.map((item) => <ArticleCard key={item.key} item={item} />)}
          </div>
        </section>
      )}
    </section>
  );
}
