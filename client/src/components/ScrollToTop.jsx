import { useLayoutEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

// Open new pages at the top; back/forward (POP) keeps the browser's own position.
export default function ScrollToTop() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();

  useLayoutEffect(() => {
    if (navigationType !== "POP") {
      // "instant" overrides the page's scroll-behavior: smooth
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
}
