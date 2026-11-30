# Folder notes

Request handlers called by the route files.

## Implemented controllers

- `healthController.js`: API and database health status.
- `authController.js` (T1.08, T1.09):
  - User registration and bcrypt password hashing.
  - Login and credential verification.
  - JWT access and refresh token issuance.
  - Refresh token rotation.
  - Logout and server-side session revocation.
  - Current authenticated user profile.
  - Email and IP-based login throttling.

Authentication controllers work with shared middleware
and security utilities to validate requests, manage
authentication cookies and protect user sessions.

## Planned controllers

- `articleController.js` (T1.13).
