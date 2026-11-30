# API Documentation

The OpenAPI 3.0.3 specification is available in
[openapi.yaml](./openapi.yaml).

This specification defines the Sprint 1 API contract
for The KK Factor online news portal (T1.22).

## API coverage

- API and database health check
- User registration and login
- Logout and token refresh
- Current authenticated user
- Admin and Editor role-protected access
- News articles and categories
- Article pagination and category filtering
- Request and response schemas
- HTTP status codes and error responses
- JWT cookie-based authentication

## Implementation status

| Endpoint | Task | Status |
| --- | --- | --- |
| GET /api/health | API scaffold | Implemented |
| POST /api/auth/register | T1.08 | Implemented |
| POST /api/auth/login | T1.08, T1.09 | Implemented |
| POST /api/auth/refresh | T1.09 | Implemented |
| POST /api/auth/logout | T1.09 | Implemented |
| GET /api/auth/me | T1.09 | Implemented |
| GET /api/admin/access | T1.11 | Planned |
| GET /api/articles | T1.13 | Implemented |
| GET /api/articles/{id} | T1.13 | Implemented |
| GET /api/categories | T1.13 | Implemented |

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
- Previously issued access tokens may remain valid until expiry.
- Independent email and IP-based login throttling.
- Five failed login attempts per email address trigger a 15-minute cooldown.
- Twenty failed login attempts per IP address trigger a 15-minute cooldown.
- HTTP 429 responses include a Retry-After header.
- Origin validation for authentication POST endpoints.
- MongoDB TTL indexes for expired sessions and login counters.

### Known limitation

Counter updates are atomic, but simultaneous login requests
admitted before the threshold is reached may exceed the
configured failure limits. Subsequent requests are blocked
once the cooldown is activated.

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

Azure trusted proxy configuration and secure cookie behaviour
must be verified on the staging environment after deployment.

Production deployment configuration remains subject to
Azure verification and team security review.

## Viewing the documentation

Open Swagger Editor at https://editor.swagger.io/
and load the contents of openapi.yaml.

Authentication POST requests require an allowed Origin
header. Authenticated requests must include the relevant
authentication cookies.