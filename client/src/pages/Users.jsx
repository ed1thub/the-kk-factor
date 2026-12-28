import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import Toast from "../components/Toast";
import { useAuth } from "../context/AuthContext";
import {
  MAX_DAYS, ROLES, changeRole, daysLeft, deleteUser, liftSuspension, listUsers, suspendUser, suspensionEnd,
} from "../lib/users";

const TABS = Object.keys(ROLES);
const WARNINGS = {
  reader: "They will lose access to the CMS at once.",
  editor: "Editors can write and publish articles and upload media.",
  admin: "Admins can change every account, including yours.",
};

function SuspendForm({ user, saving, onCancel, onSubmit, onLift, onInvalid }) {
  const [timed, setTimed] = useState(Boolean(user.suspendedUntil));
  // The days that are left, so an Admin can add to them or take some away.
  const [days, setDays] = useState(user.suspendedUntil ? daysLeft(user.suspendedUntil) : 7);
  const step = (by) => setDays((current) => Math.min(MAX_DAYS, Math.max(1, (Number(current) || 0) + by)));

  function submit(event) {
    event.preventDefault();
    const count = Number(days);
    if (timed && !(Number.isInteger(count) && count >= 1 && count <= MAX_DAYS)) {
      return onInvalid(`Enter a whole number of days, 1 to ${MAX_DAYS}.`);
    }
    return onSubmit(timed ? count : null);
  }

  return (
    <form noValidate onSubmit={submit}>
      <p>{user.name} will be logged out at once and cannot log in until the suspension ends.</p>
      <label className="cms-choice">
        <input type="radio" name={`suspend-${user.id}`} checked={!timed} onChange={() => setTimed(false)} />
        Indefinitely
      </label>
      <label className="cms-choice">
        <input type="radio" name={`suspend-${user.id}`} checked={timed} onChange={() => setTimed(true)} />
        For a number of days
      </label>
      {timed && (
        <div className="cms-days cms-actions">
          <button type="button" aria-label="Remove a day" disabled={Number(days) <= 1} onClick={() => step(-1)}>&minus;</button>
          <label>
            Days
            <input type="number" inputMode="numeric" min="1" max={MAX_DAYS} value={days} onChange={(event) => setDays(event.target.value)} />
          </label>
          <button type="button" aria-label="Add a day" disabled={Number(days) >= MAX_DAYS} onClick={() => step(1)}>+</button>
        </div>
      )}
      <div className="cms-actions">
        <button type="button" aria-disabled={saving} onClick={onCancel}>Cancel</button>
        {user.suspended && <button type="button" aria-disabled={saving} onClick={onLift}>Lift suspension</button>}
        <button type="submit" className="cms-primary" aria-disabled={saving}>{user.suspended ? "Save" : "Suspend"}</button>
      </div>
    </form>
  );
}

// onDone(message, user): user is the changed account, or null when it left this tab.
function UserRow({ user, own, onDone }) {
  const [role, setRole] = useState(user.role);
  const [panel, setPanel] = useState(""); // "role", "suspend" or "delete"
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const opener = useRef(null);

  function open(name, event) {
    opener.current = event.currentTarget;
    opener.current.focus(); // Safari does not focus a clicked button, and Escape needs the focus in this row.
    setRole(user.role);
    setError("");
    setPanel(name);
  }

  function chooseRole(event) {
    open(event.target.value === user.role ? "" : "role", event);
    setRole(event.target.value);
  }

  function cancel() {
    if (saving) return;
    setRole(user.role);
    setError("");
    setPanel("");
    opener.current.focus();
  }

  async function run(action, done) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const changed = await action();
      setPanel("");
      done(changed);
    } catch (failure) {
      setError(failure.message);
    }
    setSaving(false);
  }

  const saveRole = () => run(() => changeRole(user.id, role), () => {
    // The whole CMS depends on the signed-in role, so it starts again with the new one.
    if (own) window.location.reload();
    else onDone(`${user.name} is now ${role === "reader" ? "a" : "an"} ${ROLES[role]}`, null);
  });
  const suspend = (days) => run(() => suspendUser(user.id, days), (changed) =>
    onDone(`${user.name} is suspended ${suspensionEnd(changed.suspendedUntil)}`, changed));
  const lift = () => run(() => liftSuspension(user.id), (changed) => onDone(`${user.name} is no longer suspended`, changed));
  const remove = () => run(() => deleteUser(user.id), () => onDone(`${user.name} was deleted`, null));

  const title = {
    role: `Change ${user.name} from ${ROLES[user.role]} to ${ROLES[role]}?`,
    suspend: `Suspend ${user.name}`,
    delete: `Delete ${user.name} permanently?`,
  }[panel];

  return (
    <li className="cms-user" onKeyDown={(event) => { if (panel && event.key === "Escape") cancel(); }}>
      <div>
        <h2>{user.name}{own && " (you)"}</h2>
        <p>{user.email}</p>
        {user.suspended && <p className="cms-suspended">Suspended {suspensionEnd(user.suspendedUntil)}</p>}
      </div>
      <div className="cms-user-controls cms-actions">
        <label>
          Role<span className="visually-hidden"> of {user.name}</span>
          <select value={role} disabled={saving} onChange={chooseRole}>
            {Object.entries(ROLES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
        {!own && (
          <>
            <button type="button" aria-expanded={panel === "suspend"} disabled={saving} onClick={(event) => open("suspend", event)}>
              {user.suspended ? <>Change suspension<span className="visually-hidden"> of {user.name}</span></> : <>Suspend<span className="visually-hidden"> {user.name}</span></>}
            </button>
            <button type="button" className="cms-delete" aria-expanded={panel === "delete"} disabled={saving} onClick={(event) => open("delete", event)}>
              Delete<span className="visually-hidden"> {user.name}</span>
            </button>
          </>
        )}
      </div>
      {panel && (
        <div className="cms-user-confirm" role="group" aria-label={title}>
          {error && <p role="alert" className="cms-media-error">{error}</p>}
          {panel === "suspend" && (
            <SuspendForm user={user} saving={saving} onCancel={cancel} onSubmit={suspend} onLift={lift} onInvalid={setError} />
          )}
          {panel === "role" && (
            <>
              <p>{title} {own ? "This is your own account: you will lose Admin access at once." : WARNINGS[role]}</p>
              <div className="cms-actions">
                <button type="button" aria-disabled={saving} onClick={cancel}>Cancel</button>
                <button type="button" className="cms-primary" aria-disabled={saving} onClick={saveRole}>{saving ? "Saving..." : "Change role"}</button>
              </div>
            </>
          )}
          {panel === "delete" && (
            <>
              <p>{title} This cannot be undone. The account and its playlists are removed. Articles and uploads stay on the site.</p>
              <div className="cms-actions">
                <button type="button" aria-disabled={saving} onClick={cancel}>Cancel</button>
                <button type="button" className="cms-danger" aria-disabled={saving} onClick={remove}>{saving ? "Deleting..." : "Delete permanently"}</button>
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function UserList({ me }) {
  const [query, setQuery] = useState("");
  // A new object, even with the same values, loads the list again.
  const { reload: reloadMenu } = useOutletContext(); // the menu shows the number of accounts
  const [request, setRequest] = useState({ role: TABS[0], search: "", page: 1 });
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

  function load(next, message = "") {
    setResult(null);
    setFailed(false);
    setDone(message);
    setRequest(next);
  }

  // The button that was pressed disappears, so focus moves to the status line.
  function loadAndFocus(next) {
    load(next);
    status.current.focus();
  }

  function changed(message, user) {
    reloadMenu();
    if (user) {
      setResult((current) => ({ ...current, users: current.users.map((item) => (item.id === user.id ? user : item)) }));
      setDone(message);
    } else {
      // The account left this tab. If it was the last one on this page, go back a page.
      const page = result.users.length === 1 ? Math.max(1, request.page - 1) : request.page;
      load({ ...request, page }, message);
    }
    setToast({ key: Date.now(), message });
    status.current.focus();
  }

  function onTabKeyDown(event) {
    const at = TABS.indexOf(request.role);
    const next = {
      ArrowRight: (at + 1) % TABS.length,
      ArrowLeft: (at + TABS.length - 1) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    load({ ...request, role: TABS[next], page: 1 });
    event.currentTarget.children[next].focus();
  }

  let summary = "Loading users...";
  if (failed) summary = "";
  else if (done) summary = done;
  else if (result) {
    const { total, totalPages } = result.pagination;
    summary = `${total} ${request.role}${total === 1 ? "" : "s"}`;
    if (request.search) summary += ` matching "${request.search}"`;
    if (totalPages > 1) summary += `, page ${request.page} of ${totalPages}`;
  }

  return (
    <>
      <form role="search" className="cms-search" onSubmit={(event) => { event.preventDefault(); load({ ...request, search: query.trim(), page: 1 }); }}>
        <label htmlFor="user-search">Search by name or email</label>
        <input id="user-search" type="search" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} />
        <button type="submit">Search</button>
      </form>
      <div className="cms-tabs" role="tablist" aria-label="Role" onKeyDown={onTabKeyDown}>
        {TABS.map((role) => (
          <button
            key={role}
            type="button"
            role="tab"
            id={`users-tab-${role}`}
            aria-selected={role === request.role}
            aria-controls="users-tabpanel"
            tabIndex={role === request.role ? 0 : -1}
            onClick={() => load({ ...request, role, page: 1 })}
          >
            {ROLES[role]}
          </button>
        ))}
      </div>
      <p role="status" tabIndex={-1} ref={status}>{summary}</p>
      {toast && <Toast key={toast.key} onDone={() => setToast(null)}>{toast.message}</Toast>}
      {failed && (
        <>
          <p role="alert">The users could not be loaded.</p>
          <div className="cms-actions"><button type="button" onClick={() => loadAndFocus({ ...request })}>Try again</button></div>
        </>
      )}
      <div role="tabpanel" id="users-tabpanel" aria-labelledby={`users-tab-${request.role}`}>
        <ul className="cms-article-list">
          {result?.users.map((user) => <UserRow key={user.id} user={user} own={user.id === me.id} onDone={changed} />)}
        </ul>
      </div>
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
