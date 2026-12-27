import { Link } from "react-router-dom";
import FeedImage from "./FeedImage";
import "./CategoryShowcase.css";

export default function CategoryShowcase({ categories }) {
  return (
    <section
      className="home-cats category-showcase"
      aria-labelledby="by-category"
    >
      <div className="showcase-heading">
        <h2 id="by-category">Latest by category</h2>
        <span>THE DAILY EDITION</span>
      </div>

      <div className="showcase-grid">
        {categories.map((cat) => {
          const [featured, ...remaining] = cat.items.slice(0, 2);

          return (
            <section className="showcase-category" key={cat.slug}>
              <h2 className="showcase-category-title">
                <Link to={`/category/${cat.slug}`}>{cat.name}</Link>
              </h2>

              {featured ? (
                <>
                  <article className="showcase-featured">
                    <Link to={featured.href}>
                      <div className="image-frame showcase-image">
                        <FeedImage
                          item={featured}
                          sizes="(max-width: 650px) 100vw, (max-width: 1000px) 50vw, 33vw"
                        />
                      </div>

                      <p className="showcase-eyebrow">
                        {featured.categoryName}
                      </p>

                      <h3>{featured.title}</h3>
                    </Link>
                  </article>

                  <ul className="showcase-stories">
                    {remaining.map((item) => (
                      <li key={item.key}>
                        <Link to={item.href}>
                          {item.imageUrl && (
                            <div className="image-frame showcase-thumb">
                              <FeedImage
                                item={item}
                                sizes="100px"
                              />
                            </div>
                          )}
                          <span>{item.title}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="box-note">
                  {cat.name} news is unavailable right now.
                </p>
              )}

              <Link
                className="showcase-more"
                to={`/category/${cat.slug}`}
              >
                More {cat.name.toLowerCase()} stories
                <span aria-hidden="true">→</span>
              </Link>
            </section>
          );
        })}
      </div>
    </section>
  );
}
