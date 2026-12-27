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

- `newsController.js` (T1.13): public, read-only news.
  - Lists published articles newest first, filtered by category slug and paginated.
  - Reads one published article; anything unpublished returns 404.
  - Lists categories in navigation order.

- `adminController.js` (T1.11):
  - Confirms privileged access for authenticated Admin and Editor users.
  - Works with authentication and reusable authorisation middleware.
  - Returns HTTP 200 after successful role verification.
- `externalNewsController.js` (T2.22):
  - Serves current Guardian headlines from the database, newest first, by category, without the body.
  - Serves one article with its body: the stored copy, or an older article fetched once from the provider within a daily limit.
- `radioController.js` (T2.01):
  - Searches the Radio Browser directory (HTTPS-playable stations only) and lists the Admin featured stations.
  - Sends a click to Radio Browser for a known station, at most once per station per day.
  - Lets an Admin add a featured station by its Radio Browser UUID, or remove one.
  - Relays HTTP-only stations over HTTPS (T2.03) and reads the current song title (T2.02).
- `cmsController.js` and `cmsWriteController.js` (T2.10): CMS article list, detail, create, edit, publish, unpublish and delete.
- `mediaController.js` (T2.12, T2.13): media upload, list, detail and delete.
- `userController.js` (T2.28): list accounts, change roles, suspend and delete, for Admins.
- `liveController.js` (T3.01): live stories and their updates, public reading and CMS writing.

Tracks and playlists (`musicRoutes.js`, T2.05), weather (`weatherRoutes.js`, T2.25) and markets (`marketRoutes.js`, T2.24) keep their handlers in the route files.
