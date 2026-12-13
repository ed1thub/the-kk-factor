import { Link } from "react-router-dom";
import FeedImage from "./FeedImage";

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
          <FeedImage
            item={item}
            sizes={lead ? "(max-width: 650px) 100vw, 60vw" : "(max-width: 650px) 100vw, 33vw"}
            lazy={!lead}
          />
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
