# Test Plan (Sprints 1 and 2)

The KK Factor: Online News Portal (BN304, Group G1_Mel)

| Item | Detail |
| --- | --- |
| Task | T1.20 (US-01) |
| Owner | Nur Siamul Hasan (Team Lead / Scrum Master) |
| Sprint | Sprint 1: Foundation, Security and Core News (23/11/2026 to 13/12/2026, closed 07/12/2026); Sprint 2 (07/12/2026 to 27/12/2026) |
| Acceptance | Product Owner (Dr Osamah A. Mahdi) at the Sprint Review. Planned for 14/12/2026; brought forward to 07/12/2026, where US-01 to US-04 were accepted and Sprint 1 closed |
| Status | Baseline for Sprint 1. Extended for Sprint 2 on 22/12/2026 and 23/12/2026 (Section 5.6); extended for Sprint 3 on 28/12/2026 (Section 5.7). |

The structure of this plan follows the test plan content set out in ISO/IEC/IEEE 29119-3 [1]: context and scope, approach, environments, criteria, test cases, defect handling, roles, schedule, risks and deliverables.

## 1. Purpose and scope

This plan defines how the team proves that each Sprint 1 and Sprint 2 user story meets its acceptance criteria and the Definition of Done before the Product Owner reviews it. Sections 1 to 5.5 were written for Sprint 1; Section 5.6 adds the Sprint 2 stories.

**In scope (Sprint 1 backlog):**

| Story | Backlog item |
| --- | --- |
| US-01 | Repository, CI/CD, secure Azure staging and Definition of Done |
| US-02 | Validated requirements, design, architecture and streaming spikes |
| US-03 | Secure login with role-based access (Admin, Editor, Reader) |
| US-04 | Browse news by category and read articles |

**In scope (Sprint 2 backlog, Section 5.6):** US-05 live radio, US-06 music player, US-07 CMS article workflow, US-08 media, US-09 search, US-10 security baseline, US-15 home page and US-16 user and role management.

**Sprint 3:** Section 5.7 has one case per acceptance criterion. The detailed tests are added by their own tasks: OWASP ZAP scanning (T3.11), load testing (T3.12), end-to-end testing (T3.13) and user acceptance testing (T3.15).

**Sprint 2 status (23/12/2026):** the Sprint 2 test cases are in Section 5.6. They were written on 22/12/2026 and extended on 23/12/2026 for US-09 and US-16, after most of the work had been tested, by matching each acceptance criterion to the evidence already recorded. No new test was run for them.

## 2. Test approach

Testing is built into the development workflow rather than left to the end of the sprint. Every pull request runs the automated checks in CI, and every story is checked against its acceptance criteria before the Sprint Review.

| Level or type | What it checks | Tool | When |
| --- | --- | --- | --- |
| Static checks | Code style and common errors in client and server | oxlint (in CI) | Every pull request |
| Code review | Correctness, readability, security, tests present | GitHub pull request review (1 approval required) | Every pull request |
| Secret scanning | No credentials committed | GitHub push protection (every push); Gitleaks in CI (T1.25) | Every push; every pull request and merge to `main` |
| Unit tests | Individual functions and modules (for example password hashing, role checks) | Jest | Every pull request |
| API integration tests | Endpoints with their middleware (status codes, headers, cookies, response bodies) | Jest and Supertest | Every pull request |
| Security tests | Authentication, session and access-control controls, written from the threat model (T1.23) and the OWASP Top 10:2025 [2], following OWASP WSTG v4.2 test cases [3] | Jest and Supertest, browser developer tools | Week 2 and 3 |
| Accessibility tests | Pages against WCAG 2.2 [4] | axe [6] | Week 3 (T1.21) |
| Performance tests | Page load performance on staging | Lighthouse [5] | Week 3 (T1.26) |
| Responsive and manual checks | Layout at 360, 768 and 1280 px; main user journeys | Chrome DevTools device mode, one real phone | Week 3 (T1.26) |
| Design reviews | Wireframes, ERD, topology and workflow diagrams, spike reports | Review at the Monday workshop | Week 1 and 2 |
| Acceptance | Each story against its acceptance criteria | Live demo on staging | Sprint Review, planned for 14/12/2026 and held on 07/12/2026 |

Tests TC-01-01 to TC-01-03 were planned to run from a team member's account, because the repository owner can bypass branch protection in an emergency. On 07/12/2026 they were instead verified from the branch protection configuration and the pull request history ([US-01 evidence](test-evidence/sprint-1/us-01.md)).

**Regression suite (T1.21):** all automated tests in CI plus the manual smoke checks in Section 5.5, run on staging after the last Sprint 1 merge.

## 3. Test environments

| Environment | Purpose | Data |
| --- | --- | --- |
| Local | Development and running tests before pushing | Local MongoDB in Docker (`npm run db:up`), seed data (T1.14) |
| CI (GitHub Actions) | Automated checks on every pull request and on `main` | Tests that need a database use a disposable test database created for the run, never staging data. T1.12 chose a MongoDB 8.0 service container in the CI job, enabled with `RUN_AUTH_INTEGRATION=1`. |
| Staging (Azure) | Acceptance, accessibility, performance and security checks on the deployed system | App Service (API), Static Web Apps (client), MongoDB Atlas; seed data only |

**Test data rules:**

- Only seed data and test accounts. No real personal data.
- One test account per role (Admin, Editor, Reader) is created by a setup script (`server/scripts/testAccounts.js`, T1.24; staging steps in docs/staging.md Section 8), never through public registration, because registration only creates Readers (OpenAPI contract, T1.22). The script prints new random passwords once to the person running it; they are passed privately to the tester and never stored in the repository, `.env` files or CI. The CI integration tests create their own synthetic accounts in the disposable database.
- Staging must run with `NODE_ENV=production`, so the tests in Section 5.3 see the same error handling as production.

## 4. Entry and exit criteria

**Entry criteria (a story is ready to test when):**

- it meets the Definition of Ready (see [definition-of-done.md](definition-of-done.md));
- its code is in a pull request (for CI and review) or merged to `main` and deployed (for staging tests).

**Exit criteria (Sprint 1 testing is complete when):**

1. Every test case in Section 5 has a recorded result.
2. Every acceptance criterion of US-01 to US-04 has passed.
3. No open Critical or High defects (Section 6).
4. Both CI jobs (**Lint, test and build** and **Secret scan**) pass on `main`.
5. Evidence is stored as described in Section 9.

## 5. Test cases

Each test case is traced to a story and its acceptance criterion. "Task" is the Sprint 1 task that builds or runs the test. Results are recorded in the test summary (T1.27 for security tests) and at the Sprint Review.

### 5.1 US-01: Repository, CI/CD, secure Azure staging and Definition of Done

Acceptance criteria: pull requests merge only when CI passes; staging deploys automatically over HTTPS within 10 minutes; DoD in the pull-request template.

| ID | Test | Expected result | Type | Task |
| --- | --- | --- | --- | --- |
| TC-01-01 | As a team member (not the repository owner), push directly to `main` without a pull request | Push rejected by branch protection | Manual | T1.01 |
| TC-01-02 | As a team member, open a pull request with a failing test | CI check fails and the merge button stays blocked | Manual | T1.02 |
| TC-01-03 | As a team member, open a pull request with no approving review | Merge blocked until one approval is given | Manual | T1.01 |
| TC-01-04 | Open a new pull request | Template appears with the Definition of Done checklist | Inspection | T1.01 |
| TC-01-05 | Merge a change to `main` and time it until the new version answers on staging | New version live on staging within 10 minutes of the merge | Manual, timed | T1.19 |
| TC-01-06 | Request the client and API over `http://` | Redirected to `https://`; no content served over plain HTTP | Manual | T1.19 |
| TC-01-07 | Open a pull request from a branch containing a dummy secret in a generic format (not a real provider token, which push protection would block before CI) | Gitleaks fails the CI check | Manual | T1.25 |

### 5.2 US-02: Validated requirements, design, architecture and streaming spikes

Acceptance criteria: client signs off key wireframes; ERD, topology and workflow diagrams reviewed; spike report issued.

| ID | Test | Expected result | Type | Task |
| --- | --- | --- | --- | --- |
| TC-02-01 | Review the five key wireframes with the client | Client sign-off recorded in the workshop notes | Review | T1.07 |
| TC-02-02 | Peer review of the ER/data model against the requirements from T1.04 | Every required entity and relationship present; review comments resolved | Review | T1.06 |
| TC-02-03 | Peer review of the architecture, network/deployment topology and CMS workflow diagrams | Diagrams match the chosen stack and hosting; review comments resolved | Review | T1.05 |
| TC-02-04 | Check the radio and real-time spike reports | Each report states what was tested, the results and a recommendation | Review | T1.16, T1.17 |
| TC-02-05 | Review the OpenAPI contract against the auth and news requirements | Contract covers every Sprint 1 endpoint; front-end mocks can be generated from it | Review | T1.22 |
| TC-02-06 | Review the threat model | STRIDE threats listed for authentication, RBAC and the API, each with at least one security test case | Review | T1.23 |

### 5.3 US-03: Secure login with role-based access (Admin, Editor, Reader)

Acceptance criteria: passwords hashed with bcrypt; tokens in httpOnly cookies; login throttled after five failures; Readers refused (HTTP 403) on admin APIs.

| ID | Test | Expected result | Type | Task |
| --- | --- | --- | --- | --- |
| TC-03-01 | Register a user, then read the stored user record | Password is stored as a bcrypt hash, never as plain text | Unit / integration | T1.12 |
| TC-03-02 | Log in with valid credentials | Success response; tokens set as cookies, not returned in the response body | Integration | T1.12 |
| TC-03-03 | Inspect the `Set-Cookie` headers after login (WSTG-SESS-02 [3]) | Cookies have `HttpOnly`, `Secure` and `SameSite` set | Integration / security | T1.24 |
| TC-03-04 | Log in with a wrong password | Generic error that does not reveal whether the account exists | Integration | T1.12 |
| TC-03-05 | Send six failed logins in a row for one account (WSTG-ATHN-03 [3]) | Sixth attempt is refused with HTTP 429 and a `Retry-After` header, as in the OpenAPI contract | Security | T1.24 |
| TC-03-06 | Use an expired access token, then refresh | Expired token refused; refresh issues a new token | Security | T1.24 |
| TC-03-07 | Call the role-protected endpoint `GET /api/admin/access` as a Reader (WSTG-ATHZ-02, WSTG-ATHZ-03 [3]) | HTTP 403 | Unit / security | T1.11, T1.24 |
| TC-03-08 | Call `GET /api/admin/access` and `GET /api/auth/me` with no token | HTTP 401 | Integration | T1.11 |
| TC-03-09 | Call `GET /api/admin/access` as Admin and as Editor | HTTP 200 for both, as agreed in the OpenAPI contract | Unit | T1.11 |
| TC-03-10 | Trigger a server error on staging (WSTG-ERRH-02 [3]) | Generic error message; no stack trace in the response | Security | T1.24 |

These tests target the OWASP Top 10:2025 categories A01 Broken Access Control and A07 Authentication Failures [2].

### 5.4 US-04: Browse news by category and read articles

Acceptance criteria: responsive at 360, 768 and 1280 px widths; Lighthouse performance score of 80 or more; regression and axe scans pass.

| ID | Test | Expected result | Type | Task |
| --- | --- | --- | --- | --- |
| TC-04-01 | List articles, filter by category and paginate through the API | Correct articles, correct page sizes, correct totals | Integration | T1.13 |
| TC-04-02 | Request an article that does not exist | HTTP 404 with a JSON error | Integration | T1.13 |
| TC-04-03 | View home, category and article pages at 360, 768 and 1280 px | No horizontal scrolling, no overlapping or cut-off content, navigation usable | Manual | T1.26 |
| TC-04-04 | Run Lighthouse (performance) on the staging home page | Performance score of 80 or more (median of three runs, see note) | Performance | T1.26 |
| TC-04-05 | Run an axe scan on home, category, article and login pages | No critical accessibility violations (serious ones logged as Medium defects) | Accessibility | T1.21 |
| TC-04-06 | Run the regression suite on staging after the last Sprint 1 merge | All automated tests pass and all smoke checks in 5.5 pass | Regression | T1.21 |

**Lighthouse note:** scores vary between runs because of network and device conditions [5]. The team runs Lighthouse three times on the same page with the same settings (Chrome DevTools, default mobile emulation) and records the median score.

### 5.5 Manual smoke checks (staging)

Run as part of TC-04-06:

1. Home page loads over HTTPS and shows articles.
2. A category page shows only that category's articles.
3. An article page opens from a list.
4. Registration creates a Reader account, and login works for each role's test account.
5. A Reader gets HTTP 403 from `/api/admin/access`.
6. `/api/health` reports `"database": "connected"`.

### 5.6 Sprint 2 stories (US-05 to US-10, US-15, US-16)

One case per acceptance criterion of the Sprint 2 plan. "Pass" means the linked evidence shows it, not that the Product Owner has accepted it. Evidence files are in `docs/test-evidence/sprint-2/`.

| ID | Story | Acceptance criterion | Result on 23/12/2026 | Evidence |
| --- | --- | --- | --- | --- |
| TC-05-01 | US-05 | Playback starts within 5 s | Pass: five featured stations started in 0.3 to 4.2 s on staging (one run, before three of them were replaced) | [T2.04](test-evidence/sprint-2/t2.04-radio-reconnect.md) |
| TC-05-02 | US-05 | Three automatic reconnection attempts | Pass, in CI and on staging | [T2.04](test-evidence/sprint-2/t2.04-radio-reconnect.md) |
| TC-05-03 | US-05 | No mixed-content warnings | Pass on staging | [T2.04](test-evidence/sprint-2/t2.04-radio-reconnect.md), [T2.03](test-evidence/sprint-2/t2.03-stream-proxy.md) |
| TC-06-01 | US-06 | Playback continues across pages | Pass on staging and on an iPhone 12 | [T2.07](test-evidence/sprint-2/t2.07-background-playback.md) |
| TC-06-02 | US-06 | Playlists persist | Pass locally on the real API and database; on staging the screen passes with a simulated Reader, a real Reader login is open | [T2.08](test-evidence/sprint-2/t2.08-playlists.md), [T2.17](test-evidence/sprint-2/t2.17-cms-media-integration.md) lists the CI suites |
| TC-06-03 | US-06 | Keyboard-operable | Pass in Chromium | [T2.06](test-evidence/sprint-2/t2.06-music-player.md), [T2.07](test-evidence/sprint-2/t2.07-background-playback.md) |
| TC-06-04 | US-06 | Licence source recorded for every track (NFR-08) | Pass: all ten demo tracks, CC BY 4.0 | [T2.05](test-evidence/sprint-2/t2.05-demo-seed.md) |
| TC-07-01 | US-07 | Draft, preview and publish work end to end | Pass: API on staging, pages locally; publishing from the page was not tried on staging | [T2.10](test-evidence/sprint-2/t2.10-cms-staging.md), [T2.11](test-evidence/sprint-2/t2.11-article-editor.md) |
| TC-07-02 | US-07 | XSS payloads stripped | Pass, in CI and on staging (draft save, not publish) | [T2.11](test-evidence/sprint-2/t2.11-article-editor.md) |
| TC-07-03 | US-07 | Editor and Admin only | Pass in CI. On staging, 25/12/2026: Reader refused (403), Editor and Admin allowed (200), signed out 401 (#135) | [T2.19](test-evidence/sprint-2/t2.19-staging-roles.md) |
| TC-08-01 | US-08 | Type and size validated | Pass in CI; type also on staging, size limits not tried there | [T2.12](test-evidence/sprint-2/t2.12-media-staging.md), [T2.26](test-evidence/sprint-2/t2.26-media-upload.md) |
| TC-08-02 | US-08 | Private Blob Storage with time-limited SAS URLs | Pass on staging | [T2.12](test-evidence/sprint-2/t2.12-media-staging.md), [T2.05](test-evidence/sprint-2/t2.05-demo-seed.md) |
| TC-09-01 | US-09 | Results in under 1 s across 1,000 articles | Pass locally: slowest of 20 searches 47 ms. Staging: slowest 566 ms over the internet, but without 1,000 articles | [T2.14](test-evidence/sprint-2/t2.14-article-search.md) |
| TC-09-02 | US-09 | Filters can be combined | Pass on staging with Guardian stories; portal articles locally | [T2.14](test-evidence/sprint-2/t2.14-article-search.md) |
| TC-10-01 | US-10 | Security headers rated grade A | Pass: A+ on 11/12/2026; not scanned again since | [T2.15](test-evidence/sprint-2/t2.15-security-hardening.md) |
| TC-10-02 | US-10 | Login endpoints rate-limited | Pass, in CI; Sprint 1 staging checks in US-03 | [T2.15](test-evidence/sprint-2/t2.15-security-hardening.md) |
| TC-10-03 | US-10 | CI fails on high-severity vulnerabilities | Pass | [T2.16](test-evidence/sprint-2/t2.16-dependency-and-code-scanning.md) |
| TC-15 | US-15 | Not agreed with the Product Owner yet | **Open.** News and weather are on staging; the market panel (T2.24) is on staging since 23/12/2026 | [T2.24](test-evidence/sprint-2/t2.24-markets-panel.md), [T2.22](test-evidence/sprint-2/t2.22-external-news.md), [T2.23](test-evidence/sprint-2/t2.23-real-news-and-reading.md) |
| TC-16-01 | US-16 | An Admin can list and search accounts, one role per tab (name, email, role and suspension only) | Pass locally. On staging only the page with a mocked API and the refusal of the five account routes when signed out (401) were checked; none of TC-16-01 to TC-16-09 was tried on staging with real logins | [T2.28](test-evidence/sprint-2/t2.28-user-role-management.md) |
| TC-16-02 | US-16 | An Admin can change a role between Reader, Editor and Admin | Pass locally | [T2.28](test-evidence/sprint-2/t2.28-user-role-management.md) |
| TC-16-03 | US-16 | Editors and Readers get 403, visitors get 401 | Pass locally | [T2.28](test-evidence/sprint-2/t2.28-user-role-management.md) |
| TC-16-04 | US-16 | The last Admin cannot be demoted, also when two Admins act at once | Pass locally | [T2.28](test-evidence/sprint-2/t2.28-user-role-management.md) |
| TC-16-05 | US-16 | A role change takes effect on the user's next request | Pass locally | [T2.28](test-evidence/sprint-2/t2.28-user-role-management.md) |
| TC-16-06 | US-16 | Each change to an account is recorded | Pass locally | [T2.28](test-evidence/sprint-2/t2.28-user-role-management.md) |
| TC-16-07 | US-16 | A suspended person is logged out at once and cannot log in until it is lifted | Pass locally | [T2.28](test-evidence/sprint-2/t2.28-user-role-management.md) |
| TC-16-08 | US-16 | A suspension for a number of days ends by itself, and the days can be changed | Pass locally | [T2.28](test-evidence/sprint-2/t2.28-user-role-management.md) |
| TC-16-09 | US-16 | An Admin can delete an account permanently; its articles stay with the author's name | Pass locally | [T2.28](test-evidence/sprint-2/t2.28-user-role-management.md) |

The US-16 criteria are proposed; the Product Owner has not confirmed them.

T2.09 (CMS shell) and T2.25 (weather) have no evidence file of their own. Their checks are recorded in pull requests #105, #106 and #109, and their browser tests run in CI.

### 5.7 Sprint 3 stories (US-11 to US-14)

One case per acceptance criterion of the Sprint 3 plan. "Not built" and "Not run" are the state on 28/12/2026, the first day of the sprint.

| ID | Story | Acceptance criterion | Result on 28/12/2026 | Task or evidence |
| --- | --- | --- | --- | --- |
| TC-11-01 | US-11 | Ticker shown within 2 s of publishing | Not built. 03/01/2027: the API sends the event; the ticker does not use it yet | [T3.05](test-evidence/sprint-3/t3.05-socket-io-server.md), T3.06 |
| TC-11-02 | US-11 | Live updates page with a LIVE badge | In part: stories and updates can be posted and read through the API and the CMS; the public page is not built | [T3.01](test-evidence/sprint-3/t3.01-live-updates-api.md), [T3.28](test-evidence/sprint-3/t3.28-live-updates-screen.md), T3.02 |
| TC-11-03 | US-11 | Real-time delivery with automatic reconnection and replay of missed updates | In part: the API returns the updates after a given one (pass in CI); delivery and reconnection are not built. 03/01/2027: delivery and recovery after a short drop pass locally; the page is not built | [T3.01](test-evidence/sprint-3/t3.01-live-updates-api.md), [T3.05](test-evidence/sprint-3/t3.05-socket-io-server.md), T3.03, T3.04 |
| TC-12-01 | US-12 | Overlapping slots rejected | Not built | T3.07, T3.08 |
| TC-12-02 | US-12 | Scheduled items publish within 1 min | Not built | T3.07 |
| TC-13-01 | US-13 | 200 concurrent users with 95th-percentile response under 500 ms | Not run | T3.12 |
| TC-13-02 | US-13 | No high-risk ZAP alerts | Not run | T3.11 |
| TC-13-03 | US-13 | WCAG 2.2 AA checks | Not run for the whole site | T3.17, T3.22 |
| TC-13-04 | US-13 | User acceptance testing passed | Not run | T3.15 |
| TC-14-01 | US-14 | HTTPS on App Service and Static Web Apps in production | Pass, 27/12/2026 | [T3.14](test-evidence/sprint-3/t3.14-production.md) |
| TC-14-02 | US-14 | Scheduled backups with a tested restore | Not built | T3.18 |
| TC-14-03 | US-14 | Admin guide delivered | Written and checked against the screens; not accepted yet | [T3.16](test-evidence/sprint-3/t3.16-admin-guide.md) |

## 6. Defect management

Defects are logged as GitHub Issues with the label `bug`, a severity label, the test case ID and the related task ID.

| Severity | Meaning | Effect on Definition of Done |
| --- | --- | --- |
| Critical | Security hole, data loss, or the system or a main journey is unusable | Blocks Done. Fixed before the Sprint Review. |
| High | An acceptance criterion fails, or a major function is wrong with no workaround | Blocks Done. Fixed before the Sprint Review. |
| Medium | Function wrong but a workaround exists | Does not block Done. Planned at backlog refinement. |
| Low | Cosmetic or minor issue | Does not block Done. Added to the Product Backlog. |

Any failed security test (Section 5.3) is logged as at least High.

## 7. Roles and responsibilities

Owners follow the current Sprint 1 plan.

| Role | Responsibility | Member |
| --- | --- | --- |
| Test plan owner | This plan, CI checks, deployment tests (TC-01-xx) | Nur Siamul Hasan |
| Developers | Unit and integration tests for their own code; self-check of the DoD before requesting review | All members |
| QA lead | Integration with the live API, regression suite and axe scans (T1.21) | Navdeep Arora (planned); taken over by Nur Siamul Hasan while Navdeep is overseas |
| Security tester | Threat model, auth tests, negative security tests, US-04 staging checks, security test summary (T1.23, T1.12, T1.24, T1.26, T1.27) | Anas Delowar |
| Reviewers | At least one approving review per pull request; Anas Delowar also reviews authentication, token and RBAC changes | All members |
| Product Owner | Accepts or rejects each story at the Sprint Review | Dr Osamah A. Mahdi |

## 8. Schedule

| Week | Dates | Testing activities |
| --- | --- | --- |
| Week 1 | 23/11 to 29/11 | Branch protection, CI and secret scanning in place; staging deployment tests TC-01-05 and TC-01-06 passed (docs/staging.md, Section 4); test plan baselined |
| Week 2 | 30/11 to 06/12 | Design reviews (5.2); branch protection tests TC-01-01 to TC-01-03 (verified from the configuration on 07/12 instead); unit and integration tests written alongside features; cookie, throttling and token refresh tests (TC-03-03, TC-03-05, TC-03-06) once T1.09 is merged; news API tests TC-04-01 and TC-04-02 on seeded staging once T1.13 and T1.14 are merged |
| Week 3 | 07/12 to 13/12 | Role tests (TC-03-07 to TC-03-09) once T1.11 is merged; TC-03-10; responsive, Lighthouse and axe checks; regression suite; security test summary |
| Sprint Review | 14/12 (held 07/12) | Live demo of each acceptance criterion to the Product Owner. Brought forward to 07/12, when US-01 to US-04 were accepted; the remaining Week 3 checks were completed by 07/12 and the A7 follow-ups (Editor and Admin ST10 retest, real-phone evidence) on 09/12 |

Progress against this plan is checked at the Monday workshops on 30/11 and 07/12.

## 9. Test deliverables and evidence

| Deliverable | Where |
| --- | --- |
| CI run results | GitHub Actions run pages (linked from each pull request) |
| Screenshots of manual tests (branch protection, responsive layouts, HTTPS redirect) | `docs/test-evidence/sprint-1/` |
| Lighthouse reports (HTML) and axe results | `docs/test-evidence/sprint-1/` |
| Security test summary (T1.27) | `docs/test-evidence/sprint-1/` |
| Defects | GitHub Issues |

The repository is public, so evidence must never contain passwords, tokens, connection strings or personal data. Anything sensitive goes to the team's Google Drive instead.

## 10. Testing risks

| Risk | Effect on testing | Mitigation |
| --- | --- | --- |
| A failed or slow deployment to staging (T1.19) | Staging tests (TC-01-05, TC-01-06, TC-04-03 to TC-04-06, TC-03-10) blocked | Deployment runs automatically after CI on every merge to `main` and ends with a smoke test through the static web app (docs/staging.md, Section 6); a failed run shows on the Actions tab and is fixed before staging tests run |
| Web vulnerabilities in authentication (risk R3 in the risk register) | Security defects found late | Threat model first (T1.23); security tests written from it; Anas Delowar reviews auth pull requests |
| Integration conflicts between modules (risk R8) | Regression failures in Week 3 | OpenAPI contract (T1.22); CI on every pull request; branches kept short |
| Lighthouse score variability | Inconsistent pass or fail on TC-04-04 | Median of three runs with fixed settings |
| Cross-site cookies between Static Web Apps and App Service | Login may work locally but fail on staging | Resolved in T1.18: the API is linked to Static Web Apps, so `/api` calls are same-site (docs/staging.md); verified by TC-03-03 on staging |

## References

[1] ISO/IEC/IEEE, *Software and systems engineering: Software testing, Part 3: Test documentation*, ISO/IEC/IEEE 29119-3:2021, Oct. 2021. [Online]. Available: https://www.iso.org/standard/79429.html. [Accessed: Nov. 28, 2026].

[2] OWASP Foundation, "OWASP Top 10:2025," Open Worldwide Application Security Project, 2025. [Online]. Available: https://owasp.org/Top10/2025/. [Accessed: Nov. 28, 2026].

[3] OWASP Foundation, *OWASP Web Security Testing Guide*, version 4.2, Dec. 2020. [Online]. Available: https://owasp.org/www-project-web-security-testing-guide/v42/. [Accessed: Nov. 28, 2026].

[4] World Wide Web Consortium (W3C), "Web Content Accessibility Guidelines (WCAG) 2.2," W3C Recommendation, Oct. 2023. [Online]. Available: https://www.w3.org/TR/WCAG22/. [Accessed: Nov. 28, 2026].

[5] Google Chrome Developers, "How Lighthouse calculates your overall Performance score," Chrome for Developers documentation. [Online]. Available: https://developer.chrome.com/docs/lighthouse/performance/performance-scoring. [Accessed: Nov. 28, 2026].

[6] Deque Systems, "axe-core: Accessibility engine for automated Web UI testing," GitHub repository. [Online]. Available: https://github.com/dequelabs/axe-core. [Accessed: Nov. 28, 2026].
