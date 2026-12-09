import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getExternalNews } from "../lib/news";

// Current headlines from The Guardian Open Platform (T2.22), shown beside the portal's own
// articles. Each headline opens the full article on the portal (/guardian/<id>), and
// "Powered by The Guardian" appears on the same page, as the Open Platform terms require.
// If the feed is empty or unavailable the section is not shown, so the page still works.

const timeFormat = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

export default function ExternalNews({ category, limit = 6 }) {
  const [feed, setFeed] = useState(null);

  useEffect(() => {
    let active = true;

    getExternalNews({ category, limit })
      .then((data) => {
        if (active) setFeed(data);
      })
      .catch(() => {
        if (active) setFeed(null);
      });

    return () => {
      active = false;
    };
  }, [category, limit]);

  if (!feed || feed.items.length === 0) return null;

  const { source, items } = feed;

  return (
    <section className="external-news" aria-labelledby="external-news-heading">
      <div className="external-news-header">
        <h2 id="external-news-heading">More from {source.name}</h2>
        <a className="external-attribution" href={source.url} rel="noopener noreferrer">
          {source.attribution}
        </a>
      </div>

      <ul className="external-news-list">
        {items.map((item) => (
          <li key={item.id}>
            <h3>
              <Link to={`/guardian/${item.id}`}>{item.title}</Link>
            </h3>
            {item.summary && <p className="story-summary">{item.summary}</p>}
            <p className="byline">
              {item.byline ? `${item.byline}, ` : ""}
              <time dateTime={item.publishedAt}>{timeFormat.format(new Date(item.publishedAt))}</time>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
