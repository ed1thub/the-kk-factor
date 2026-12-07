const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function passwordBytes(password) {
  return new TextEncoder().encode(password).length;
}

export function validateLogin(values) {
  const errors = {};
  const email = values.email.trim();

  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    errors.email = "Enter a valid email address.";
  }

  if (!values.password) {
    errors.password = "Enter your password.";
  } else if (passwordBytes(values.password) > 72) {
    errors.password = "Password must not exceed 72 bytes.";
  }

  return errors;
}

export function validateRegister(values) {
  const errors = validateLogin(values);
  const name = values.name.trim();

  if (name.length < 2 || name.length > 100) {
    errors.name = "Name must be between 2 and 100 characters.";
  }

  if (Array.from(values.password).length < 8) {
    errors.password = "Password must contain at least 8 characters.";
  }

  if (values.password !== values.confirmPassword) {
    errors.confirmPassword = "Passwords do not match.";
  }

  return errors;
}