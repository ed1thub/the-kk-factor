import { Link } from "react-router-dom";

export default function ArticleCard({
  article,
  lead = false,
}) {
  const Heading = lead ? "h2" : "h3";

  return (
    <article className={lead ? "lead-story" : "secondary-story"}>
      <Link
        className="article-link"
        to={`/article/${article.id}`}
      >
        <div className="image-frame">
          {article.imageUrl ? (
            <img src={article.imageUrl} alt="" />
          ) : (
            <div className="image-placeholder">
              {article.category.name}
            </div>
          )}
        </div>

        <p className="eyebrow">
          {article.category.name}
        </p>

        <Heading>{article.title}</Heading>
      </Link>

      <p className="story-summary">
        {article.summary}
      </p>

      <p className="byline">
        By {article.author}
      </p>
    </article>
  );
}