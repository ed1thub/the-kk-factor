import Header from "../components/Header";

const articles = [
  {
    category: "WORLD",
    title: "Global leaders meet to discuss the future of international cooperation",
    image: "https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?w=900",
    author: "News Desk",
  },
  {
    category: "TECHNOLOGY",
    title: "The technology shaping the next generation of digital experiences",
    image: "https://images.unsplash.com/photo-1518770660439-4636190af475?w=900",
    author: "Technology Desk",
  },
  {
    category: "SPORTS",
    title: "The biggest sporting moments making headlines this week",
    image: "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=900",
    author: "Sports Desk",
  },
];

export default function Home() {
  const leadStory = articles[0];
  const secondaryStories = articles.slice(1);

  return (
    <div className="newspaper">
      <Header />

      <main>
        <div className="section-heading" id="latest">
          <span>News, perspectives &amp; sound</span>
        </div>

        <div className="newsroom">
          <section className="lead-column" aria-label="Lead story">
            <article className="lead-story" id="world">
              <p className="eyebrow">{leadStory.category}</p>

              <h2>{leadStory.title}</h2>

              {leadStory.description && (
                <p className="story-summary">
                  {leadStory.description}
                </p>
              )}

              <p className="byline">By {leadStory.author}</p>

              <div className="image-frame">
                <img src={leadStory.image} alt="" />
              </div>
            </article>
          </section>

          <section
            className="stories-column"
            aria-label="More stories"
          >
            {secondaryStories.map((article) => (
              <article
                className="secondary-story"
                id={article.category.toLowerCase()}
                key={article.category}
              >
                <div className="image-frame">
                  <img src={article.image} alt="" />
                </div>

                <p className="eyebrow">{article.category}</p>

                <h3>{article.title}</h3>

                <p className="byline">By {article.author}</p>
              </article>
            ))}
          </section>

          <aside className="media-column">
            <section className="radio-panel" id="radio">
              <h2>KK RADIO</h2>

              <div className="radio-console">
                <p className="radio-status">● KK RADIO</p>

                <h3>Your newsroom, in sound.</h3>

                <p>
                  Live radio is coming to The KK Factor.
                </p>

                <span className="coming-soon">
                  STREAM COMING SOON
                </span>
              </div>

              <div className="programme">
                <span>01</span>

                <div>
                  <h3>News Briefing</h3>
                  <p>Headlines and current affairs</p>
                </div>
              </div>

              <div className="programme">
                <span>02</span>

                <div>
                  <h3>Culture &amp; Conversation</h3>
                  <p>Ideas, people and perspectives</p>
                </div>
              </div>
            </section>

            <section className="music-panel" id="music">
              <p className="eyebrow">THE LISTENING ROOM</p>

              <h2>Music, curated.</h2>

              <p>
                Discover music and playlists alongside
                the stories of the day.
              </p>

              <span className="byline">COMING SOON</span>
            </section>
          </aside>
        </div>
      </main>

      <footer className="site-footer">
        <strong>THE KK FACTOR</strong>
        <span>News. Radio. Music.</span>
      </footer>
    </div>
  );
}