import ThemeIcon from "./ThemeIcon";

// For signed-out readers. Signed-in readers have Appearance in the account menu.
export default function ThemeToggle({ theme, onChange }) {
  const dark = theme === "dark";
  const other = dark ? "light" : "dark";

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label="Dark mode"
      aria-pressed={dark}
      title={`Switch to ${other} mode`}
      onClick={() => onChange(other)}
    >
      <ThemeIcon name={other} />
    </button>
  );
}
