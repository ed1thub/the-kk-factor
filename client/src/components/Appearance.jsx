import { useId, useState } from "react";
import ThemeIcon from "./ThemeIcon";

const OPTIONS = [["dark", "Dark"], ["light", "Light"]];

// A row of the account menu that expands to the two themes.
export default function Appearance({ theme, onChange }) {
  const [open, setOpen] = useState(false);
  const optionsId = useId();

  return (
    <>
      <button
        type="button"
        className="account-item"
        aria-expanded={open}
        aria-controls={optionsId}
        onClick={() => setOpen(!open)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3a9 9 0 0 0 0 18c1.4 0 2-.9 2-1.9 0-1.3-1-1.6-1-2.8 0-.9.7-1.6 1.7-1.6H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3Z" />
          <path d="M7.5 12h.01 M9.5 8h.01 M14.5 7.5h.01" strokeWidth="2.6" />
        </svg>
        Appearance
        <svg className="appearance-arrow" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m7 10 5 5 5-5" />
        </svg>
      </button>

      <div id={optionsId} className="appearance" data-open={open}>
        <div className="appearance-inner">
          <div className="appearance-options" role="group" aria-label="Appearance" data-theme-choice={theme}>
            {OPTIONS.map(([value, name]) => (
              <button
                key={value}
                type="button"
                className={`appearance-option appearance-${value}`}
                aria-label={name}
                aria-pressed={theme === value}
                onClick={() => onChange(value)}
              >
                <ThemeIcon name={value} />
                <span className="appearance-name" aria-hidden="true">{name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
