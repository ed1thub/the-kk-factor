# T1.23: STRIDE threat model and security test cases

**Project:** The KK Factor | **Sprint:** 1 | **Story:** US-02 / US-03  
**Owner:** Anas Delowar  
**Status:** Peer-reviewed threat model; T1.09 per-IP remediation merged (PR #41) and deployed to staging on 05/12/2026; ST06 sequential staging retests passed under T1.24. Rows S3, T4, E4 and I4 (Sprint 2 features added on 22 and 23/12/2026) were drafted by the team lead in the T1.20 audit on 23/12/2026 from the merged code and its tests; they are not yet reviewed or independently tested by the security reviewer.

## 1. Scope and architecture

Based on the architecture [3] and API contract [4], this assessment covers authentication, role-based access and the Sprint 1 REST API. The React client runs on Azure Static Web Apps and forwards same-site `/api` requests to the Express API on Azure App Service. The API accesses MongoDB Atlas through Mongoose. Authentication uses bcrypt (T1.08) and JWT access and refresh tokens in HttpOnly cookies (T1.09). Public news browsing requires no login. CMS writes, media uploads and live streaming were outside the Sprint 1 test scope; their Sprint 2 tests are in the [T2.19 evidence](../test-evidence/sprint-2/t2.19-security-test-plan.md).

Trust boundaries: browser to Azure public entry point (HTTPS); Static Web Apps to linked App Service; API to Atlas (restricted network access and database credentials); GitHub CI/CD to Azure (deployment identity). Assets include credentials, password hashes, signing keys, refresh sessions, role assignments, published content and service availability.

See the [network topology and data flow diagram](../architecture/network-topology.png) [3] for the trust boundaries used in this analysis.

## 2. STRIDE risk register

OWASP references use the Top 10:2025 [1], consistent with the project test plan. STRIDE categories follow Microsoft's threat modelling guidance [2]. Priority is a qualitative estimate of likelihood and impact before mitigation, not a measured score.

| ID | STRIDE | Threat and affected component | Priority | Proposed control / verification | OWASP 2025 |
|---|---|---|---|---|---|
| S1 | Spoofing | Password guessing or credential reuse at login | High | bcrypt cost 12; generic login errors; throttle after five failures per email or twenty per IP | A07 Authentication Failures |
| S2 | Spoofing | Stolen or replayed refresh token | High | Short-lived access tokens; refresh rotation, server-side revocation and secure cookies | A07 |
| T1 | Tampering | Modified JWT or untrusted role claims | High | Verify signature, expiry and token purpose; reject invalid tokens | A04 Cryptographic Failures; A01 Broken Access Control |
| T2 | Tampering | Malformed input or NoSQL operators in API requests | High | Validate types, allowed fields and query parameters server-side | A05 Injection |
| T3 | Tampering | Cross-site requests using authentication cookies | High | SameSite=Lax and Origin validation for state-changing requests, applied in `app.js` to every POST, PUT, PATCH and DELETE under `/api` (T2.15, 13/12/2026), so a new route cannot leave it out | A01 |
| R1 | Repudiation | Login abuse or session revocation cannot be investigated | Medium | Recommend security event logging with timestamps and outcome, excluding credentials and tokens | A09 Security Logging & Alerting Failures |
| I1 | Information disclosure | Password hashes, tokens or secrets exposed in responses, logs or transport | High | Explicit response allowlist, HttpOnly/Secure cookies, HTTPS, Gitleaks and restricted secrets | A04; A02 Security Misconfiguration |
| I2 | Information disclosure | Duplicate registration reveals whether an email exists | Medium | Contract intentionally returns 409; document residual risk and recommend registration abuse controls and future generic registration responses | A07 |
| I3 | Information disclosure | Direct API access bypasses intended public entry point; diagnostic errors leak details | High | Verify direct App Service access restrictions and production error sanitisation | A02; A10 Mishandling of Exceptional Conditions |
| D1 | Denial of service | Repeated bcrypt operations exhaust API resources or throttling locks out legitimate users | High | Email/IP throttling, bounded request sizes and monitoring; verify trusted proxy configuration | A06 Insecure Design |
| E1 | Elevation of privilege | Public registration assigns Admin or Editor role | High | Reject unexpected fields and assign Reader server-side | A01 |
| E2 | Elevation of privilege | Reader accesses protected Admin/Editor endpoint | High | Server-side authentication and RBAC; deny by default | A01 |
| E3 | Elevation of privilege | Radio stream proxy (T2.03) used to reach internal addresses (server-side request forgery) or as an open relay | High | Client sends only a station ID; address taken from Radio Browser for stations the site has shown; plain `http` only; port 80 or 1024 and above; public IP addresses only, checked on the address actually connected to (no DNS rebinding); no redirects; audio content types only | A01 (includes server-side request forgery) |
| D2 | Denial of service | Many proxied streams use up the API's bandwidth and connections | Medium | At most 20 streams at once and 5 for one address (503 with `Retry-After`), 30 a minute per IP to start one, idle streams closed after 30 s | A06 |
| S3 | Spoofing | A suspended account keeps using a session that was live when it was suspended (T2.28) | High | Suspending ends every session of the account; a suspended account is refused at login (only after the right password, so the state is not revealed), at refresh and on every authenticated request (`authenticate.js`, `authController.js`) | A07 |
| T4 | Tampering | Search text (T2.14) used to inject query operators or to make the database work too hard | Medium | `q` limited to 100 characters and reduced to letters and digits, each word quoted, so `-`, quotes and other text-search operators have no effect; `days` a whole number from 1 to 365; only published articles can be found (`newsSearch.js`, `newsController.js`); unit tests check that operators are treated as plain words | A05 |
| E4 | Elevation of privilege | Misuse of the user management routes (T2.28): a non-Admin changes roles, an Admin removes the last Admin or acts on their own account, or two Admins demote each other at once | High | Admin-only routes with authentication, role check and the global Origin check; nobody can suspend or delete their own account; each change runs in a database transaction that keeps at least one active Admin, also when two Admins act at once; every change is stored in `UserChange` (no page reads it yet) | A01 |
| I4 | Information disclosure and tampering | The TradingView widget (T2.24) runs third-party content in a frame on the home page | Medium | CSP `frame-src` allows only `https://www.tradingview-widget.com`; the site itself cannot be framed (`frame-ancestors 'none'`); the frame sends only the origin as referrer; no cookies or tokens are passed to it. Residual: the frame has no `sandbox` attribute, and the figures it shows are TradingView's, not checked by the portal | A02; A08 Software or Data Integrity Failures |

## 3. Planned security test cases

Run only against local development or authorised staging with synthetic accounts. Use Jest/Supertest for automation and browser developer tools for cookie verification. Verified results are summarised in Section 4. Record mapped results in the existing test plan and new test results under T1.24, without duplicating evidence.

| ID | Risk | Test | Expected result | Dependency | Test plan ID |
|---|---|---|---|---|---|
| ST01 | I1, E1 | Register valid new account; inspect database and response | 201; Reader role; bcrypt hash with cost 12; no plaintext or hash in response | T1.08 | TC-03-01 |
| ST02 | T2 | Register with missing fields, invalid email, non-string inputs or password not between 8 characters and 72 UTF-8 bytes | 400; no account created | T1.08 | New (T1.24) |
| ST03 | E1 | Submit registration with privileged role field | 400; no privileged account created | T1.08 | New (T1.24) |
| ST04 | I2 | Register an existing normalised email; repeat with concurrent requests | 409 for duplicate; one account only; enumeration risk recorded | T1.08 | New (T1.24) |
| ST05 | S1 | Login with incorrect password and nonexistent account | Same generic 401 response; no sensitive details | T1.08 | TC-03-04 |
| ST06 | S1, D1 | With a synthetic account, perform five failed logins then attempt another during cooldown | Subsequent attempt returns 429 and Retry-After; verify email/IP behaviour and recovery | T1.09 | TC-03-05 |
| ST07 | I1 | Login over HTTPS and inspect cookies and JSON response | 200; access/refresh cookies have HttpOnly, Secure and SameSite=Lax; no raw tokens in JSON | T1.09 | TC-03-02/03 |
| ST08 | T1 | Request `/api/auth/me` with missing, expired or modified access token | 401; no user data | T1.09 | TC-03-06/08 |
| ST09 | S2 | Refresh with valid token, then reuse the old refresh token | First refresh 200 with replacement cookies; old token rejected with 401 | T1.09 | New (T1.24) |
| ST10 | S2 | Logout then attempt refresh using the previous session | Logout 200; cookies cleared; revoked refresh session returns 401 | T1.09 | New (T1.24) |
| ST11 | T3 | Send state-changing authentication request with disallowed Origin | Request rejected with 403 (`ForbiddenOrigin` in the contract [4]); no session or account state changed | T1.09 | New (T1.24) |
| ST12 | E2 | Request `/api/admin/access` as Reader, unauthenticated user, Admin and Editor | Reader 403; unauthenticated 401; Admin and Editor 200 | T1.11 | TC-03-07/08/09 |
| ST13 | T1, E2 | Attempt protected access with altered role claim | 401 for invalid token; no privileged access | T1.11 | New (T1.24) |
| ST14 | I3 | Check direct App Service endpoint and production error responses | Direct access denied as designed (401); no stack trace or secrets in production errors | Staging | TC-03-10 |
| ST15 | T2 | Request public article endpoints with invalid ID or pagination outside contract | 400; no database error or unpublished data exposed | T1.13 | New (T1.24) |
| ST16 | R1 | Review available security logs after failed login and logout | Recommended: events traceable without passwords or tokens; record gap if logging unavailable | T1.09 | New (T1.24) |

## 4. Open decisions and residual risks

- Implemented in T1.09 [6]: access tokens last 15 minutes and refresh tokens seven days; login is blocked for 15 minutes after 5 failures for one email or 20 failures from one IP address.
- Implemented in T1.09 [6]: refresh sessions are stored as hashes with a stable session ID, rotated on every refresh and revoked on logout. Since PR #69 (07/12/2026, issue #67) each access token carries its session ID, and the API rejects it as soon as that session is revoked at logout or has expired, so logout ends the session on the server even if the browser keeps the cookie.
- Resolved in T2.15 (PR [#85](https://github.com/ed1thub/the-kk-factor/pull/85), merged 11/12/2026): simultaneous login requests could each pass the "blocked?" check before any failure was counted (documented in T1.09 [6]). Each attempt is now counted in one atomic database step before the password is checked, so parallel requests get at most five password checks per email address; a correct login clears the counter only when no other failure was counted after it. The integration test sends ten parallel wrong logins and expects five 401 and five 429 answers.
- Added in T2.15: a refresh token that no longer matches its live session is treated as stolen and ends the session (30-second grace for two tabs refreshing at once), and a session ends seven days after login however often it is refreshed.
- Staging diagnostics (PR #39) confirmed the two-hop Azure proxy chain. The T1.09 follow-up corrects trusted proxy selection and normalises validated client IP addresses before counter hashing. Local and CI regression tests pass, and the fix was merged in PR #41 and deployed to staging on 05/12/2026. Direct App Service access must remain restricted, and the ST06 sequential staging retests passed under T1.24 (reported in the T1.27 summary).
- External news (T2.22) adds a third-party dependency. The Guardian API key is held only in App Service settings and used only on the server; request URLs that contain it are never logged or returned, and the tests check that it never appears in a response or error summary. Provider links and images are accepted only over HTTPS. The article body is untrusted HTML: it is sanitised on the server with an allow-list (DOMPurify; js-xss until T2.11) before it is stored and again in the browser (DOMPurify), so scripts, iframes, embeds, styles and event handlers are removed; the trail text and byline are stored as plain text. Content IDs are checked against a strict pattern before any request, and on-demand fetches are capped per day, in total (150) and for each address (30, T1.20), so the public article page cannot be used to exhaust the provider quota. A provider failure returns an empty list or 503, not an error page; an older article outside the free key's tier returns 403 and the page links to the original (PR #77). T2.19 adds the attack tests for these endpoints.
- Not covered yet (28/12/2026): live updates (T3.01, T3.28) and the production environment (T3.14) were added in Sprint 3 and have no row in this model. Their controls and tests are in the [T3.01](../test-evidence/sprint-3/t3.01-live-updates-api.md) and [T3.14](../test-evidence/sprint-3/t3.14-production.md) evidence; the security tests of live updates are planned as T3.21.
- Market figures (T2.24) are read by the server from fixed central-bank and treasury addresses on six hosts in `marketSources.js`; no address comes from a request, so the reader cannot point the server at another host. CodeQL raised two "incomplete URL substring sanitization" alerts (31 and 32) on `server/tests/markets.test.js`, where a test double picks a fake response by looking for part of the address (`url.includes(...)`). They are in test code and do not check untrusted input, so both were dismissed on GitHub on 23/12/2026 with the reason "Used in tests".
- Account changes (T2.28) are recorded in `UserChange` (who, whose account, what changed, when). This partly answers R1 for account administration; login and logout events are still not logged (ST16).
- Duplicate-email 409 is required by the current API contract and remains an enumeration risk. Since T2.15 registration is limited per IP address (20 requests an hour; 60 since T1.20, 23/12/2026, so that a class behind one address can register), which slows enumeration; generic responses remain a recommendation.
- Static analysis (T2.16): the first CodeQL scan of `main` (12/12/2026) raised 25 alerts on existing code. PR #90 fixes seven (NoSQL operator injection hardened with `$eq` on five queries, plain-text tag stripping, a backtracking-safe email pattern) and rebuilds the per-IP limits on express-rate-limit; the scan of `main` after the merge closed all 23 (checked 13/12/2026). The CSRF alert is a false positive (Origin check and `SameSite=Lax`, threat T3), and the test account script alert is accepted by design. Triage in the [T2.16 evidence](../test-evidence/sprint-2/t2.16-dependency-and-code-scanning.md), Section 2.1.
- Security headers and rate limits (T2.15, NFR-04): the static site sends a Content-Security-Policy with no inline script or style, HSTS, `X-Frame-Options: DENY`, nosniff, a referrer policy and a permissions policy (`client/public/staticwebapp.config.json`); the API sends `default-src 'none'; frame-ancestors 'none'` and Helmet's other defaults. Every API route is limited to 3,000 requests a minute per IP address (300 until T1.20, 23/12/2026: the home page makes 14 calls, so about 20 people behind one shared address could reach it; IPv6 addresses are counted per /64 network, because one user usually holds a whole /64; a request whose address cannot be read is refused with 400), and each endpoint that calls an outside provider (radio search, radio stream start, Guardian article by ID) to 30 a minute, with a separate count for each. The limits are kept in the API process, which is enough for the single staging instance; they must move to the database if the API is scaled out.
- The JSON request body limit in app.js (T1.03) is 300 KB (100 KB until T1.20, 23/12/2026: a full-length article in a script such as Bangla needs 3 bytes a letter). Audit logging remains a recommendation pending team confirmation; the ST16 review (09/12/2026) found no security event logging in the API. CMS sanitisation and media access were tested in Sprint 2 (T2.19, cases S2-01 to S2-09), mostly in CI; the evidence file lists what is only partly covered; the radio stream proxy risks are assessed as E3 and D2 (T2.03, PR #89). Since PR #58 (07/12/2026) the article page sanitises article HTML in the browser with a DOMPurify allow-list before display; server-side sanitisation on save followed in US-07: the CMS cleans article HTML with DOMPurify on create, edit and publish (T2.10), and T2.11 tests each path with attack HTML (`server/tests/articleXss.test.js`).
- T1.08 and T1.09 are merged [5], [6], and their automated tests pass in CI with the rest of the API suite. On staging, the sixth failed login for one email returned 429 with `Retry-After: 900` (TC-03-05, recorded in [docs/test-evidence/sprint-1/us-03.md](../test-evidence/sprint-1/us-03.md)); ST06 passes in CI against a synthetic account, including simulated cooldown recovery and the per-IP limit ([CI run 46760739320](https://github.com/ed1thub/the-kk-factor/actions/runs/46760739320)); staging email cooldown recovery passed as reported by the tester; per-IP retest passed on 05/12/2026. On staging (03/12/2026), production error responses contained no stack trace or internal detail (ST14), but the per-IP part of ST06 failed: the per-IP login limit never triggers because the client address the API sees changes on every request. This is the T1.09 trusted proxy open point, confirmed as a defect, diagnosed with temporary staging logging (PR #39) and fixed in PR #41; the per-email limit is unaffected. ST15 was checked on seeded staging after T1.13 and T1.14 (30/11/2026): an invalid article ID and `limit=101` both returned 400, and no draft, scheduled or unpublished article appeared ([docs/test-evidence/sprint-1/us-04.md](../test-evidence/sprint-1/us-04.md)); the other out-of-range paging values are covered by the automated tests. ST01 (TC-03-01) and ST05 (TC-03-04) pass in CI against a real MongoDB (T1.12, PR #27), recorded in [docs/test-evidence/sprint-1/us-03.md](../test-evidence/sprint-1/us-03.md). ST13 passes in T1.11 CI (altered role claim rejected with 401; [CI run 46639761290](https://github.com/ed1thub/the-kk-factor/actions/runs/46639761290)). T1.24 CI also verifies ST07 cookie attributes in production mode, ST08 expired access rejection, ST09 refresh replay rejection, ST12 role enforcement and the local error sanitisation part of ST14. See [US-03 test evidence](../test-evidence/sprint-1/us-03.md) for results and remaining staging checks. Other unverified cases remain pending.

### Staging verification update (02/12/2026 UTC)

See [US-03 test evidence](../test-evidence/sprint-1/us-03.md) for the detailed HTTP outcomes.

| ID | Staging result |
| --- | --- |
| ST06 | Email threshold and reported cooldown recovery pass. Original staging per-IP check failed (High). T1.09 remediation passes local regression and real MongoDB integration tests, including changing forwarded ports. Fix deployed to staging on 05/12/2026 (PR #41); staging retest passed on 05/12/2026 for the original sequential failure. |
| ST07 | HTTPS cookie attributes pass; cookie-only response behaviour also covered in CI. |
| ST08 | Missing/expired session rejected with 401; refresh restores access. Explicit expired and modified JWT rejection covered by automated tests; expired cookie may have been removed by the staging client. |
| ST09 | Refresh rotation and old refresh replay rejection pass. |
| ST10 | Logout and previous refresh token rejection pass (02/12). On 07/12 the old access cookie still worked after logout for all three roles (issue #67, High); fixed in PR #69, which rejects access tokens for a revoked session. Retest passed for the Reader (07/12) and the Editor and Admin (09/12). |
| ST11 | Disallowed Origin returns 403 and existing session remains usable; exact state equality not independently checked. |
| ST12 | Reader 403, unauthenticated 401, Admin and Editor 200 pass. |
| ST14 | Team lead reported sanitised 400/413/404 responses on staging (PR #36); controlled 500 passes in CI only. Direct access denial was reverified on 05/12/2026 (see the update below). |
| ST16 | Reviewed 09/12/2026: gap recorded. The API does not log failed logins, lockouts or logouts, and logs no passwords or tokens. Security event logging is recommended for US-10 ([US-03 evidence](../test-evidence/sprint-1/us-03.md)). |

Other unverified cases retain their previous status. The temporary staging test accounts were removed by the team lead on 03/12/2026.

### Staging retest update (05/12/2026)

On 05/12/2026, independent HTTPS staging retesting returned 401 for the first 20 distinct-email failures and 429 with Retry-After: 900 on attempt 21, both without and with changing spoofed X-Forwarded-For values. The per-email check returned five 401 responses followed by 429 with Retry-After: 900. Normal credential checking resumed after IP cooldown. The original High severity sequential per-IP failure is fixed in the tested scenarios. On 05/12/2026, direct App Service health access returned 400 using Invoke-WebRequest and 401 Unauthorized using curl.exe, with an empty body and a Bearer authentication challenge. The tested direct request was denied after PR #41. Cookie values are omitted from public evidence. ST16 remains pending. The defect was logged after the fact as [Issue #49](https://github.com/ed1thub/the-kk-factor/issues/49) (bug, severity: high) and closed as fixed; the record is in PRs #36, #39 and #41.

See [T1.27 security summary](../test-evidence/sprint-1/t1.27-security-summary.md).

### CI coverage for ST02 to ST04

ST02 to ST04: Pass (CI, mocked database), based on [auth.test.js](https://github.com/ed1thub/the-kk-factor/blob/55db3364c776a8aa70faf4a91867d877b3e73bd2/server/tests/auth.test.js). Invalid registration and privileged role input return 400; duplicate email and simulated duplicate-key error return 409. No account created and one account only are not verified against a real database; the duplicate-key test simulates a race rather than issuing concurrent requests.

## 5. References

[1] OWASP Foundation, "OWASP Top 10:2025," 2025. [Online]. Available: https://owasp.org/Top10/2025/

[2] Microsoft, "Threat Modeling Tool threats," Microsoft Learn. [Online]. Available: https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats

[3] G1_Mel, "Architecture design notes and network topology (T1.05)," The KK Factor, 2026. [Online]. Available: [Architecture notes](../architecture/architecture-notes.md), [Network topology](../architecture/network-topology.png).

[4] G1_Mel, "OpenAPI contract (T1.22)," The KK Factor, 2026. [Online]. Available: [OpenAPI contract](../../server/docs/openapi.yaml).

[5] G1_Mel, "Register and login endpoints (T1.08)," The KK Factor, 2026. [Online]. Available: https://github.com/ed1thub/the-kk-factor/pull/14

[6] G1_Mel, "JWT cookie sessions and login throttling (T1.09)," The KK Factor, 2026. [Online]. Available: https://github.com/ed1thub/the-kk-factor/pull/20
