import "../auth.css";

export default function AuthForm({
  title,
  subtitle,
  children,
  onSubmit,
  error,
  loading,
  submitLabel,
  footer,
}) {
  return (
    <section className="auth-page">
      <div className="auth-card">
        <p className="auth-edition">THE DIGITAL EDITION</p>

        <h1>{title}</h1>
        <p className="auth-subtitle">{subtitle}</p>

        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}

        <form
          className="auth-form"
          onSubmit={onSubmit}
          noValidate
          aria-busy={loading}
        >
          {children}

          <button
            className="auth-submit"
            type="submit"
            disabled={loading}
          >
            {loading ? "Please wait..." : submitLabel}
          </button>
        </form>

        <div className="auth-footer">
          {footer}
        </div>
      </div>
    </section>
  );
}

export function AuthField({
  id,
  label,
  type = "text",
  value,
  onChange,
  error,
  hint,
  autoComplete,
}) {
  const describedBy = [
    hint ? `${id}-hint` : null,
    error ? `${id}-error` : null,
  ].filter(Boolean).join(" ");

  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>

      <input
        id={id}
        name={id}
        type={type}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy || undefined}
        required
      />

      {hint && (
        <small id={`${id}-hint`} className="auth-hint">
          {hint}
        </small>
      )}

      {error && (
        <small id={`${id}-error`} className="auth-field-error">
          {error}
        </small>
      )}
    </div>
  );
}