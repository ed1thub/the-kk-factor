import { useEffect, useState } from "react";
import { getBreakingArticles } from "../lib/news";
import { fromPortalArticle } from "../lib/feed";
import ArticleCard from "../components/ArticleCard";
import LoadingState from "../components/LoadingState";

export default function BreakingNews() {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    getBreakingArticles()
      .then((data) => {
        if (active) setArticles(data.map(fromPortalArticle));
      })
      .catch(() => {
        if (active) setError("Unable to load breaking news.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <section>
      <div className="page-heading">
        <p className="eyebrow breaking-label">
          DEVELOPING STORIES
        </p>

        <h1>Breaking News</h1>

        <p>The latest breaking stories from The KK Factor.</p>
      </div>

      {loading ? (
        <LoadingState>Loading breaking news...</LoadingState>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : articles.length === 0 ? (
        <p>No breaking news at the moment.</p>
      ) : (
        <section aria-labelledby="article-list-heading">
          {/* Hidden heading keeps the h1 > h2 > h3 order for screen readers (axe "heading-order"). */}
          <h2 id="article-list-heading" className="visually-hidden">Breaking stories</h2>

          <div className="article-grid">
            {articles.map((article) => (
              <ArticleCard
                key={article.key}
                item={article}
              />
            ))}
          </div>
        </section>
      )}
    </section>
  );
}