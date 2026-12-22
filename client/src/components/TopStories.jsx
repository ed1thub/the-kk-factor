import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import FeedImage from "./FeedImage";
import { ROTATE_MS, shouldRotate, stepIndex, swipeStep } from "../lib/carousel";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

// Rotating "Top stories" box. items are FeedItems (see lib/feed.js).
export default function TopStories({ items }) {
  const length = items.length;
  const sectionRef = useRef(null);
  const swipeStart = useRef(null);
  const swiped = useRef(false);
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
  // index is a dependency so a manual step restarts the 7 s wait.
  }, [length, index, hovering, focused]);

  // One swipe moves one story: the start is cleared once the story changes.
  function onSwipeMove(event) {
    if (!event.buttons) swipeStart.current = null; // the mouse was let go outside the box
    if (!swipeStart.current || !event.isPrimary) return;
    const step = swipeStep(event.clientX - swipeStart.current.x, event.clientY - swipeStart.current.y);
    if (step === 0) return;
    swipeStart.current = null;
    swiped.current = true;
    setIndex(stepIndex(current, step, length));
  }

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
      <div
        className="top-stories-slides"
        aria-live="off"
        onPointerDown={(event) => {
          if (!event.isPrimary) return;
          swipeStart.current = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
          swiped.current = false;
        }}
        onPointerMove={onSwipeMove}
        // The browser's own link and picture dragging would end the swipe.
        onDragStart={(event) => event.preventDefault()}
        // Letting go after a mouse swipe is not a click on the story. Keyboard clicks have detail 0.
        onClickCapture={(event) => {
          if (swiped.current && event.detail > 0) {
            event.preventDefault();
            event.stopPropagation();
          }
          swiped.current = false;
        }}
      >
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

        {/* Every story's text sits in one stacked cell, so the box keeps the height of the
            longest story and the page below does not jump when the story changes.
            Stories not on show are inert: hidden from screen readers and the keyboard. */}
        <div className="top-stories-text">
          {items.map((story, i) => (
            <div
              key={story.key}
              className={i === current ? fade : "top-story top-story-hidden"}
              inert={i !== current}
              role="group"
              aria-roledescription="slide"
              aria-label={`Story ${i + 1} of ${length}`}
            >
              <Link className="article-link" to={story.href}>
                <p className="eyebrow">{story.categoryName}</p>
                <h2>{story.title}</h2>
              </Link>
              <p className="story-summary">{story.summary}</p>
              {story.byline && <p className="byline">By {story.byline}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
