import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthForm, { AuthField } from "../components/AuthForm";
import { registerUser } from "../lib/auth";
import { validateRegister } from "../lib/authValidation";

export default function Register() {
  const navigate = useNavigate();

  const [values, setValues] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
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
    if (loading) return;

    setError("");

    const validationErrors = validateRegister(values);
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) return;

    setLoading(true);

    try {
      await registerUser({
        name: values.name.trim(),
        email: values.email.trim().toLowerCase(),
        password: values.password,
      });

      navigate("/login", {
        replace: true,
        state: { registered: true },
      });
    } catch (err) {
      if (err.status === 409) {
        setError("This email address is already registered.");
      } else if (err.status === 400) {
        setError(err.message);
      } else {
        setError("Unable to create account. Please try again later.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthForm
      title="Create your account"
      subtitle="Become a reader of The KK Factor."
      onSubmit={handleSubmit}
      error={error}
      loading={loading}
      submitLabel="Create account"
      footer={
        <p>
          Already have an account?{" "}
          <Link to="/login">Log in</Link>
        </p>
      }
    >
      <AuthField
        id="name"
        label="Full name"
        value={values.name}
        onChange={updateField}
        error={errors.name}
        autoComplete="name"
      />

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
        hint="Minimum 8 characters."
        autoComplete="new-password"
      />

      <AuthField
        id="confirmPassword"
        label="Confirm password"
        type="password"
        value={values.confirmPassword}
        onChange={updateField}
        error={errors.confirmPassword}
        autoComplete="new-password"
      />
    </AuthForm>
  );
}