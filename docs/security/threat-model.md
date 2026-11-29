# T1.23 — STRIDE threat model and security test cases

**Project:** The KK Factor | **Sprint:** 1 | **Story:** US-02 / US-03  
**Owner:** Anas Delowar (MIT240837)  
**Status:** Proposed controls and planned tests; pending peer review and execution.

## 1. Scope and architecture

This assessment covers authentication, role-based access and the Sprint 1 REST API. The React client runs on Azure Static Web Apps and forwards same-site `/api` requests to the Express API on Azure App Service. The API accesses MongoDB Atlas through Mongoose. Authentication uses bcrypt and planned JWT access and refresh cookies. Public news browsing requires no login. CMS writes, media uploads and live streaming are outside the current test scope.

Trust boundaries: browser to Azure public entry point (HTTPS); Static Web Apps to linked App Service; API to Atlas (restricted network access and database credentials); GitHub CI/CD to Azure (deployment identity). Assets include credentials, password hashes, signing keys, refresh sessions, role assignments, published content and service availability.

## 2. STRIDE risk register

OWASP references use the 2021 Top 10 for consistency. Priority is a qualitative estimate of likelihood and impact before mitigation, not a measured score.

| ID | STRIDE | Threat and affected component | Priority | Proposed control / verification | OWASP 2021 |
|---|---|---|---|---|---|
| S1 | Spoofing | Password guessing or credential reuse at login | High | bcrypt cost 12; generic login errors; throttle after five failures by email and IP | A07 Identification and Authentication Failures |
| S2 | Spoofing | Stolen or replayed refresh token | High | Short-lived access tokens; refresh rotation, server-side revocation and secure cookies | A07 |
| T1 | Tampering | Modified JWT or untrusted role claims | High | Verify signature, expiry and token purpose; reject invalid tokens | A02 Cryptographic Failures; A01 Broken Access Control |
| T2 | Tampering | Malformed input or NoSQL operators in API requests | High | Validate types, allowed fields and query parameters server-side | A03 Injection |
| T3 | Tampering | Cross-site requests using authentication cookies | High | SameSite=Lax and Origin validation for state-changing requests | A01 |
| R1 | Repudiation | Login abuse or session revocation cannot be investigated | Medium | Recommend security event logging with timestamps and outcome, excluding credentials and tokens | A09 Security Logging and Monitoring Failures |
| I1 | Information disclosure | Password hashes, tokens or secrets exposed in responses, logs or transport | High | Explicit response allowlist, HttpOnly/Secure cookies, HTTPS, Gitleaks and restricted secrets | A02; A05 Security Misconfiguration |
| I2 | Information disclosure | Duplicate registration reveals whether an email exists | Medium | Contract intentionally returns 409; document residual risk and recommend registration abuse controls and future generic registration responses | A07 |
| I3 | Information disclosure | Direct API access bypasses intended public entry point; diagnostic errors leak details | High | Verify direct App Service access restrictions and production error sanitisation | A05 |
| D1 | Denial of service | Repeated bcrypt operations exhaust API resources or throttling locks out legitimate users | High | Email/IP throttling, bounded request sizes and monitoring; verify trusted proxy configuration | A04 Insecure Design |
| E1 | Elevation of privilege | Public registration assigns Admin or Editor role | High | Reject unexpected fields and assign Reader server-side | A01 |
| E2 | Elevation of privilege | Reader accesses protected Admin/Editor endpoint | High | Server-side authentication and RBAC; deny by default | A01 |

## 3. Planned security test cases

Run only against local development or authorised staging with synthetic accounts. Use Jest/Supertest for automation and browser developer tools for cookie verification. All cases are pending execution under T1.12/T1.24; no results are claimed here.

| ID | Risk | Test | Expected result | Dependency |
|---|---|---|---|---|
| ST01 | I1, E1 | Register valid new account; inspect database and response | 201; Reader role; bcrypt hash with cost 12; no plaintext or hash in response | T1.08 |
| ST02 | T2 | Register with missing fields, invalid email, non-string inputs or password outside 8 characters–72 UTF-8 bytes | 400; no account created | T1.08 |
| ST03 | E1 | Submit registration with privileged role field | 400; no privileged account created | T1.08 |
| ST04 | I2 | Register an existing normalised email; repeat with concurrent requests | 409 for duplicate; one account only; enumeration risk recorded | T1.08 |
| ST05 | S1 | Login with incorrect password and nonexistent account | Same generic 401 response; no sensitive details | T1.08 |
| ST06 | S1, D1 | With a synthetic account, perform five failed logins then attempt another during cooldown | Subsequent attempt returns 429 and Retry-After; verify email/IP behaviour and recovery | T1.09 |
| ST07 | I1 | Login over HTTPS and inspect cookies and JSON response | 200; access/refresh cookies have HttpOnly, Secure and SameSite=Lax; no raw tokens in JSON | T1.09 |
| ST08 | T1 | Request `/api/auth/me` with missing, expired or modified access token | 401; no user data | T1.09 |
| ST09 | S2 | Refresh with valid token, then reuse the old refresh token | First refresh 200 with replacement cookies; old token rejected with 401 | T1.09 |
| ST10 | S2 | Logout then attempt refresh using the previous session | Logout 200; cookies cleared; revoked refresh session returns 401 | T1.09 |
| ST11 | T3 | Send state-changing authentication request with disallowed Origin | Request rejected; no session or account state changed; exact status to be confirmed | T1.09 |
| ST12 | E2 | Request `/api/admin/access` as Reader, unauthenticated user, Admin and Editor | Reader 403; unauthenticated 401; Admin and Editor 200 | T1.11 |
| ST13 | T1, E2 | Attempt protected access with altered role claim | 401 for invalid token; no privileged access | T1.11 |
| ST14 | I3 | Check direct App Service endpoint and production error responses | Direct access denied as designed (401); no stack trace or secrets in production errors | Staging |
| ST15 | T2 | Request public article endpoints with invalid ID or pagination outside contract | 400; no database error or unpublished data exposed | T1.13 |
| ST16 | R1 | Review available security logs after failed login and logout | Recommended: events traceable without passwords or tokens; record gap if logging unavailable | T1.09 |

## 4. Open decisions and residual risks

- Proposed access lifetime: 15 minutes; refresh lifetime: seven days; cooldown: 15 minutes. Verify actual implementation against team agreement.
- Refresh session storage, rotation and revocation implementation must be confirmed in T1.09. Logout revokes refresh access; already issued access tokens may remain valid until expiry unless explicitly revoked.
- Trusted proxy hops and real client IP handling remain open architecture points; verify that forwarded headers cannot bypass throttling.
- Duplicate-email 409 is required by the current API contract and remains an enumeration risk. Registration rate limiting and generic responses are recommendations, not completed controls.
- Audit logging and request size limits are recommendations pending team confirmation. CMS sanitisation, media access and streaming proxy risks require future-sprint assessment.
- T1.08 static review found no blocking issues within its scope; tests were not independently executed. T1.09 and T1.11 controls are not assumed complete.

## 5. References

- Sprint 1 Plan and Backlog, tasks T1.23, T1.12, T1.24 and US-03 acceptance criteria.
- [T1.05 architecture notes](../architecture/architecture-notes.md)
- [T1.22 OpenAPI contract](../../server/docs/openapi.yaml)
- [T1.08 pull request](https://github.com/ed1thub/the-kk-factor/pull/14)
- [OWASP Top 10 (2021)](https://owasp.org/Top10/2021/)
