import { useEffect, useRef } from "react";
import { useBlocker } from "react-router-dom";

// The dialog is the browser's own, so Escape and keyboard focus already work; closing it any way
// other than Leave keeps the reader on the page.
function LeaveDialog({ blocker }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return (
    <dialog ref={dialog} className="cms-dialog" aria-labelledby="leave-title" onClose={() => blocker.reset()}>
      <h2 id="leave-title">Leave without saving?</h2>
      <p>Your unsaved changes will be lost.</p>
      <div className="cms-actions">
        <button type="button" onClick={() => dialog.current.close()}>Keep editing</button>
        <button type="button" onClick={() => blocker.proceed()}>Leave</button>
      </div>
    </dialog>
  );
}

// Asks before unsaved text is lost (T2.11, shared since T3.28). allow(pathname) names an address
// that may be opened without asking.
export default function LeaveGuard({ dirty, allow }) {
  // Reload and closing the tab: only the browser can ask here.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty
    && nextLocation.pathname !== currentLocation.pathname
    && !allow?.(nextLocation.pathname));

  return blocker.state === "blocked" && <LeaveDialog blocker={blocker} />;
}
