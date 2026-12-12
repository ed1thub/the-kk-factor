import { useRef } from "react";
import { Link } from "react-router-dom";
import { categories } from "../data/categories";
import { useAuth } from "../context/AuthContext";

export default function Menu() {
  const dialogRef = useRef(null);
  const { user, loading } = useAuth();

  function openMenu() {
    dialogRef.current?.showModal();
  }

  function closeMenu() {
    dialogRef.current?.close();
  }

  return (
    <>
      <button
        className="menu-trigger"
        type="button"
        onClick={openMenu}
        aria-label="Open navigation menu"
        aria-haspopup="dialog"
      >
        <span className="hamburger" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span>MENU</span>
      </button>

      <dialog
        className="menu-dialog"
        ref={dialogRef}
        aria-labelledby="menu-title"
        onCancel={(event) => {
          event.preventDefault();
          closeMenu();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            closeMenu();
          }
        }}
      >
        <div className="menu-drawer">
          <div className="menu-heading">
            <span id="menu-title">THE KK FACTOR</span>

            <button
              className="menu-close"
              type="button"
              onClick={closeMenu}
              aria-label="Close navigation menu"
            >
              &times;
            </button>
          </div>

          <nav aria-label="Main navigation">
            <p className="menu-label">EXPLORE</p>

            <Link to="/" onClick={closeMenu}>Home</Link>

            <Link to="/breaking-news" onClick={closeMenu}>
              Breaking News
            </Link>

            <p className="menu-label">CATEGORIES</p>

            {categories.map((category) => (
              <Link
                key={category.slug}
                to={`/category/${category.slug}`}
                onClick={closeMenu}
              >
                {category.name}
              </Link>
            ))}

            <p className="menu-label">LISTEN</p>

            <Link to="/radio" onClick={closeMenu}>
              Live Radio
            </Link>

            <Link to="/music" onClick={closeMenu}>
              Music
            </Link>

            <p className="menu-label">ACCOUNT</p>

          {loading ? (
           <p role="status">Checking session...</p>
          ) : user ? (
             <p>Signed in as {user.name}</p>
          ) : (
           <>
            <Link to="/login" onClick={closeMenu}>
              Log in
            </Link>

            <Link to="/register" onClick={closeMenu}>
              Create account
            </Link>
            </>
          )}
          </nav>

          <p className="menu-footer">
            THE DIGITAL EDITION
          </p>
        </div>
      </dialog>
    </>
  );
}