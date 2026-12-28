import { useLayoutEffect, useState } from "react";

// Browsers that block site storage throw here; the choice is then not saved.
function savedTheme() {
  try { return localStorage.getItem("kk-theme") === "dark" ? "dark" : "light"; } catch { return "light"; }
}

function saveTheme(theme) {
  try { localStorage.setItem("kk-theme", theme); } catch { /* not saved */ }
}

export function useTheme() {
  const [theme, setTheme] = useState(savedTheme);

  // Before the first paint, so a dark page never flashes light. The clean-up keeps the CMS light: it has no header.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    return () => { delete root.dataset.theme; };
  }, [theme]);

  function chooseTheme(next) {
    saveTheme(next);
    setTheme(next);
  }

  return [theme, chooseTheme];
}
