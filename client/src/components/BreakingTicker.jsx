import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getBreakingArticles } from "../lib/news";

// Shows the newest breaking story from the API. If there is none, or the
// request fails, the ticker still links to the Breaking News page.
export default function BreakingTicker() {
  const [headline, setHeadline] = useState("");

  useEffect(() => {
    let active = true;

    getBreakingArticles({ limit: 1 })
      .then((articles) => {
        if (active && articles.length) setHeadline(articles[0].title);
      })
      .catch(() => {
        // Keep the default text; the page itself reports errors.
      });

    return () => {
      active = false;
    };
  }, []);

  // The aside landmark keeps the ticker inside a named page region (axe "region" rule).
  return (
    <aside aria-label="Breaking news">
      <Link className="breaking-ticker" to="/breaking-news">
        <strong>BREAKING NEWS</strong>

        <span>{headline || "View breaking news"}</span>

        <span aria-hidden="true">&rarr;</span>
      </Link>
    </aside>
  );
}
