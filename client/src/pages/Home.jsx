import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ArticleCard from "../components/ArticleCard";
import HeadlineList from "../components/HeadlineList";
import TopStories from "../components/TopStories";
import LoadingState from "../components/LoadingState";
import { loadHome } from "../lib/feed";

// One fixed box of the front page. Shows a one-line note when it has nothing.
function Box({ area, name, label, empty, children }) {
  return (
    <section className={`home-box home-${area}`} aria-label={label ?? name}>
      {empty ? <p className="box-note">{name} news is unavailable right now.</p> : children}
    </section>
  );
}

const timeOf = (publishedAt) =>
  new Date(publishedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function Home() {
  const [home, setHome] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    loadHome()
      .then((data) => active && setHome(data))
      .catch(() => active && setError("Unable to load news."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <LoadingState>Loading news...</LoadingState>;
  if (error) return <p role="alert">{error}</p>;

  const { business, sports, top, australia, world, developing, byCategory, attribution } = home;
  const nothing =
    !business && !sports && ![top, australia, world, developing].some((a) => a.length) &&
    !byCategory.some((c) => c.items.length);
  if (nothing) return <p>No articles available.</p>;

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

      <div className="home-grid">
        <section className="home-strip" aria-label="Developing news">
          {developing.length ? (
            <ul>
              {developing.map((item) => (
                <li key={item.key}>
                  <time dateTime={item.publishedAt}>{timeOf(item.publishedAt)}</time>{" "}
                  <Link to={item.href}>{item.title}</Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="box-note">Developing news is unavailable right now.</p>
          )}
        </section>

        <div className="home-top">
          {top.length ? (
            <TopStories items={top} />
          ) : (
            <p className="box-note">Top stories news is unavailable right now.</p>
          )}
        </div>

        {/* One column for Business and Sports, so Australia can sit straight under the top stories. */}
        <div className="home-mid">
          <Box area="business" name="Business" empty={!business}>
            <h2 className="box-label">Latest in Business</h2>
            <ArticleCard item={business} />
          </Box>

          <Box area="sports" name="Sports" empty={!sports}>
            <h2 className="box-label">Latest in Sports</h2>
            <ArticleCard item={sports} />
          </Box>
        </div>

        <Box area="australia" name="Australia" empty={!australia.length}>
          <h2 className="box-label">Australia</h2>
          <HeadlineList items={australia.slice(0, 4)} withPicture />
        </Box>

        <Box area="world" name="World" empty={!world.length}>
          <h2 className="box-label">World</h2>
          <div className="world-grid">
            {world.slice(0, 6).map((item) => (
              <ArticleCard key={item.key} item={item} />
            ))}
          </div>
        </Box>

        <section className="home-cats" aria-labelledby="by-category">
          <h2 className="box-label" id="by-category">Latest by category</h2>
          <div className="cats-grid">
            {byCategory.map((cat) => (
              <section key={cat.slug} className="cat-block" aria-label={cat.name}>
                <h3>
                  <Link to={`/category/${cat.slug}`}>{cat.name}</Link>
                </h3>
                {cat.items.length ? (
                  <HeadlineList items={cat.items.slice(0, 3)} />
                ) : (
                  <p className="box-note">{cat.name} news is unavailable right now.</p>
                )}
              </section>
            ))}
          </div>
        </section>

        <aside className="home-panels">
          <section className="radio-panel" id="radio">
            <h2>Live Radio</h2>

            <div className="radio-console">
              <p className="radio-status">PUBLIC RADIO</p>
              <h3>Listen to the world.</h3>
              <p>Discover public radio stations from around the world.</p>
              <span className="coming-soon">COMING SOON</span>
            </div>
          </section>

          <section className="music-panel" id="music">
            <p className="eyebrow">THE LISTENING ROOM</p>
            <h2>Music, curated.</h2>
            <p>Discover music and playlists alongside the stories of the day.</p>
            <span className="byline">COMING SOON</span>
          </section>

          <section className="music-panel" id="weather">
            <h2>Weather</h2>
            <span className="byline">COMING SOON</span>
          </section>

          <section className="music-panel" id="markets">
            <h2>Markets</h2>
            <span className="byline">COMING SOON</span>
          </section>
        </aside>
      </div>
    </>
  );
}
