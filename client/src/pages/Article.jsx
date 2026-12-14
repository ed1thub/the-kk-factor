import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { getArticleById } from "../lib/news";
import { articleBodyHtml } from "../lib/articleHtml";
import LoadingState from "../components/LoadingState";

export default function Article() {
  const { id } = useParams();
  return <ArticleContent key={id} id={id} />;
}

function ArticleContent({ id }) {

  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;


    getArticleById(id)
      .then((data) => {
        if (active) setArticle(data);
      })
      .catch((err) => {
        if (active) {
          setError(
            err.message === "HTTP 404"
              ? "Article not found."
              : "Unable to load article."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return <LoadingState>Loading article...</LoadingState>;
  }

  if (error || !article) {
    return (
      <section className="page-message">
        <h1>{error || "Article not found."}</h1>
        <Link to="/">Return to homepage</Link>
      </section>
    );
  }

  const publishedDate = new Date(
    article.publishedAt
  ).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <article className="article-page">
      <Link
        className="eyebrow"
        to={`/category/${article.category.slug}`}
      >
        {article.category.name}
      </Link>

      <h1>{article.title}</h1>

      <p className="article-intro">
        {article.summary}
      </p>

      <div className="article-meta">
        <div>
          <strong>By {article.author}</strong>
          <p>
            <time dateTime={article.publishedAt}>
              {publishedDate}
            </time>
          </p>
        </div>

        <button
          className="save-button"
          type="button"
          disabled
        >
          Save article (coming soon)
        </button>
      </div>

      <div className="image-frame article-image">
        {article.imageUrl ? (
          <img src={article.imageUrl} alt="" />
        ) : (
          <div className="image-placeholder">
            {article.category.name}
          </div>
        )}
      </div>

      {/* Content is HTML from the API; articleBodyHtml cleans it with DOMPurify first. */}
      <div
        className="article-body"
        dangerouslySetInnerHTML={{ __html: articleBodyHtml(article.content) }}
      />

      <Link to={`/category/${article.category.slug}`}>
        &larr; More {article.category.name} news
      </Link>
    </article>
  );
}