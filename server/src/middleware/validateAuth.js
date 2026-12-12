// The domain is one or more dot-separated labels that cannot themselves contain a dot, so the
// pattern has only one way to match and cannot backtrack polynomially (CodeQL js/polynomial-redos).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/

function isValidBody(body, allowedFields) {
  return (
    body !== null &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    Object.keys(body).every((key) => allowedFields.includes(key))
  )
}

function isValidEmail(email) {
  return (
    typeof email === 'string' &&
    email.trim().length <= 254 &&
    EMAIL_PATTERN.test(email.trim())
  )
}

function isValidPassword(password, minLength = 1) {
  return (
    typeof password === 'string' &&
    Array.from(password).length >= minLength &&
    Buffer.byteLength(password, 'utf8') <= 72
  )
}

// Validate registration input.
function validateRegister(req, res, next) {
  if (!isValidBody(req.body, ['name', 'email', 'password'])) {
    return res.status(400).json({
      error: 'Invalid registration data',
    })
  }

  const { name, email, password } = req.body

  if (
    typeof name !== 'string' ||
    name.trim().length < 2 ||
    name.trim().length > 100
  ) {
    return res.status(400).json({
      error: 'Name must be between 2 and 100 characters',
    })
  }

  if (!isValidEmail(email)) {
    return res.status(400).json({
      error: 'Invalid email address',
    })
  }

  if (!isValidPassword(password, 8)) {
    return res.status(400).json({
      error: 'Password must contain at least 8 characters and no more than 72 bytes',
    })
  }

  req.body = {
    name: name.trim(),
    email: email.trim().toLowerCase(),
    password,
  }

  next()
}

// Validate login input.
function validateLogin(req, res, next) {
  if (!isValidBody(req.body, ['email', 'password'])) {
    return res.status(400).json({
      error: 'Invalid login data',
    })
  }

  const { email, password } = req.body

  if (!isValidEmail(email) || !isValidPassword(password)) {
    return res.status(400).json({
      error: 'Invalid login data',
    })
  }

  req.body = {
    email: email.trim().toLowerCase(),
    password,
  }

  next()
}

module.exports = { validateRegister, validateLogin }
