import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import Menu from "./Menu";
import { categories } from "../data/categories";

export default function Header() {
  const [today] = useState(() => {
     new Date().toLocaleDateString("en-AU", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  });

  return (
    <header className="site-header">
      <div className="utility-bar">
        <span>{today}</span>
        <Link to="/login">Log in</Link>
      </div>

      <div className="top-toolbar">
        <Menu />

        <div className="header-search">
          <input
            type="search"
            aria-label="Search news (coming soon)"
            placeholder="Search coming soon"
            disabled
          />
        </div>
      </div>

      <div className="masthead">
        <p className="edition">THE DIGITAL EDITION</p>

        <Link className="brand-title" to="/">
          THE KK FACTOR
        </Link>
      </div>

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
    </header>
  );
}