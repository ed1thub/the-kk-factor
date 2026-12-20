import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { listArticles } from "../lib/articles";

const formatDate = (value) => new Date(value).toLocaleDateString("en-AU", { dateStyle: "medium" });

// CMS articles in every status, last changed first, so a saved draft can be opened again (T2.11).
export default function ArticleList() {
  // A new object, even with the same page, loads the list again.
  const [request, setRequest] = useState({ page: 1 });
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const status = useRef(null);

  useEffect(() => {
    let active = true;
    listArticles(request.page)
      .then(({ articles, pagination }) => {
        if (active) setResult({ articles, total: pagination.total, totalPages: pagination.totalPages });
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [request]);

  function load(page) {
    setResult(null);
    setFailed(false);
    setRequest({ page });
    status.current.focus(); // the pressed button disappears
  }

  let summary = "Loading articles...";
  if (failed) summary = "";
  else if (result) {
    summary = `${result.total} ${result.total === 1 ? "article" : "articles"}`;
    if (result.totalPages > 1) summary += `, page ${request.page} of ${result.totalPages}`;
  }

  return (
    <section>
      <h1>Articles</h1>
      <p role="status" tabIndex={-1} ref={status}>{summary}</p>
      {failed && (
        <>
          <p role="alert">The articles could not be loaded.</p>
          <div className="cms-actions"><button type="button" onClick={() => load(request.page)}>Try again</button></div>
        </>
      )}
      {result && !result.total && <p>No articles yet. <Link to="/admin/edit">Write the first one</Link></p>}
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
          <button type="button" disabled={request.page === 1} onClick={() => load(request.page - 1)}>Previous</button>
          <button type="button" disabled={request.page >= result.totalPages} onClick={() => load(request.page + 1)}>Next</button>
        </nav>
      )}
    </section>
  );
}
