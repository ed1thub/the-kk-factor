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
- Refresh tokens have a seven-day lifetime.
- Unique index on tokenHash.
- TTL index on expiresAt for automatic expiry cleanup.
- Creation and update timestamps.

### LoginAttempt.js (T1.09)

- Tracks failed login attempts independently by email and IP.
- Stores HMAC-SHA-256 counter identifiers.
- Five failed attempts trigger a 15-minute cooldown.
- Supports atomic counter updates.
- Unique index on key.
- TTL index on expiresAt for automatic expiry cleanup.
- Creation and update timestamps.

## Planned models

- `Category.js` (T1.13).
- `Article.js` (T1.13).

The planned models follow the data model designed in T1.06.
