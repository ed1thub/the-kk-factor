import { useEffect, useRef } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import "./admin-shell.css";

export default function AdminShell() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const content = useRef(null);
  useEffect(() => { content.current?.focus(); }, [pathname]);
  return (
    <div className="cms-shell">
      <a className="cms-skip" href="#main-content">Skip to content</a>
      <aside className="cms-sidebar">
        <strong>THE KK FACTOR CMS</strong>
        <p>Signed in as: {user.role === "admin" ? "Admin" : "Editor"}</p>
        <nav aria-label="CMS">
          <NavLink to="/admin" end>Dashboard</NavLink>
          <NavLink to="/admin/articles">Articles</NavLink>
          <NavLink to="/admin/edit">New article</NavLink>
          <NavLink to="/admin/media">Media library</NavLink>
          <Link to="/">Back to website</Link>
        </nav>
      </aside>
      <main id="main-content" className="cms-content" tabIndex={-1} ref={content}>
        <Outlet />
      </main>
    </div>
  );
}

export function AdminDashboard() {
  return <section><h1>Dashboard</h1><p>Manage articles and media.</p>
    <div className="cms-tiles">
      <Link to="/admin/articles">Articles</Link>
      <Link to="/admin/edit">New article</Link>
      <Link to="/admin/media">Media library</Link>
    </div>
    <h2>Recent drafts</h2><p>Article data will be connected in the CMS integration task.</p>
    <h2>Scheduled articles</h2><p>Scheduling data is not connected yet.</p>
  </section>;
}

export function AdminPlaceholder({ title }) {
  return <section><h1>{title}</h1><p>This section is awaiting CMS integration.</p><Link to="/admin">Return to dashboard</Link></section>;
}
