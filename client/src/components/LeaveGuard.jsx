import { useEffect, useRef } from "react";
import { useBlocker } from "react-router-dom";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// Asks before unsaved text is lost (T2.11, shared since T3.28). allow(pathname) names an address
// that may be opened without asking. Closing the question any way other than Leave keeps the page.
export default function LeaveGuard({ dirty, allow }) {
  const leaving = useRef(false);
  const stay = useRef(null);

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

  function leave() {
    leaving.current = true;
    blocker.proceed();
  }

  return (
    <AlertDialog open={blocker.state === "blocked"} onOpenChange={(open) => { if (!open) blocker.reset?.(); }}>
      {/* After leaving, the new screen takes the focus. */}
      <AlertDialogContent initialFocus={stay} finalFocus={() => !leaving.current}>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
          <AlertDialogDescription>Your unsaved changes will be lost.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel ref={stay}>Keep editing</AlertDialogCancel>
          <AlertDialogAction onClick={leave}>Leave</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
