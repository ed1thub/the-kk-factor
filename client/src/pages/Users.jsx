import { useEffect, useRef, useState } from "react";
import Toast from "../components/Toast";
import { useAuth } from "../context/AuthContext";
import { ROLES, changeRole, listUsers } from "../lib/users";

const WARNINGS = {
  editor: "Editors can write and publish articles and upload media.",
  admin: "Admins can change every account, including yours.",
};

function UserRow({ user, own, onChanged }) {
  const [role, setRole] = useState(user.role);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const select = useRef(null);

  function cancel() {
    if (saving) return;
    setRole(user.role);
    setError("");
    select.current.focus();
  }

  async function confirm() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      onChanged(await changeRole(user.id, role));
    } catch (failure) {
      setError(failure.message);
    }
    setSaving(false);
  }

  const question = `Change ${user.name} from ${ROLES[user.role]} to ${ROLES[role]}?`;
  return (
    <li className="cms-user">
      <div>
        <h2>{user.name}{own && " (you)"}</h2>
        <p>{user.email}</p>
      </div>
      <label>
        Role<span className="visually-hidden"> of {user.name}</span>
        <select ref={select} value={role} disabled={saving} onChange={(event) => { setRole(event.target.value); setError(""); }}>
          {Object.entries(ROLES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </label>
      {role !== user.role && (
        <div className="cms-user-confirm" role="group" aria-label={question} onKeyDown={(event) => { if (event.key === "Escape") cancel(); }}>
          <p>{question} {own ? "This is your own account: you will lose Admin access at once." : WARNINGS[role]}</p>
          {error && <p role="alert" className="cms-media-error">{error}</p>}
          <div className="cms-actions">
            <button type="button" aria-disabled={saving} onClick={cancel}>Cancel</button>
            <button type="button" className="cms-primary" aria-disabled={saving} onClick={confirm}>{saving ? "Saving..." : "Change role"}</button>
          </div>
        </div>
      )}
    </li>
  );
}

function UserList({ me }) {
  const [query, setQuery] = useState("");
  // A new object, even with the same values, loads the list again.
  const [request, setRequest] = useState({ search: "", page: 1 });
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState("");
  const [toast, setToast] = useState(null);
  const status = useRef(null);

  useEffect(() => {
    let active = true;
    listUsers(request)
      .then((data) => { if (active) setResult(data); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [request]);

  function load(next) {
    setResult(null);
    setFailed(false);
    setDone("");
    setRequest(next);
  }

  // The button that was pressed disappears, so focus moves to the status line.
  function loadAndFocus(next) {
    load(next);
    status.current.focus();
  }

  function changed(user) {
    // The whole CMS depends on the signed-in role, so it starts again with the new one.
    if (user.id === me.id) return window.location.reload();
    const message = `${user.name} is now ${user.role === "reader" ? "a" : "an"} ${ROLES[user.role]}`;
    setResult((current) => ({ ...current, users: current.users.map((item) => (item.id === user.id ? user : item)) }));
    setDone(message);
    setToast({ key: Date.now(), message });
    return status.current.focus();
  }

  let summary = "Loading users...";
  if (failed) summary = "";
  else if (done) summary = done;
  else if (result) {
    const { total, totalPages } = result.pagination;
    summary = `${total} ${total === 1 ? "user" : "users"}`;
    if (request.search) summary += ` matching "${request.search}"`;
    if (totalPages > 1) summary += `, page ${request.page} of ${totalPages}`;
  }

  return (
    <>
      <form role="search" className="cms-search" onSubmit={(event) => { event.preventDefault(); load({ search: query.trim(), page: 1 }); }}>
        <label htmlFor="user-search">Search by name or email</label>
        <input id="user-search" type="search" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} />
        <button type="submit">Search</button>
      </form>
      <p role="status" tabIndex={-1} ref={status}>{summary}</p>
      {toast && <Toast key={toast.key} onDone={() => setToast(null)}>{toast.message}</Toast>}
      {failed && (
        <>
          <p role="alert">The users could not be loaded.</p>
          <div className="cms-actions"><button type="button" onClick={() => loadAndFocus({ ...request })}>Try again</button></div>
        </>
      )}
      <ul className="cms-article-list">
        {result?.users.map((user) => <UserRow key={`${user.id}-${user.role}`} user={user} own={user.id === me.id} onChanged={changed} />)}
      </ul>
      {result?.pagination.totalPages > 1 && (
        <nav className="cms-actions" aria-label="User pages">
          <button type="button" disabled={request.page === 1} onClick={() => loadAndFocus({ ...request, page: request.page - 1 })}>Previous</button>
          <button type="button" disabled={request.page >= result.pagination.totalPages} onClick={() => loadAndFocus({ ...request, page: request.page + 1 })}>Next</button>
        </nav>
      )}
    </>
  );
}

// User accounts and their roles (T2.28, US-16). The API refuses everyone but Admins; this only
// spares an Editor a page that cannot work.
export default function Users() {
  const { user } = useAuth();
  return (
    <section>
      <h1>Users</h1>
      {user.role === "admin" ? <UserList me={user} /> : <p>Only Admins can manage users.</p>}
    </section>
  );
}
