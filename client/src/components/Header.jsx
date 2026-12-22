import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import AccountMenu from "./AccountMenu";
import Menu from "./Menu";
import WeatherWidget from "./WeatherWidget";
import { categories } from "../data/categories";
import { useAuth } from "../context/AuthContext";

export default function Header() {
  const { user, loading, sessionError } = useAuth();

  const [today] = useState(() => new Date());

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
            <AccountMenu />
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

        <Link className="brand-title" to="/">
          THE KK FACTOR
        </Link>

        <div className="header-search">
          <input
            type="search"
            aria-label="Search news (coming soon)"
            placeholder="Search coming soon"
            disabled
          />
        </div>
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