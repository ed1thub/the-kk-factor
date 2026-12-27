import LoadingState from "./LoadingState";
import "./HomeSkeleton.css";

function Block({ type = "" }) {
  return <div className={`sk-block ${type}`} />;
}

function Story({ lead = false }) {
  return (
    <div className={`sk-story ${lead ? "sk-lead" : ""}`}>
      <Block type="sk-image" />
      <Block type="sk-label" />
      <Block type="sk-title" />
      <Block type="sk-title sk-short" />
      <Block type="sk-text" />
      <Block type="sk-text sk-short" />
    </div>
  );
}

export default function HomeSkeleton() {
  return (
    <LoadingState>
      <span className="visually-hidden">Loading news...</span>

      <div aria-hidden="true">
        <div className="section-heading">
          <h1>LATEST NEWS</h1>
          <span>News, perspectives &amp; sound</span>
        </div>

        <div className="home-grid skeleton-grid">
          <div className="home-top">
            <Story lead />
          </div>

          <div className="home-mid">
            <section className="home-business">
              <h2 className="box-label">Latest in Business</h2>
              <Story />
            </section>

            <section className="home-sports">
              <h2 className="box-label">Latest in Sports</h2>
              <Story />
            </section>
          </div>

          <section className="home-australia">
            <h2 className="box-label">Australia</h2>
            <Story />
          </section>

          <section className="home-world">
            <h2 className="box-label">World</h2>
            <div className="world-grid">
              {Array.from({ length: 6 }, (_, i) => (
                <Story key={i} />
              ))}
            </div>
          </section>

          <section className="home-cats">
            <h2>Latest by category</h2>
            <div className="showcase-grid">
              {Array.from({ length: 6 }, (_, i) => (
                <Story key={i} />
              ))}
            </div>
          </section>

          <aside className="home-panels">
  <section className="radio-panel">
    <h2>Live Radio</h2>
    <Block type="sk-radio" />
  </section>

  <section>
    <h2 className="box-label">Markets</h2>
    <Block type="sk-label" />
    <Block type="sk-text" />
    <Block type="sk-text" />
    <Block type="sk-text sk-short" />
  </section>
</aside>
        </div>
      </div>
    </LoadingState>
  );
}