import { Link } from "react-router-dom";
import { guardianSrcSet } from "../lib/images";

// Renders one FeedItem (see lib/feed.js): a CMS article or a Guardian headline.
export default function ArticleCard({
  item,
  lead = false,
}) {
  const Heading = lead ? "h2" : "h3";

  return (
    <article className={lead ? "lead-story" : "secondary-story"}>
      <Link
        className="article-link"
        to={item.href}
      >
        <div className="image-frame">
          {item.imageUrl ? (
            <img
              src={item.imageUrl}
              srcSet={guardianSrcSet(item.imageUrl) ?? undefined}
              sizes={lead ? "(max-width: 650px) 100vw, 60vw" : "(max-width: 650px) 100vw, 33vw"}
              alt=""
              loading={lead ? undefined : "lazy"}
            />
          ) : (
            <div className="image-placeholder">
              {item.categoryName}
            </div>
          )}
        </div>

        <p className="eyebrow">
          {item.categoryName}
        </p>

        <Heading>{item.title}</Heading>
      </Link>

      <p className="story-summary">
        {item.summary}
      </p>

      {item.byline && (
        <p className="byline">
          By {item.byline}
        </p>
      )}
    </article>
  );
}
