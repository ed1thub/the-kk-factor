import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { listArticles } from "../lib/articles";
import { formatDate } from "../lib/dates";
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
          <NavLink to="/admin/edit" end>New article</NavLink>
          <NavLink to="/admin/media">Media library</NavLink>
          <NavLink to="/admin/live">Live updates</NavLink>
          {user.role === "admin" && <NavLink to="/admin/users">Users</NavLink>}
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
  const { user } = useAuth();
  const [drafts, setDrafts] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    listArticles({ status: "draft", page: 1, limit: 5 })
      .then(({ articles }) => { if (active) setDrafts(articles); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  return <section><h1>Dashboard</h1><p>Manage articles, media and live updates.</p>
    <div className="cms-tiles">
      <Link to="/admin/articles">Articles</Link>
      <Link to="/admin/edit">New article</Link>
      <Link to="/admin/media">Media library</Link>
      <Link to="/admin/live">Live updates</Link>
      {user.role === "admin" && <Link to="/admin/users">Users</Link>}
    </div>
    <h2>Recent drafts</h2>
    {failed && <p role="alert">The drafts could not be loaded.</p>}
    {!drafts && !failed && <p role="status">Loading drafts...</p>}
    {drafts?.length === 0 && <p>No drafts.</p>}
    <ul className="cms-article-list">
      {drafts?.map((article) => (
        <li key={article.id}>
          <Link to={`/admin/edit/${article.id}`}>{article.title}</Link>
          <p>Updated {formatDate(article.updatedAt)}</p>
        </li>
      ))}
    </ul>
  </section>;
}
