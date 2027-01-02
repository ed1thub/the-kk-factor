# API Documentation

The OpenAPI 3.0.3 specification is available in
[openapi.yaml](./openapi.yaml).

This specification defines the API contract for The KK Factor online news
portal (T1.22), extended as later endpoints are implemented.

## API coverage

- API and database health check
- User registration and login
- Logout and token refresh
- Current authenticated user
- Admin and Editor role-protected access
- News articles and categories
- Article pagination, category filtering and the breaking news filter
- Request and response schemas
- HTTP status codes and error responses
- JWT cookie-based authentication
- Protected media upload, listing, retrieval and deletion with temporary signed URLs (T2.12, T2.13)
- CMS article management (T2.10)
- Tracks and playlists (T2.05)
- Radio stations, stream proxy and now-playing titles (T2.01, T2.03, T2.02)
- External news (T2.22), weather (T2.25) and market figures (T2.24)
- User accounts, roles and suspension (T2.28)
- Live stories and updates (T3.01)
- Real-time events over Socket.IO (T3.05), in the contract under `/socket.io`

## Implementation status

| Endpoint | Task | Status |
| --- | --- | --- |
| GET /api/health | API scaffold | Implemented |
| POST /api/auth/register | T1.08 | Implemented |
| POST /api/auth/login | T1.08, T1.09 | Implemented |
| POST /api/auth/refresh | T1.09 | Implemented |
| POST /api/auth/logout | T1.09 | Implemented |
| GET /api/auth/me | T1.09 | Implemented |
| GET /api/admin/access | T1.11 | Implemented |
| GET /api/articles | T1.13 (`breaking=true` filter and `isBreaking` field added in T1.21; `q` and `days` search added in T2.14) | Implemented |
| GET /api/articles/{id} | T1.13 | Implemented |
| GET /api/categories | T1.13 | Implemented |
| GET /api/external-news, GET /api/external-news/article | T2.22 (`q` and `days` search added in T2.14) | Implemented |
| GET /api/radio/stations, GET /api/radio/stations/featured, POST /api/radio/stations/{id}/click | T2.01 | Implemented |
| GET /api/admin/summary (figures for the CMS dashboard) | T3.29 | Implemented (Admin/Editor); account figures and account changes for Admins only |
| POST /api/admin/radio/stations, DELETE /api/admin/radio/stations/{id} (Admin only) | T2.01 | Implemented |
| GET /api/radio/stream/{id} (HTTPS stream proxy) | T2.03 | Implemented |
| GET /api/radio/stations/{id}/now-playing | T2.02 | Implemented |
| GET, POST /api/admin/articles; GET, PATCH /api/admin/articles/{id}; POST .../publish | T2.10 | Implemented (Admin/Editor) |
| POST /api/admin/articles/{id}/unpublish, DELETE /api/admin/articles/{id} | T2.10 | Implemented (Admin only) |
| GET /api/admin/users; PATCH, DELETE /api/admin/users/{id}; PUT, DELETE .../suspension | T2.28 | Implemented (Admin only) |
| GET /api/tracks, GET /api/tracks/{id} | T2.05 | Implemented (public) |
| POST /api/tracks, PATCH and DELETE /api/tracks/{id} | T2.05 | Implemented (Admin only) |
| GET, POST /api/playlists; GET, PATCH, DELETE /api/playlists/{id} | T2.05 | Implemented (Reader only, own playlists); used by the music page (T2.08) |
| GET /api/weather | T2.25 | Implemented |
| GET /api/markets | T2.24 | Implemented |
| GET /api/live-stories, GET /api/live-stories/{id}, GET .../updates | T3.01 | Implemented (public) |
| POST /api/admin/live-stories; PATCH /api/admin/live-stories/{id}; POST .../updates | T3.01 | Implemented (Admin/Editor) |
| /api/socket.io (events breaking-news, live-update, live-story) | T3.05 | Implemented (public, listen only) |
| POST /api/media | T2.12 | Implemented (Admin/Editor) |
| GET /api/media | T2.12 | Implemented (Admin/Editor) |
| GET /api/media/{id} | T2.12 | Implemented (Admin/Editor) |
| DELETE /api/media/{id} | T2.13 | Implemented (Admin/Editor); 409 while an article or track uses the file |

## Media (T2.12)

See [media-setup.md](./media-setup.md) for local Azurite, upload validation, signed URL expiry, staging configuration and integration testing. Storage defaults to disabled. Uploads and deletions require an allowlisted Origin and all four operations require an active Admin/Editor session. Deletion (T2.13) refuses files used by an article or track. Checked on Azure staging on 13/12/2026 ([T2.12 evidence](../../docs/test-evidence/sprint-2/t2.12-media-staging.md)).

## Authentication and security (T1.09)

- Separate JWT access and refresh signing secrets.
- Access tokens expire after 15 minutes.
- Refresh tokens expire after 7 days.
- HttpOnly cookies with SameSite=Lax.
- Secure cookies enabled in production.
- Refresh token rotation and server-side session revocation.
- Signed, stable session identifiers preserved during token rotation.
- SHA-256 hashed refresh tokens stored in MongoDB.
- Logout revokes the identified session even when refresh token
  rotation occurs concurrently.
- Access tokens are rejected once their session is revoked or expired, so logout
  ends access immediately (PR #69, issue #67).
- Independent email and IP-based login throttling.
- Five failed login attempts per email address trigger a 15-minute cooldown.
- Twenty failed login attempts per IP address trigger a 15-minute cooldown.
- HTTP 429 responses include a Retry-After header.
- Origin validation for authentication POST endpoints.
- MongoDB TTL indexes for expired sessions and login counters.

## Hardening (T2.15)

- Login attempts are counted atomically before the password is checked, so parallel requests get at most five password checks per email address.
- Refresh token reuse ends the session (30-second grace for two tabs); a session ends seven days after login.
- Per-IP rate limits (`src/middleware/rateLimit.js`): 3,000 requests a minute on every route, 60 registrations an hour, 30 radio searches, 30 radio stream starts, 30 now-playing requests, 30 weather requests with a location and 30 Guardian article requests a minute, each counted separately. IPv6 addresses count per /64 network; an unreadable address gets 400. 429 with `Retry-After` (`TooManyRequests` in the contract).
- Helmet headers with `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` on the JSON API. The site's own headers are in `client/public/staticwebapp.config.json` (see `docs/staging.md` Section 3).
- `/api/health` returns the deployed short commit, so the deploy smoke test waits for the new release.

## Role-based access control (T1.11)

- Reusable server-side authorisation middleware.
- Supported roles: Admin, Editor and Reader.
- Authentication runs before authorisation.
- User permissions are determined by the current MongoDB role.
- Client-supplied role information is not trusted.
- Unauthenticated requests return HTTP 401.
- Authenticated users without sufficient permissions return HTTP 403.
- Invalid, expired and manipulated JWTs are rejected.
- Database role changes take effect on subsequent protected requests.

### Protected endpoint

| Endpoint | Admin | Editor | Reader | Unauthenticated |
| --- | --- | --- | --- | --- |
| GET /api/admin/access | 200 | 200 | 403 | 401 |

The same middleware protects the CMS, media, track and featured
station endpoints. An Admin changes roles with `PATCH /api/admin/users/{id}` (T2.28).

## API environments

- Local: http://localhost:4000/api
- Staging: https://blue-plant-05f65f500.4.azurestaticapps.net/api

## Testing

Run the automated backend tests from the repository root:

```bash
npm run test -w server -- --runInBand
```

T1.09 local verification includes:

- 72 passing automated tests across six test suites.
- Manual authentication and API security testing.
- Independent MongoDB email and IP throttling verification.
- Simultaneous login request testing.
- Refresh-before-logout and logout-before-refresh verification.
- Five successful concurrent logout and refresh HTTP test rounds.
- Zero lint warnings and errors.

### T1.09 trusted proxy follow-up

Staging diagnostics in PR #39 confirmed that the original one-hop
proxy configuration selected the Static Web Apps address with a
changing source port instead of the real client address.

The permanent correction includes:

- Two trusted proxy hops in production.
- Forwarded-header trust disabled in local development.
- A reusable getClientIp helper in src/utils/clientIp.js.
- IP validation using Node.js net.isIP.
- IPv4 and IPv6 normalisation before login counter hashing.
- Rejection of invalid selected addresses with HTTP 400.
- Removal of temporary diagnostic middleware and tests.

Local verification on 04/12/2026:

- 29 client IP normalisation and proxy selection tests passed.
- 20 login throttling tests passed, including four new regressions.
- 183 automated tests passed across 12 test suites.
- All 10 native MongoDB integration cases passed.
- The twenty-first failed login returned HTTP 429 despite changing
  forwarded source ports and distinct email addresses.
- Zero lint warnings and errors.
- Production build and dependency audits passed.

Merged in PR #41 and deployed to staging on 05/12/2026; the ST06 staging retest passed on 05/12/2026 (see the [T1.27 security test summary](../../docs/test-evidence/sprint-1/t1.27-security-summary.md)).

See [trusted proxy test evidence](../../docs/test-evidence/sprint-1/t1.09-trusted-proxy.md).

### T1.11 local verification

- 18 dedicated automated RBAC tests passed.
- 144 automated regression tests passed with one opt-in
  integration test skipped during the default test run.
- Admin and Editor access returned HTTP 200.
- Reader access returned HTTP 403.
- Unauthenticated access returned HTTP 401.
- A manipulated JWT role claim returned HTTP 401.
- Admin-to-Reader demotion returned HTTP 403 using the
  same previously issued access token.
- Real MongoDB 8.0.38 and HTTP endpoint testing passed.
- Temporary synthetic test accounts were removed.
- Zero lint warnings and errors.
- 145 automated tests passed across ten test suites
  with RUN_AUTH_INTEGRATION=1 enabled.
- All three native MongoDB authentication integration
  test cases passed (TC-03-01, TC-03-02 and TC-03-04).
- Frontend production build completed successfully.
- Zero skipped or failed tests in the integration-enabled run.

Staging RBAC verification passed on 02/12/2026 (Reader 403,
unauthenticated 401, Admin and Editor 200); see
[US-03 test evidence](../../docs/test-evidence/sprint-1/us-03.md).

## Viewing the documentation

Open Swagger Editor at https://editor.swagger.io/
and load the contents of openapi.yaml.

Authentication POST requests require an allowed Origin
header. Authenticated requests must include the relevant
authentication cookies.