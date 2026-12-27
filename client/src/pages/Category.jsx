import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { categories } from "../data/categories";
import { loadFeed } from "../lib/feed";
import ArticleCard from "../components/ArticleCard";
import LoadingState from "../components/LoadingState";
import FeedImage from "../components/FeedImage";

export default function Category() {
  const { slug } = useParams();
  return <CategoryContent key={slug} slug={slug} />;
}

function CategoryContent({ slug }) {
  const category = categories.find(
    (item) => item.slug === slug
  );

  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    loadFeed({ category: slug, limit: 30 })
      .then((data) => {
        if (!active) return;
        setArticles(data.items);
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

  const featured = articles[0];
  const remaining = articles.slice(1);

  return (
    <section>
      <div className="page-heading category-hero">
        <div className="category-hero-copy">
          <div className="category-hero-intro">
            <p className="eyebrow">NEWS CATEGORY</p>

            <h1>{category.name}</h1>

            <p>
              Latest news and stories in{" "}
              {category.name.toLowerCase()}.
            </p>
          </div>

          {!loading && !error && featured && (
            <div className="category-hero-feature">
              <p className="eyebrow">FEATURED STORY</p>

              <Link className="article-link" to={featured.href}>
                <h2>{featured.title}</h2>
              </Link>

              <p className="story-summary">{featured.summary}</p>

              {featured.byline && <p className="byline">By {featured.byline}</p>}
            </div>
          )}
        </div>

        {!loading && !error && featured && (
          // The headline is the link for keyboards and screen readers; the picture is the same link for a pointer.
          <Link className="image-frame category-hero-image" to={featured.href} tabIndex={-1} aria-hidden="true">
            <FeedImage
              item={featured}
              sizes="(max-width: 768px) 100vw, 50vw"
              lazy={false}
            />
          </Link>
        )}
      </div>

      {loading ? (
        <LoadingState>Loading articles...</LoadingState>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : articles.length === 0 ? (
        <p>No articles available in this category.</p>
      ) : remaining.length > 0 ? (
        <section aria-labelledby="article-list-heading">
          {/* Hidden heading keeps the h1 > h2 > h3 order for screen readers (axe "heading-order"). */}
          <h2
            id="article-list-heading"
            className="visually-hidden"
          >
            Articles
          </h2>

          <div className="article-grid">
            {remaining.map((article) => (
              <ArticleCard
                key={article.key}
                item={article}
              />
            ))}
          </div>
        </section>
      ) : null}
    </section>
  );
}
