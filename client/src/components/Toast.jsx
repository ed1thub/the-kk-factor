// Short pop-up that confirms a finished action in the CMS (T2.27). Give it a new key for each
// message. It is hidden from screen readers because the page's status line says the same thing,
// and that line stays after the pop-up has gone.
export default function Toast({ children, onDone }) {
  return (
    <div className="cms-toast" aria-hidden="true" onAnimationEnd={onDone}>
      <svg viewBox="0 0 20 20" width="20" height="20"><circle cx="10" cy="10" r="10" /><path d="M5.5 10.5l3 3 6-6.5" /></svg>
      <span>{children}</span>
    </div>
  );
}
