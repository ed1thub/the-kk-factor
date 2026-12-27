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
- Attempts are counted before the password is checked, so parallel
  requests cannot exceed the limit (T2.15).
- Unique index on key.
- TTL index on expiresAt for automatic expiry cleanup.
- Creation and update timestamps.

### Category.js (T1.13)

- Name and slug, both unique; slugs are lowercase letters, digits and hyphens.
- `sortOrder` sets the navigation order.

### Article.js (T1.13)

- The seven content fields agreed with the client (title, summary, content, image, category, author, publish date).
- Workflow fields: `status` (draft, scheduled, published or unpublished), `scheduledFor` and `isBreaking`.
- `publishedAt` is required when published; `scheduledFor` is required when scheduled.
- Indexes for category pages, latest news, the scheduler and breaking news.
- The public API returns only published articles, with the author's name only.

`ExternalArticle.js` (T2.22):

- Articles from The Guardian Open Platform: headline, trail text, byline, sanitised body, thumbnail link, link to the original and publication time.
- A TTL index on `expiresAt` deletes every item within 24 hours of retrieval, as the Open Platform terms require.

`Station.js` (T2.01):

- Featured radio stations an Admin picked, with the details copied from Radio Browser: name, https stream address (`streamUpgraded` when it was rewritten from http), homepage, https logo, country, tags, codec, bitrate, HLS flag and last-check result.
- `radioBrowserUuid` is unique; `featuredOrder` sets the order of the featured list.

`Media.js` (T2.12): uploaded images and audio. Holds the private blob name and file details, never a signed URL.

`Track.js` (T2.05): demo music tracks. Each needs an audio file from `Media` and a licence record.

`Playlist.js` (T2.05): a Reader's own playlists, as a list of tracks.

`UserChange.js` (T2.28): a record of each change an Admin makes to an account.

`LiveStory.js` and `LiveUpdate.js` (T3.01): a developing story, and the short updates posted to it.

Every model, implemented or planned, is specified in [docs/architecture/data-model.md](../../../docs/architecture/data-model.md) (T1.06). Each task builds the models it needs from there.
