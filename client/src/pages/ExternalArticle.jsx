import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { categories } from "../data/categories";
import { getExternalArticle } from "../lib/news";
import { externalArticleBodyHtml } from "../lib/articleHtml";
import { guardianSrcSet } from "../lib/images";
import LoadingState from "../components/LoadingState";

// A Guardian article read on the portal (T2.22). The Open Platform terms require the
// headline, byline, body and copyright notice to be shown unchanged, a link to the original
// article and "Powered by The Guardian" on the same page. The reader stays on this page;
// the link to the original is a source credit.

const ORIGINAL_BASE = "https://www.theguardian.com/";

export default function ExternalArticle() {
  // The Guardian content ID contains slashes, so it is the rest of the path: /guardian/<id>.
  const id = useParams()["*"];
  return <ExternalArticleContent key={id} id={id} />;
}

function ExternalArticleContent({ id }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    getExternalArticle(id)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (active) {
          setError(
            err.message === "HTTP 404" || err.message === "HTTP 400"
              ? "Article not found."
              : err.message === "HTTP 403"
                ? "This article can only be read on The Guardian."
                : "This article is not available right now."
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

  if (error || !data) {
    return (
      <section className="page-message">
        <h1>{error || "Article not found."}</h1>
        {/* Older Guardian articles are outside the free key's tier, and a provider outage is
            temporary: in both cases the reader can still read the article at its source. */}
        {error.startsWith("This article") && (
          <p>
            <a href={`${ORIGINAL_BASE}${id}`} rel="noopener noreferrer">
              Read it on The Guardian
            </a>
          </p>
        )}
        <Link to="/">Return to homepage</Link>
      </section>
    );
  }

  const { article, source } = data;
  const category = categories.find((item) => item.slug === article.category);
  const published = new Date(article.publishedAt);
  const publishedDate = published.toLocaleDateString("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <article className="article-page external-article">
      <p className="eyebrow">
        {category ? (
          <Link to={`/category/${category.slug}`}>{category.name}</Link>
        ) : (
          "News"
        )}
        {" "}from {source.name}
      </p>

      <h1>{article.title}</h1>

      {article.summary && <p className="article-intro">{article.summary}</p>}

      <div className="article-meta">
        <div>
          {article.byline && <strong>{article.byline}</strong>}
          <p>
            <time dateTime={article.publishedAt}>{publishedDate}</time>
          </p>
        </div>
        <a className="external-attribution" href={source.url} rel="noopener noreferrer">
          {source.attribution}
        </a>
      </div>

      {article.imageUrl && (
        <div className="image-frame article-image">
          <img
            src={article.imageUrl}
            srcSet={guardianSrcSet(article.imageUrl) ?? undefined}
            sizes="(max-width: 860px) 100vw, 860px"
            alt=""
          />
        </div>
      )}

      {/* The body was sanitised on the server and is cleaned again here with DOMPurify. */}
      <div
        className="article-body"
        dangerouslySetInnerHTML={{ __html: externalArticleBodyHtml(article.body) }}
      />

      <footer className="external-credit">
        <p>
          This article was first published by {source.name}.{" "}
          <a href={article.url} rel="noopener noreferrer">View the original article</a>.
        </p>
        <p>
          &copy; {published.getFullYear()} Guardian News &amp; Media Limited or its affiliated
          companies. All rights reserved.
        </p>
      </footer>

      {category && (
        <Link to={`/category/${category.slug}`}>&larr; More {category.name} news</Link>
      )}
    </article>
  );
}
