import { useEffect, useState } from "react";
import ArticleCard from "../components/ArticleCard";
import { loadFeed } from "../lib/feed";
import LoadingState from "../components/LoadingState";

export default function Home() {
  const [articles, setArticles] = useState([]);
  const [attribution, setAttribution] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    loadFeed({ limit: 24 })
      .then((data) => {
        if (!active) return;
        setArticles(data.items);
        setAttribution(data.attribution);
      })
      .catch(() => {
        if (active) setError("Unable to load news.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <LoadingState>Loading news...</LoadingState>;
  }

  if (error) {
    return <p role="alert">{error}</p>;
  }

  if (!articles.length) {
    return <p>No articles available.</p>;
  }

  const leadStory = articles[0];
  const secondaryStories = articles.slice(1, 3);
  const remainingStories = articles.slice(3);

  return (
    <>
      <div className="section-heading">
        <h1>LATEST NEWS</h1>
        <span>News, perspectives &amp; sound</span>
      </div>

      {attribution && (
        <p className="feed-attribution">
          <a href={attribution.url} rel="noopener noreferrer">
            {attribution.attribution}
          </a>
        </p>
      )}

      <div className="newsroom">
        <section
          className="lead-column"
          aria-label="Lead story"
        >
          <ArticleCard item={leadStory} lead />
        </section>

        <section
          className="stories-column"
          aria-label="More stories"
        >
          {secondaryStories.map((article) => (
            <ArticleCard
              key={article.key}
              item={article}
            />
          ))}
        </section>

        <aside className="media-column">
          <section className="radio-panel" id="radio">
            <h2>Live Radio</h2>

            <div className="radio-console">
              <p className="radio-status">
                PUBLIC RADIO
              </p>

              <h3>Listen to the world.</h3>

              <p>
                Discover public radio stations from
                around the world.
              </p>

              <span className="coming-soon">
                COMING SOON
              </span>
            </div>
          </section>

          <section className="music-panel" id="music">
            <p className="eyebrow">
              THE LISTENING ROOM
            </p>

            <h2>Music, curated.</h2>

            <p>
              Discover music and playlists alongside
              the stories of the day.
            </p>

            <span className="byline">COMING SOON</span>
          </section>
        </aside>
      </div>

      <section aria-labelledby="more-headlines">
        <div className="section-heading">
          <h2 id="more-headlines">MORE HEADLINES</h2>
        </div>

        <div className="article-grid">
          {remainingStories.map((article) => (
            <ArticleCard
              key={article.key}
              item={article}
            />
          ))}
        </div>
      </section>
    </>
  );
}