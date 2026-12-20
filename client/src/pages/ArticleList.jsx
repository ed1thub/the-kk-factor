import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { listArticles } from "../lib/articles";

const formatDate = (value) => new Date(value).toLocaleDateString("en-AU", { dateStyle: "medium" });

// CMS articles in every status, last changed first, so a saved draft can be opened again (T2.11).
export default function ArticleList() {
  const [query, setQuery] = useState("");
  // A new object, even with the same values, loads the list again.
  const [request, setRequest] = useState({ search: "", page: 1 });
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const status = useRef(null);

  useEffect(() => {
    let active = true;
    listArticles(request)
      .then(({ articles, pagination }) => {
        if (active) setResult({ articles, total: pagination.total, totalPages: pagination.totalPages });
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [request]);

  function load(next) {
    setResult(null);
    setFailed(false);
    setRequest(next);
  }

  // The button that was pressed disappears, so focus moves to the status line.
  function loadAndFocus(next) {
    load(next);
    status.current.focus();
  }

  function search(event) {
    event.preventDefault();
    load({ search: query.trim(), page: 1 });
  }

  function clearSearch() {
    setQuery("");
    loadAndFocus({ search: "", page: 1 });
  }

  let summary = "Loading articles...";
  if (failed) summary = "";
  else if (result) {
    summary = `${result.total} ${result.total === 1 ? "article" : "articles"}`;
    if (request.search) summary += ` matching "${request.search}"`;
    if (result.totalPages > 1) summary += `, page ${request.page} of ${result.totalPages}`;
  }

  return (
    <section>
      <h1>Articles</h1>
      <form role="search" className="cms-search" onSubmit={search}>
        <label htmlFor="article-search">Search by title or summary</label>
        <input id="article-search" type="search" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} />
        <button type="submit">Search</button>
      </form>
      <p role="status" tabIndex={-1} ref={status}>{summary}</p>
      {failed && (
        <>
          <p role="alert">The articles could not be loaded.</p>
          <div className="cms-actions"><button type="button" onClick={() => loadAndFocus({ ...request })}>Try again</button></div>
        </>
      )}
      {result && request.search && <div className="cms-actions"><button type="button" onClick={clearSearch}>Show all articles</button></div>}
      {result && !result.total && !request.search && <p>No articles yet. <Link to="/admin/edit">Write the first one</Link></p>}
      <ul className="cms-article-list">
        {result?.articles.map((article) => (
          <li key={article.id}>
            <Link to={`/admin/edit/${article.id}`}>{article.title}</Link>
            <p>{[article.status, article.category?.name, article.author?.name, `updated ${formatDate(article.updatedAt)}`].filter(Boolean).join(" | ")}</p>
          </li>
        ))}
      </ul>
      {result?.totalPages > 1 && (
        <nav className="cms-actions" aria-label="Article pages">
          <button type="button" disabled={request.page === 1} onClick={() => loadAndFocus({ ...request, page: request.page - 1 })}>Previous</button>
          <button type="button" disabled={request.page >= result.totalPages} onClick={() => loadAndFocus({ ...request, page: request.page + 1 })}>Next</button>
        </nav>
      )}
    </section>
  );
}
