import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import FeedImage from "./FeedImage";
import { ROTATE_MS, shouldRotate, stepIndex } from "../lib/carousel";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

// Rotating "Top stories" box. items are FeedItems (see lib/feed.js).
export default function TopStories({ items }) {
  const length = items.length;
  const sectionRef = useRef(null);
  const [index, setIndex] = useState(0);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia(REDUCED_MOTION).matches,
  );

  // Reduced motion only drops the fade; the carousel still rotates.
  useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION);
    const onChange = () => setReducedMotion(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  // Clamp if the list shrinks under us.
  const current = index < length ? index : 0;

  useEffect(() => {
    if (!shouldRotate({ length, hovering, focused })) return undefined;
    const timer = setInterval(() => {
      setIndex((i) => stepIndex(i < length ? i : 0, 1, length));
    }, ROTATE_MS);
    return () => clearInterval(timer);
  // index is a dependency so a manual step restarts the 4 s wait.
  }, [length, index, hovering, focused]);

  if (length === 0) return null;

  const item = items[current];
  const fade = reducedMotion ? "top-story" : "top-story top-story-fade";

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
        {/* Picture is a mouse-only duplicate of the headline link, so keyboard and screen readers skip it. */}
        <div key={`${item.key}-picture`} className={fade}>
          <Link className="article-link" to={item.href} tabIndex={-1} aria-hidden="true">
            <div className="image-frame">
              <FeedImage item={item} sizes="(max-width: 650px) 100vw, 60vw" lazy={false} />
            </div>
          </Link>
        </div>

        {/* Rendered once, outside the keyed slide, so the dots keep keyboard focus while stories change. */}
        {length >= 2 && (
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
        )}

        <article
          key={item.key}
          className={fade}
          role="group"
          aria-roledescription="slide"
          aria-label={`Story ${current + 1} of ${length}`}
        >
          <Link className="article-link" to={item.href}>
            <p className="eyebrow">{item.categoryName}</p>
            <h2>{item.title}</h2>
          </Link>
          <p className="story-summary">{item.summary}</p>
          {item.byline && <p className="byline">By {item.byline}</p>}
        </article>
      </div>
    </section>
  );
}
