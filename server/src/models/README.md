# Folder notes

Mongoose schemas for The KK Factor API.

## Implemented models

### User.js (T1.08)

- Unique and normalised email address.
- Passwords hashed using bcrypt with 12 salt rounds.
- Admin, Editor and Reader roles.
- Public registration always creates Reader accounts.
- Public user responses exclude password hashes.

### RefreshSession.js (T1.09)

- References the associated User document.
- Stores SHA-256 refresh token hashes instead of raw tokens.
- Supports refresh token rotation and session revocation.
- Uses the MongoDB document ID as a stable session identifier.
- The signed refresh token contains the session identifier in its sid claim.
- Token rotation updates the stored token hash while preserving
  the session identifier.
- Logout revokes the session using its identifier and associated
  user ID, preventing further refreshes during concurrent rotation.
- Refresh tokens have a seven-day lifetime.
- Unique index on tokenHash.
- TTL index on expiresAt for automatic expiry cleanup.
- Creation and update timestamps.

### LoginAttempt.js (T1.09)

- Tracks failed login attempts independently by email and IP.
- Stores HMAC-SHA-256 counter identifiers.
- Five failed attempts per email address trigger a 15-minute cooldown.
- Twenty failed attempts per IP address trigger a 15-minute cooldown.
- Supports atomic counter updates.
- Simultaneous requests admitted before the threshold is reached
  may exceed the configured failure limits.
- Unique index on key.
- TTL index on expiresAt for automatic expiry cleanup.
- Creation and update timestamps.

## Planned models

- `Category.js` (T1.13).
- `Article.js` (T1.13).

Every model, implemented or planned, is specified in [docs/architecture/data-model.md](../../../docs/architecture/data-model.md) (T1.06). Each task builds the models it needs from there.
