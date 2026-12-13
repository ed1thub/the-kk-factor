import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { guardianSrcSet } from "../lib/images";
import { ROTATE_MS, shouldRotate, stepIndex } from "../lib/carousel";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

// Rotating "Top stories" box. items are FeedItems (see lib/feed.js).
export default function TopStories({ items }) {
  const length = items.length;
  const sectionRef = useRef(null);
  const [index, setIndex] = useState(0);
  // Reduced motion: start paused so nothing moves until the reader presses Play.
  const [paused, setPaused] = useState(() => window.matchMedia(REDUCED_MOTION).matches);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia(REDUCED_MOTION).matches,
  );

  // Follow the user's motion setting, including changes while the page is open.
  useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION);
    const onChange = () => {
      setReducedMotion(query.matches);
      if (query.matches) setPaused(true);
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  // Clamp if the list shrinks under us.
  const current = index < length ? index : 0;

  useEffect(() => {
    if (!shouldRotate({ length, paused, hovering, focused })) return undefined;
    const timer = setInterval(() => {
      setIndex((i) => stepIndex(i < length ? i : 0, 1, length));
    }, ROTATE_MS);
    return () => clearInterval(timer);
  // index is a dependency so a manual step restarts the 4 s wait.
  }, [length, index, paused, hovering, focused]);

  if (length === 0) return null;

  const item = items[current];

  return (
    <section
      ref={sectionRef}
      className="top-stories"
      aria-roledescription="carousel"
      aria-label="Top stories"
      // Only a real mouse counts as hovering; a tap must not hold the carousel.
      onPointerEnter={(event) => event.pointerType === "mouse" && setHovering(true)}
      onPointerLeave={() => setHovering(false)}
      // Only keyboard focus holds it; a click focuses a button but is not :focus-visible.
      onFocus={(event) => event.target.matches(":focus-visible") && setFocused(true)}
      onBlur={(event) => {
        if (!sectionRef.current.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      {/* aria-live off: screen readers are not interrupted every few seconds */}
      <div className="top-stories-slides" aria-live="off">
        <article
          key={item.key}
          className={reducedMotion ? "top-story" : "top-story top-story-fade"}
          role="group"
          aria-roledescription="slide"
          aria-label={`Story ${current + 1} of ${length}`}
        >
          <Link className="article-link" to={item.href}>
            <div className="image-frame">
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  srcSet={guardianSrcSet(item.imageUrl) ?? undefined}
                  sizes="(max-width: 650px) 100vw, 60vw"
                  alt=""
                />
              ) : (
                <div className="image-placeholder">{item.categoryName}</div>
              )}
            </div>
            <p className="eyebrow">{item.categoryName}</p>
            <h2>{item.title}</h2>
          </Link>
          <p className="story-summary">{item.summary}</p>
          {item.byline && <p className="byline">By {item.byline}</p>}
        </article>
      </div>

      {length >= 2 && (
        <div className="top-stories-controls">
          <button type="button" onClick={() => setIndex(stepIndex(current, -1, length))}>
            Previous
          </button>
          <button type="button" onClick={() => setIndex(stepIndex(current, 1, length))}>
            Next
          </button>
          <button type="button" onClick={() => setPaused((p) => !p)}>
            {paused ? "Play top stories" : "Pause top stories"}
          </button>
          <div className="top-stories-dots">
            {items.map((dot, i) => (
              <button
                key={dot.key}
                type="button"
                className="top-stories-dot"
                aria-label={`Show story ${i + 1}`}
                aria-current={i === current ? "true" : undefined}
                onClick={() => setIndex(i)}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
