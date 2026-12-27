import { useState, useEffect } from "react";

export default function ThemeToggle() {
  const [dark, setDark] = useState(
    () => localStorage.getItem("kk-theme") === "dark"
  );

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("kk-theme", dark ? "dark" : "light");
  }, [dark]);

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setDark((previous) => !previous)}
    >
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {dark ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2 M12 20v2 M2 12h2 M20 12h2
                     M5 5l1.5 1.5 M17.5 17.5L19 19
                     M5 19l1.5-1.5 M17.5 6.5L19 5" />
          </>
        ) : (
          <path d="M20.9 13.35A9 9 0 0 1 10.65 3.1
                   9 9 0 1 0 20.9 13.35Z" />
        )}
      </svg>
    </button>
  );
}