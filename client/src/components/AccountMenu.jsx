import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Appearance from "./Appearance";
import { initials } from "../lib/initials";

// Avatar button with a disclosure panel (not an ARIA menu: it holds a link and a button, read in order).
export default function AccountMenu({ theme, onThemeChange }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const panelId = useId();
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  // The panel is open only on the page it was opened on, so any route change closes it.
  const [openOn, setOpenOn] = useState(null);
  const open = openOn === location.key;
  // A new key on each opening, so Appearance always starts closed.
  const [visit, setVisit] = useState(0);
  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!open) return undefined;

    function onPointerDown(event) {
      if (!wrapRef.current?.contains(event.target)) setOpenOn(null);
    }
    function onKeyDown(event) {
      if (event.key !== "Escape") return;
      setOpenOn(null);
      buttonRef.current?.focus();
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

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

  const letters = initials(user.name);
  const role = user.role ? user.role[0].toUpperCase() + user.role.slice(1) : "";

  return (
    <div className="account" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className="account-avatar"
        // Starts with the letters on screen, so voice control finds the button by what it shows (WCAG 2.5.3).
        aria-label={`${letters}, account menu for ${user.name}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          // An old failed-logout message should not greet the next visit.
          if (!open) {
            setLogoutError("");
            setVisit(visit + 1);
          }
          setOpenOn(open ? null : location.key);
        }}
      >
        {letters}
      </button>

      <div id={panelId} className="account-panel" hidden={!open}>
        <div className="account-id">
          <span className="account-avatar account-avatar-large" aria-hidden="true">{letters}</span>
          <div className="account-who">
            <strong>{user.name}</strong>
            <span>{user.email} · {role}</span>
          </div>
        </div>

        <hr className="account-rule" />
        <Appearance key={visit} theme={theme} onChange={onThemeChange} />

        {["admin", "editor"].includes(user.role) && (
          <>
            <hr className="account-rule" />
            <Link className="account-item" to="/admin">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
              </svg>
              Content manager <span className="account-hint">(CMS)</span>
            </Link>
          </>
        )}

        <hr className="account-rule" />
        <button type="button" className="account-item" onClick={handleLogout} disabled={loggingOut}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
            <path d="M10 17l5-5-5-5" />
            <path d="M15 12H3" />
          </svg>
          {loggingOut ? "Logging out..." : "Log out"}
        </button>

        {logoutError && (
          <p className="account-error" role="alert">
            {logoutError}
          </p>
        )}
      </div>
    </div>
  );
}
