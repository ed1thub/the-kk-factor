import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import AccountMenu from "./AccountMenu";
import Menu from "./Menu";
import ThemeToggle from "./ThemeToggle";
import WeatherWidget from "./WeatherWidget";
import { categories } from "../data/categories";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../lib/useTheme";

export default function Header() {
  const { user, loading, sessionError } = useAuth();

  const [theme, setTheme] = useTheme();

  const [today] = useState(() => new Date());
  const navigate = useNavigate();

  // The search page shows the words again, so the header box is emptied. Leaving it closes a phone's keyboard.
  function search(event) {
    event.preventDefault();
    const { q } = event.currentTarget.elements;
    navigate(`/search?${new URLSearchParams({ q: q.value.trim() })}`);
    q.value = "";
    q.blur();
  }

  return (
    <>
    <header className="site-header">
      <div className="utility-bar">
        <WeatherWidget />

        <span className="today">
          <span className="today-weekday">{today.toLocaleDateString("en-AU", { weekday: "long" })}</span>{" "}
          {today.toLocaleDateString("en-AU", { day: "numeric", month: "long" })}
          <span className="today-year"> {today.getFullYear()}</span>
        </span>

        <div className="account-controls">
          {/* Radio entry point: quiet text with a live dot; "Radio" only on small screens (CSS). */}
          <NavLink className="listen-live" to="/radio" aria-label="Live radio">
            <span className="live-dot" aria-hidden="true" />
            <span className="listen-long">Live radio</span>
            <span className="listen-short">Radio</span>
          </NavLink>

          {loading ? (
            <span className="account-checking" role="status">Checking session...</span>
          ) : user ? (
            <AccountMenu theme={theme} onThemeChange={setTheme} />
          ) : (
            <Link to="/login">Log in</Link>
          )}
        </div>
      </div>

      {sessionError && (
        <p className="account-error" role="alert">
          {sessionError}
        </p>
      )}

      <div className="top-toolbar">
        <Menu />
        {!loading && !user && <ThemeToggle theme={theme} onChange={setTheme} />}

        <Link className="brand-title" to="/">
          THE KK FACTOR
        </Link>

        <form className="header-search" role="search" aria-label="Site" onSubmit={search}>
          <input
            type="search"
            name="q"
            aria-label="Search news"
            placeholder="Search news"
            maxLength={100}
            required
          />
          <button type="submit" aria-label="Search news">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </svg>
          </button>
        </form>
      </div>

    </header>

      <nav
        className="category-nav"
        aria-label="News categories"
      >
        <NavLink to="/" end>Home</NavLink>

        {categories.map((category) => (
          <NavLink
            key={category.slug}
            to={`/category/${category.slug}`}
          >
            {category.name}
          </NavLink>
        ))}
      </nav>
    </>
  );
}
