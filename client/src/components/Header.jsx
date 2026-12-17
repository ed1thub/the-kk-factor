import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import Menu from "./Menu";
import WeatherWidget from "./WeatherWidget";
import { categories } from "../data/categories";
import { useAuth } from "../context/AuthContext";

export default function Header() {
  const { user, loading, logout, sessionError } = useAuth();
  const navigate = useNavigate();
  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  const [today] = useState(() => new Date());

  async function handleLogout() {
    setLogoutError("");
    setLoggingOut(true);

    try {
      await logout();
      navigate("/", { replace: true });
    } catch {
      setLogoutError("Unable to log out. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <>
    <header className="site-header">
      <div className="utility-bar">
        <WeatherWidget />

        <span className="today">
          <span className="today-weekday">{today.toLocaleDateString("en-AU", { weekday: "long" })}</span>{" "}
          {today.toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" })}
        </span>

        <div className="account-controls">
          {loading ? (
            <span role="status">Checking session...</span>
          ) : user ? (
            <>
              <span className="account-name">Welcome, {user.name}</span>
              {["admin", "editor"].includes(user.role) && <Link to="/admin">CMS</Link>}

              <button
                type="button"
                className="account-logout"
                onClick={handleLogout}
                disabled={loggingOut}
              >
                {loggingOut ? "Logging out..." : "Log out"}
              </button>
            </>
          ) : (
            <Link to="/login">Log in</Link>
          )}
        </div>
      </div>

      {(logoutError || sessionError) && (
        <p className="account-error" role="alert">
          {logoutError || sessionError}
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

        <NavLink to="/radio">Radio</NavLink>
      </nav>
    </>
  );
}