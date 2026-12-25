import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import AuthForm, { AuthField } from "../components/AuthForm";
import { useAuth } from "../context/AuthContext";
import { validateLogin } from "../lib/authValidation";
import { suspensionEnd } from "../lib/users";

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, loading: sessionLoading } = useAuth();

  const [values, setValues] = useState({
    email: "",
    password: "",
  });

  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function updateField(event) {
    const { name, value } = event.target;

    setValues((previous) => ({
      ...previous,
      [name]: value,
    }));

    setErrors((previous) => ({
      ...previous,
      [name]: "",
    }));

    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (loading || sessionLoading) return;

    setError("");

    const validationErrors = validateLogin(values);
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) return;

    setLoading(true);

    try {
      await login({
        email: values.email.trim().toLowerCase(),
        password: values.password,
      });

      navigate("/", { replace: true });
    } catch (err) {
      if (err.status === 401) {
        setError("Invalid email or password.");
      } else if (err.suspendedUntil !== undefined) {
        const end = err.suspendedUntil ? ` ${suspensionEnd(err.suspendedUntil)}` : "";
        setError(`This account is suspended${end}. Contact The KK Factor if you think this is a mistake.`);
      } else if (err.status === 429) {
        const minutes = Math.ceil(err.retryAfter / 60);

        setError(
          minutes > 0
            ? `Too many login attempts. Try again in ${minutes} minute(s).`
            : "Too many login attempts. Please try again later."
        );
      } else if (err.status === 400) {
        setError("Invalid login details.");
      } else {
        setError("Unable to log in. Please try again later.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthForm
      title="Welcome back"
      subtitle="Log in to your KK Factor account."
      onSubmit={handleSubmit}
      error={error}
      loading={loading || sessionLoading}
      submitLabel="Log in"
      footer={
        <p>
          New to The KK Factor?{" "}
          <Link to="/register">Create an account</Link>
        </p>
      }
    >
      {location.state?.registered && (
        <p className="auth-success" role="status">
          Account created successfully. You can now log in.
        </p>
      )}

      <AuthField
        id="email"
        label="Email address"
        type="email"
        value={values.email}
        onChange={updateField}
        error={errors.email}
        autoComplete="email"
      />

      <AuthField
        id="password"
        label="Password"
        type="password"
        value={values.password}
        onChange={updateField}
        error={errors.password}
        autoComplete="current-password"
      />
    </AuthForm>
  );
}