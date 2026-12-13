import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { categories } from "../data/categories";
import { loadFeed } from "../lib/feed";
import ArticleCard from "../components/ArticleCard";
import LoadingState from "../components/LoadingState";

export default function Category() {
  const { slug } = useParams();
  return <CategoryContent key={slug} slug={slug} />;
}

function CategoryContent({ slug }) {

  const category = categories.find(
    (item) => item.slug === slug
  );

  const [articles, setArticles] = useState([]);
  const [attribution, setAttribution] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;


    loadFeed({ category: slug, limit: 30 })
      .then((data) => {
        if (!active) return;
        setArticles(data.items);
        setAttribution(data.attribution);
      })
      .catch(() => {
        if (active) setError("Unable to load articles.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  if (!category) {
    return (
      <section className="page-message">
        <h1>Category not found</h1>
        <Link to="/">Return to homepage</Link>
      </section>
    );
  }

  return (
    <section>
      <div className="page-heading">
        <p className="eyebrow">NEWS CATEGORY</p>
        <h1>{category.name}</h1>
        <p>Latest news and stories in {category.name.toLowerCase()}.</p>
      </div>

      {loading ? (
        <LoadingState>Loading articles...</LoadingState>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : articles.length === 0 ? (
        <p>No articles available in this category.</p>
      ) : (
        <section aria-labelledby="article-list-heading">
          {/* Hidden heading keeps the h1 > h2 > h3 order for screen readers (axe "heading-order"). */}
          <h2 id="article-list-heading" className="visually-hidden">Articles</h2>

          {attribution && (
            <p className="feed-attribution">
              <a href={attribution.url} rel="noopener noreferrer">
                {attribution.attribution}
              </a>
            </p>
          )}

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