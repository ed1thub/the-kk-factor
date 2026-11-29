import { useRef } from "react";

export default function Menu() {
  const dialogRef = useRef(null);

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
              autoFocus
            >
              ×
            </button>
          </div>

          <nav aria-label="Main navigation">
            <p className="menu-label">EXPLORE</p>

            <a href="/" onClick={closeMenu}>Home</a>
            <a href="/#latest" onClick={closeMenu}>Latest News</a>
            <a href="/#radio" onClick={closeMenu}>Radio</a>
            <a href="/#music" onClick={closeMenu}>Music</a>

            <p className="menu-label">ACCOUNT</p>

            <a href="/login" onClick={closeMenu}>Log in</a>
            <a href="/register" onClick={closeMenu}>Create account</a>
          </nav>

          <p className="menu-footer">THE DIGITAL EDITION</p>
        </div>
      </dialog>
    </>
  );
}