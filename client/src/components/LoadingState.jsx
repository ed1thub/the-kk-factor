// Placeholder shown while a page waits for the API.
// It is at least one screen tall so the footer stays below the fold until the
// content arrives. Without this, the footer is visible during loading and jumps
// down when the articles appear, which Lighthouse counts as layout shift (T1.26,
// TC-04-04). It is a div, not a p, so it adds no top margin that would move <main>.
export default function LoadingState({ children }) {
  return (
    <div className="loading-state" role="status">
      {children}
    </div>
  );
}
