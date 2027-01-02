# The KK Factor: Online News Portal

Design and Development of an Online News Portal with Live Radio, Music Player, and Live News Streaming.

BN304 Industry Based Project 2, Group G1_Mel. Client, Product Owner and Supervisor: Dr Osamah A. Mahdi.

## Team

| Member | Role |
| --- | --- |
| Nur Siamul Hasan | Team Lead / Scrum Master |
| Daksh | Frontend & UI/UX Lead |
| Gagan Shrestha | Backend & API Lead |
| Miraj Adhikari | Media & Streaming Lead |
| Navdeep Arora | Data, CMS & QA Lead |
| Anas Delowar | Cybersecurity & Security Testing Lead |

## Project objectives

From the project proposal:

- An online news portal with categories, search and real-time updates
- Live radio streaming, so users can listen to broadcast stations in the application
- A music player with playlists, audio controls and background playback
- A content management system (CMS) for administrators to manage articles, media and live content schedules
- A responsive, user-friendly UI/UX across all devices
- Scalability and security, including user authentication and role management

## Technology stack

- Front end: React, built with Vite
- Back end: Node.js and Express, with Socket.IO for real-time updates (the API sends events since T3.05; no page listens yet: T3.02, T3.06). Spike T1.17 found that WebSocket does not pass through Static Web Apps, and the client approved Socket.IO over HTTPS long-polling through `/api` instead of WSS (see [docs/requirements.md](docs/requirements.md))
- Database: MongoDB Atlas (a local MongoDB in Docker for development)
- Streaming: radio stations from the Radio Browser API, searched through the server (T2.01); Icecast/SHOUTcast streams played through the HTML5 Audio API (radio page and player from T2.02 and T2.04)
- External news: The Guardian Open Platform Content API, called only from the server (T2.22)
- Hosting: Azure Static Web Apps (front end), Azure App Service (API) and Azure Blob Storage (media)
- Source control and CI/CD: Git, GitHub and GitHub Actions (CI runs lint, tests, the client build, an `npm audit` dependency scan, a Gitleaks secret scan and CodeQL static analysis on every pull request; merges to `main` deploy to Azure staging)

Every merge to `main` that passes CI is deployed automatically to the Azure staging environment (T1.18 and T1.19, see [docs/staging.md](docs/staging.md)). The radio page and player (T2.01 to T2.04), the music player with playlists and playback across pages (T2.06 to T2.08), the CMS (T2.09 to T2.13, T2.26 to T2.28), keyword search (T2.14) and the home page with news, weather and markets (T2.22 to T2.25) are in place. From Sprint 3, the live updates API (T3.01) and its CMS screen (T3.28) are in place; sending updates to readers by itself (Socket.IO), the public live page and content schedules are not built yet. Production runs since 27/12/2026 and is released by hand (T3.14, [docs/production.md](docs/production.md)). This README is updated as each one lands.

## Repository structure

```
client/     React (Vite) front end
server/     Express API
docs/       Requirements, architecture diagrams, wireframes, threat model, test plan, Definition of Done, staging and production environments, admin guide and test evidence
.github/    Pull request template, code owners, and the CI and deployment workflows
```

## Documentation

| Document | Contents |
| --- | --- |
| [docs/requirements.md](docs/requirements.md) | Requirements traced to the proposal, user roles and the client's decisions (T1.04) |
| [docs/architecture/](docs/architecture/) | System architecture, network topology, CMS editorial workflow and CI/CD diagrams, with design notes (T1.05) |
| [docs/architecture/data-model.md](docs/architecture/data-model.md) | ER diagram and MongoDB schemas for all entities (T1.06) |
| [server/docs/openapi.yaml](server/docs/openapi.yaml) | OpenAPI contract for the API (T1.22, extended by each later API task) |
| [server/docs/media-setup.md](server/docs/media-setup.md) | Private media storage, local Azurite setup and integration tests (T2.12) |
| [docs/staging.md](docs/staging.md) | Azure staging environment, security settings and verification (T1.18, T1.19) |
| [docs/production.md](docs/production.md) | Production environment: design, setup steps, deployment and release checks (T3.14) |
| [docs/admin-guide.md](docs/admin-guide.md) | Guide for Admins and Editors: articles, media, live updates and user accounts in the CMS (T3.16) |
| [docs/security/threat-model.md](docs/security/threat-model.md) | STRIDE threat model and security test cases (T1.23) |
| [docs/test-plan.md](docs/test-plan.md) | Test plan (T1.20): Sprint 1 test cases, and Sprint 2 test cases with their results so far |
| [docs/definition-of-done.md](docs/definition-of-done.md) | Definition of Ready and Definition of Done with checklists (T1.20) |
| [docs/spikes/](docs/spikes/) | Technical spike reports: T1.16 live radio streaming, T1.17 real-time messaging |
| [docs/test-evidence/sprint-1/](docs/test-evidence/sprint-1/) | Sprint 1 test results by user story (US-01 to US-04), with the T1.09 trusted proxy and T1.11 RBAC evidence, the T1.26 responsive and performance report and the T1.27 security test summary |
| [docs/test-evidence/sprint-2/](docs/test-evidence/sprint-2/) | Sprint 2 test results: T2.22 external news, T2.01 radio stations, T2.15 security hardening, T2.16 dependency and code scanning, T2.03 stream proxy, T2.18 wireframes, T2.12 media storage on staging, T2.13 media library, T2.23 real news and reading, T2.05 demo tracks, T2.02 radio page, T2.04 radio reconnect, T2.06 music player, T2.07 background playback, T2.08 playlists, T2.10 CMS API on staging, T2.11 article editor, T2.17 CMS and media integration tests, T2.19 security tests, T2.20 security summary, T2.21 staging regression and axe fixes, T2.14 search, T2.24 markets panel, T2.26 media upload, T2.27 CMS pop-up and T2.28 user and role management |
| [docs/test-evidence/sprint-3/](docs/test-evidence/sprint-3/) | Sprint 3 test results so far: merge rules and the record of bypassed merges (action B1), T3.01 live updates API, T3.05 Socket.IO server, T3.14 production, T3.16 admin guide, T3.28 live updates screen and the T3.24 repository audit |
| [docs/wireframes/index.html](docs/wireframes/index.html) | Low-fidelity clickable wireframes of the Home, Category, Article, Login and Registration screens (T1.07). Download the file and open it in a browser |
| [docs/wireframes/sprint-2.html](docs/wireframes/sprint-2.html) | Low-fidelity clickable wireframes of the radio, music player, home page, Business market panel and CMS screens (T2.18). Download the file and open it in a browser |

## Local setup

### Prerequisites

- Node.js 24 LTS, version 24.15 or later (`.nvmrc` is provided; run `nvm use` if you use nvm). The server tests run Jest with `--experimental-vm-modules`, which lets Jest load packages published only as ES modules (needed for current jsdom, T2.11); `npm test` passes the flag for you
- Docker Desktop (for the local MongoDB)
- Git

### First run

```bash
git clone https://github.com/ed1thub/the-kk-factor.git
cd the-kk-factor
npm install                          # installs client and server (npm workspaces)
cp server/.env.example server/.env   # Windows PowerShell: copy server\.env.example server\.env
# Configure both JWT signing secrets in server/.env before starting the API.
npm run db:up                        # starts MongoDB in Docker on localhost:27017
npm run dev                          # starts the API and the client together
npm run seed                         # optional: loads the six categories and sample articles
```

- Client: http://localhost:5173
- API health check: http://localhost:4000/api/health (also reachable through the client at http://localhost:5173/api/health)

The home page shows the latest news from the API. Run `npm run seed` first, or the pages show "No articles available". Use the health check above to confirm the API and database are connected ("database": "connected").

### Useful scripts (run from the repository root)

| Script | What it does |
| --- | --- |
| `npm run dev` | Runs the API (port 4000) and client (port 5173) with auto-reload |
| `npm run db:up` / `npm run db:down` | Starts or stops the local MongoDB container (MongoDB 8.0, the same release series as staging Atlas) |
| `npm run test-accounts -- create` / `remove` | Creates (or resets) or removes the three synthetic role test accounts for security testing; prints new passwords once (see `server/scripts/README.md`) |
| `npm run seed` | Loads the six categories and labelled sample articles into the local database (safe to run again; see `server/scripts/README.md`) |
| `npm test` | Runs the API tests (Jest and Supertest) and the client unit tests (Node's test runner) |
| `npm run lint` | Lints the client and server (warnings fail the check) |
| `npm run build` | Builds the client for production |

If you ran `npm run db:up` before the image was pinned to MongoDB 8.0 (01/12/2026), your local data was created by a newer MongoDB and the 8.0 container may refuse to start. Local data is test data only, so reset it and reload the samples:

```bash
docker compose down -v    # removes the local database volume
npm run db:up
npm run seed
```

### Environment variables

Each app has a `.env.example` listing every variable it needs. Copy it to `.env` (server) or `.env.local` (client) and fill in values. Real `.env` files are ignored by Git and must never be committed.

### API layout

```
server/
  src/
    app.js          Express app: security headers, CORS allowlist, JSON body limit, routes
    server.js       Starts the app and connects to MongoDB
    config/         Environment variables (env.js) and database connection (db.js)
    routes/         Route files, mounted under /api (health, auth, admin including user management, news, external news, radio, media, tracks, playlists, CMS articles, live updates, weather and markets)
    controllers/    Request handlers (health, auth, admin, users, news, external news, radio, media, CMS articles and live updates; tracks, playlists, weather and markets are handled in their route files)
    middleware/     Error handling, JWT authentication, role-based authorisation, input validation, Origin validation and per-IP rate limits
    models/         Mongoose schemas (User, UserChange, RefreshSession, LoginAttempt, Category, Article, ExternalArticle, Station, Media, Track, Playlist, LiveStory and LiveUpdate)
    services/       External news client and scheduled refresh (T2.22); Radio Browser client (T2.01); stream proxy (T2.03); song titles (T2.02); CMS article workflow (T2.10); weather client (T2.25); blob storage and media reference/removal services (T2.12); market figures from central banks and treasuries (T2.24); user accounts, roles and suspension (T2.28); live stories and updates (T3.01); real-time events (T3.05)
    utils/          JWT tokens, cookies, refresh sessions, login throttling, client IP normalisation, HTML sanitising and news search parameters (T2.14)
  scripts/          One-off scripts such as the database seed
  integration/      Tests against a real MongoDB (and Azurite) run in CI: authentication and security (T1.12/T1.24), CMS, CMS and media, news search (T2.14), user accounts (T2.28) and live updates (T3.01)
  docs/             API documentation, including the OpenAPI contract
  tests/            Jest and Supertest tests
```

The `controllers`, `models` and `scripts` folders each have a short README describing their files.

## Authentication and session security (T1.09)

### JWT configuration

The API requires two separate JWT signing secrets:

- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`

Both secrets must contain at least 64 characters and must be different.

Generate each secret separately using:

```bash
node -e "console.log(require('node:crypto').randomBytes(64).toString('hex'))"
```

Configure the generated values in `server/.env`.
Never commit or share real signing secrets.

### Authentication endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| POST | `/api/auth/register` | Register a Reader account |
| POST | `/api/auth/login` | Authenticate and issue cookies |
| POST | `/api/auth/refresh` | Rotate authentication tokens |
| POST | `/api/auth/logout` | Revoke refresh session and clear cookies |
| GET | `/api/auth/me` | Retrieve the authenticated user |

### News endpoints (T1.13, breaking filter added in T1.21)

Public and read-only; no login needed. Only published articles are returned.

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/categories` | List categories in navigation order |
| GET | `/api/articles?category=&page=&limit=&breaking=&q=&days=` | List published articles, newest first; `q` finds articles that contain every word and `days` keeps the last 1 to 365 days (T2.14); filter by category slug; `limit` 1 to 100 (default 10); `breaking=true` returns only breaking news (any other value returns 400) |
| GET | `/api/articles/{id}` | Read one published article (404 if missing or not published) |

### CMS article management (T2.10)

The CMS API provides protected editorial workflows for creating,
editing, publishing, unpublishing and deleting articles.

| Method | Endpoint | Allowed roles | Description |
| --- | --- | --- | --- |
| GET | `/api/admin/articles` | Admin, Editor | List articles with filtering, search and pagination |
| POST | `/api/admin/articles` | Admin, Editor | Create a draft article |
| GET | `/api/admin/articles/:id` | Admin, Editor | Retrieve an article for editing |
| PATCH | `/api/admin/articles/:id` | Admin, Editor | Update an existing article |
| POST | `/api/admin/articles/:id/publish` | Admin, Editor | Publish a draft or unpublished article |
| POST | `/api/admin/articles/:id/unpublish` | Admin | Unpublish a published article |
| DELETE | `/api/admin/articles/:id` | Admin | Permanently delete an eligible article |
| GET | `/api/admin/users?role=&search=&page=&limit=` | Admin | List and search user accounts: name, email, role and suspension only |
| PATCH | `/api/admin/users/:id` | Admin | Change a user's role; 409 for the last Admin |
| PUT | `/api/admin/users/:id/suspension` | Admin | Suspend an account for a number of days, or with no end date |
| DELETE | `/api/admin/users/:id/suspension` | Admin | Lift a suspension |
| DELETE | `/api/admin/users/:id` | Admin | Delete an account permanently |

**Editorial rules and security:**

- All CMS endpoints require an authenticated Admin or Editor session.
- Readers and unauthenticated visitors cannot access protected CMS endpoints.
- All write operations require Origin validation and appropriate permissions.
- Article HTML is sanitised server-side using DOMPurify.
- Content that becomes empty after sanitisation is rejected.
- Only published articles are accessible through the public news API.
- Published articles must be unpublished before permanent deletion.
- Original article authorship is preserved during editing.
- Editorial history retains the latest 50 entries and records the most recent editor.
- Transactional media reference protection prevents broken image references.
- Successful permanent deletions generate structured audit logs.
- Automatic scheduled publication is planned for T3.07.

The API contract and response schemas are documented in
[OpenAPI](server/docs/openapi.yaml).

The implementation is covered by unit tests and real MongoDB
replica-set integration tests. All 54 CMS integration tests
passed in CI before PR #84 was merged.

Article creation, preview, publication, unpublication and
permanent deletion were verified on HTTPS staging on
18 December 2026. See the
[CMS staging verification evidence](docs/test-evidence/sprint-2/t2.10-cms-staging.md).

### Private media storage (T2.12)

Core API for authorised Admins and Editors; storage defaults to disabled until configured.

| Method | Endpoint | Description |
| --- | --- | --- |
| POST | `/api/media` | Multipart upload (`file`, optional `kind` and `altText`); requires allowlisted Origin; returns 201 |
| GET | `/api/media?kind=&search=&page=&limit=` | Active media list, literal filename search, default 10 per page (maximum 50) |
| GET | `/api/media/{id}` | Media metadata and a fresh read-only signed URL |
| DELETE | `/api/media/{id}` | Permanent deletion (T2.13); requires allowlisted Origin; 409 while an article or track uses the file |

- Images: JPEG, PNG and WebP, 5 MiB limit. Audio: MP3, 20 MiB parser ceiling (use files below the ceiling until exact boundary acceptance is verified). MIME type, binary signature and extension must match.
- Files live in a private container; MongoDB stores metadata. Clients store Media IDs, not SAS URLs. Public published-article responses use signed `imageUrl` or null if no active image can be signed. Signed responses use `Cache-Control: no-store`.
- Azure SAS URLs are HTTPS-only, read-only and valid for 15 minutes from generation. The runtime managed identity obtains a delegation key cached per server process; concurrent requests share key retrieval. Local Azurite uses its development key.
- Configure `AZURE_STORAGE_MODE`, `AZURE_STORAGE_ACCOUNT_NAME` and `AZURE_STORAGE_CONTAINER` in the existing local `server/.env` or App Service settings. See [local media setup and tests](server/docs/media-setup.md) and [staging configuration](docs/staging.md). Applied and checked on staging on 13/12/2026 ([T2.12 staging evidence](docs/test-evidence/sprint-2/t2.12-media-staging.md)).
- The CMS media library (`/admin/media`, T2.13) lists, searches and deletes files. Browser check: `client/e2e/media.cjs`. Its upload form (T2.26) is also in the article editor.
- The article editor (`/admin/edit`, T2.11) writes, previews and publishes articles; `/admin/articles` lists them. Browser check: `client/e2e/editor.cjs`. The editor code loads only on that page.
- The Users page (`/admin/users`, T2.28) lets an Admin find an account by role, change the role, and suspend or delete the account. Browser check: `client/e2e/users.cjs`.

### Live updates (T3.01)

Short updates on a developing story, posted in the CMS (T3.28). Readers fetch them, and the API also sends them as real-time events (T3.05): `breaking-news`, `live-update` and `live-story`, with Socket.IO over HTTPS long-polling at `/api/socket.io`. Readers only listen. The events are described in [openapi.yaml](server/docs/openapi.yaml) under `/socket.io`. No page uses them yet (T3.02, T3.06).

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/live-stories?status=&page=&limit=` | Public | Stories, newest first |
| GET | `/api/live-stories/:id` | Public | One story |
| GET | `/api/live-stories/:id/updates?before=&after=&limit=` | Public | Updates of a story; `before` loads older ones, `after` the ones a reader missed |
| POST | `/api/admin/live-stories` | Editor, Admin | Open a story |
| PATCH | `/api/admin/live-stories/:id` | Editor, Admin | Change the title or linked article; close or reopen the story |
| POST | `/api/admin/live-stories/:id/updates` | Editor, Admin | Post an update |

### External news (T2.22)

Current headlines from The Guardian Open Platform for the six categories (plus two home-page feeds, World and Australia), shown below the portal's own articles on each category page. Each headline opens the full article on the portal at `/guardian/<content ID>`.

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/external-news?category=&limit=&q=&days=` | Current headlines, newest first, without the body; `q` and `days` search as above; `category` is one of the six category slugs or the home-page feeds `world` and `australia` (the six categories when left out); `limit` 1 to 50 (default 10). Returns an empty list, not an error, when the feed is unavailable |
| GET | `/api/external-news/article?id=` | One article with its sanitised body. Uses the stored copy, or fetches the article from the provider once (within a daily limit) and stores it for less than 24 hours. 403 if the article is outside the key's tier (see below); 404 if the provider has no readable article; 503 if it cannot be fetched now |

- **Key on the server only.** `GUARDIAN_API_KEY` is set in App Service settings (and in `server/.env` locally). Without it the feature is off and the endpoint returns an empty list. Requests that contain the key are never logged or returned in errors.
- **Scheduled, not per visitor.** The server refreshes all eight feeds (six categories plus the World and Australia home-page feeds) every `EXTERNAL_NEWS_REFRESH_MINUTES` (default 40, so 288 requests a day), and the category lists read the stored copies only. Opening an article that is no longer stored fetches it once, up to `EXTERNAL_NEWS_ON_DEMAND_DAILY_LIMIT` a day (default 150, and at most 30 for each address), so the refresh keeps most of the daily quota and the article page cannot be used to exhaust it.
- **Open Platform terms.** Each article (headline, trail text, byline, body, thumbnail link, link to the original and publication time) is stored for less than 24 hours, then deleted. The article page shows the headline, byline and body unchanged, the copyright notice, a credit link to the original and "Powered by The Guardian". The terms ask for the official "Powered by The Guardian" logo; the pages show the attribution as text until the logo file is added. See the [data model](docs/architecture/data-model.md), Section 3.14.
- **Free key tier.** The developer key only reaches recent Guardian articles; an older one answers HTTP 403 ("not permitted ... via your current user tier"), confirmed on 10/12/2026 with a 24/11/2026 article. Everything in the category lists is recent, so it opens in full on the portal. An older article reached another way (for example a link inside an article body) shows "This article can only be read on The Guardian" with a link to the original, and the same article is not requested again that day.
- **Sanitised body.** The server keeps only text formatting, links, figures and `https` images (DOMPurify allow-list in `server/src/utils/sanitizeHtml.js`, shared with CMS articles since T2.11) before storing the body, and the browser cleans it again with DOMPurify before showing it. Scripts, iframes, embeds, styles and event handlers never reach the page.
- **Category mapping.** Sports uses the Guardian `sport` section; Business, Technology and Travel use the sections of the same name; Entertainment uses `culture`; Health uses the `society/health` tag; World uses `world` and Australia uses `australia-news` (home page only). Live blogs, galleries and other items with no article body are not listed. After setting a key, run `npm run news:check -w server` to confirm that every category returns headlines.

### Radio stations (T2.01)

Live radio comes from the public [Radio Browser](https://www.radio-browser.info) directory, searched through the API, plus a featured list an Admin picks (decision Q7). Visitors need no login.

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/radio/stations?q=&tag=&country=&limit=&offset=` | Directory search, most-clicked first; `q` part of the name, `tag` a genre, `country` a two-letter code; `limit` 1 to 50 (default 20), `offset` 0 to 1000. 503 when Radio Browser cannot be reached |
| GET | `/api/radio/stations/featured` | The featured list in order, from the database, so it still works when Radio Browser is down |
| POST | `/api/radio/stations/{id}/click` | Counts a listener starting a station (Radio Browser asks for this). Always 204 after validation |
| POST | `/api/admin/radio/stations` | Admin only: add a featured station by its Radio Browser UUID (`radioBrowserUuid`, optional `featuredOrder`). The server looks up the station's details itself |
| DELETE | `/api/admin/radio/stations/{id}` | Admin only: remove a featured station |
| GET | `/api/radio/stream/{id}` | HTTPS stream proxy (T2.03): relays the audio of a station with no working HTTPS. Opened by the player from `proxyStreamUrl`. 404 for a station the site has not shown, 400 for an https or HLS station, 502 when the station cannot be reached, 503 when 20 streams are already relayed, or 5 for the same address |

- **HTTPS only.** Every `streamUrl` is `https`, so the site never requests `http` content. An `http` stream on the default port is rewritten to `https` (`streamUpgraded: true`), because 12 of 15 such stations served HTTPS in the T1.16 spike; if it does not play, the player uses `proxyStreamUrl`. Stations on an IP address or a non-standard port have `streamUrl: null` and play only through `proxyStreamUrl`. HLS over `http` is left out. Logos are kept only when they are `https`.
- **Stream proxy (T2.03).** The browser sends only the station ID; the server looks the station up in Radio Browser and relays its own `http` address, so it is not an open proxy. It connects only to public IP addresses (no private, loopback or cloud metadata addresses), does not follow redirects, relays only audio types, reads SHOUTcast's `ICY 200` answers, and frees a stream after 30 s of silence. Static Web Apps ends every `/api` request after 45 seconds, so on Azure `STREAM_PROXY_ORIGIN` points `proxyStreamUrl` at the App Service's own address (`docs/staging.md`).
- **Radio Browser usage rules.** The server finds Radio Browser's servers through the `_api._tcp.radio-browser.info` DNS record (falling back to `all.api.radio-browser.info`), tries up to three in random order, sends the User-Agent `TheKKFactor/0.1.0`, asks only for stations that passed the last check (`hidebroken`), and caches each search for 5 minutes. No key is needed.
- **Clicks.** Radio Browser counts one click per IP address per station per day, and all clicks come from the server, so the server sends at most one click per station per day, and only for stations a recent search returned or the featured list holds, so made-up IDs cause no request to Radio Browser.

### Security features

- Bcrypt password hashing with 12 salt rounds.
- JWT access tokens expire after 15 minutes.
- Refresh tokens expire after seven days. A session ends seven days after login, however often it is refreshed (T2.15).
- Separate JWT signing secrets.
- HttpOnly cookies with SameSite=Lax.
- Secure cookies enabled in production.
- Refresh token rotation and server-side session revocation.
- Signed, stable session identifiers preserved during refresh token rotation.
- SHA-256 hashed refresh tokens stored in MongoDB.
- Refresh token reuse detection: an older refresh token presented for a live session ends that session, unless the session was rotated in the last 30 seconds (two tabs refreshing at once) (T2.15).
- The client refreshes the tokens once and retries when a request gets 401, so a page left open past 15 minutes keeps working (`client/src/lib/api.js`, T2.15).
- CSRF Origin allowlist validation.
- Independent email and IP-based login throttling.
- Five failed login attempts per email address trigger a 15-minute cooldown.
- Twenty failed login attempts per IP address trigger a 15-minute cooldown.
- Each attempt is counted atomically before the password is checked, so parallel requests get at most five password checks per email address (T2.15). A successful login gives back its IP attempt and clears the email counter, unless other failures were counted after it.
- HTTP 429 responses include a Retry-After header.
- Per-IP rate limits (T2.15; built on express-rate-limit since the T1.20 audit, with `RateLimit` and `RateLimit-Policy` headers): 3,000 requests a minute on every API route, 60 registrations an hour, 30 radio searches, 30 radio stream starts, 30 now-playing requests, 30 weather requests with a location and 30 Guardian article requests a minute, each counted separately.
- Security headers (T2.15): a Content-Security-Policy without inline code, HSTS, frame, referrer and permissions policies on the site; a deny-all CSP on the JSON API. Details in [docs/staging.md](docs/staging.md) Section 3.
- MongoDB unique and TTL indexes.

### Frontend integration

Authentication requests must include credentials when cookies
are required. Authentication POST requests require an Origin
header matching the configured allowlist.

JWT tokens are managed through HttpOnly cookies rather than
browser localStorage.

Article bodies arrive from the API as HTML. The article page cleans them with
DOMPurify and an allow-list of formatting tags before display
(`client/src/lib/articleHtml.js`, PR #58). This is an extra layer: the API
already sanitises article HTML on create, edit and publish (T2.10, tested in T2.11).

### Security considerations

Since PR #69 (issue #67), each access token carries its session ID and the API rejects it as soon as that session is revoked or expires, so logout ends access immediately even if the browser still sends the old cookie. Retested on staging for the Reader (07/12/2026) and the Editor and Admin (09/12/2026); see [US-03 test evidence](docs/test-evidence/sprint-1/us-03.md), ST10.

Refresh tokens contain a signed, stable session identifier
that is preserved during token rotation. Logout revokes the
session by its identifier and associated user ID, preventing
further refreshes even when logout and token rotation occur
concurrently.

A previously rotated but still valid refresh token can revoke
its own session but cannot be used to obtain new tokens.

Until T2.15, simultaneous login requests could exceed the
failure limits (six returned HTTP 401 in a local T1.09 test).
Attempts are now counted before the password is checked, and
ten parallel wrong logins give exactly five 401 and five 429
answers in the CI integration tests.

Production deployments require HTTPS, secured MongoDB access,
separate JWT signing secrets and NODE_ENV=production.

Azure staging diagnostics (PR #39) confirmed that requests pass
through Static Web Apps and App Service before reaching Express.

The T1.09 follow-up configures two trusted proxy hops in production
and normalises client IP addresses before generating hashed login
counter keys. IPv4 source ports, bracketed IPv6 and IPv4-mapped
IPv6 addresses are handled consistently.

Regression testing confirms that changing source ports do not
bypass the per-IP login limit and spoofed entries preceding the
trusted Azure proxy chain are ignored.

Direct App Service access must remain restricted to the linked
Static Web App. The fix was merged in PR #41 and deployed to
staging on 05/12/2026; the ST06 staging retest passed on 05/12/2026 and is reported in the [T1.27 security test summary](docs/test-evidence/sprint-1/t1.27-security-summary.md).

See [T1.09 trusted proxy test evidence](docs/test-evidence/sprint-1/t1.09-trusted-proxy.md).

### Testing

Current status (28/12/2026, `main` at `1ebcb4b`, Node 24.15): locally, `npm test` passes 1,065 server tests with 23 skipped, across 47 of 56 test suites (the 9 skipped suites need a database or Azurite and run only when their variables are set), and 98 client tests (`client/src/lib/*.test.js`, Node's built-in test runner, run by the same command; jsdom, a client dev dependency, gives the HTML cleaner test a DOM). CI also runs the skipped suites with MongoDB and Azurite, then the article cover test from upload to deletion (`server/integration/cmsMedia.integration.cjs`) and the media isolation check (`server/docs/media-setup.md`). Browser checks (`client/e2e/`) run in their own workflow, `.github/workflows/browser.yml`, on every pull request. Other front-end changes are checked on staging (axe scans, responsive checks and Lighthouse runs recorded in the US-04 and Sprint 2 evidence). The counts in the task sections below are the figures recorded when each task was merged.

T1.09 local verification at merge (30/11/2026) included:

- 72 passing automated tests across six test suites.
- Manual authentication and API security testing.
- Independent MongoDB email and IP throttling verification.
- Simultaneous login request testing.
- Refresh-before-logout and logout-before-refresh verification.
- Five successful concurrent logout and refresh HTTP test rounds.
- Zero lint warnings and errors.

Run backend tests using:

```bash
npm run test -w server -- --runInBand
```
### Role-based access control (T1.11)

The backend implements reusable role-based access control
(RBAC) middleware for protected API endpoints.

- Supports Admin, Editor and Reader roles.
- Authentication is performed before authorisation.
- Permissions are determined by the user's current MongoDB role.
- Client-supplied roles and JWT role claims are not trusted.
- Unauthenticated requests return HTTP 401.
- Users with insufficient permissions receive HTTP 403.
- Invalid, expired and manipulated JWTs are rejected.
- Role changes take effect on subsequent protected requests
  without requiring a newly issued access token.

#### Protected endpoint

| Endpoint | Admin | Editor | Reader | Unauthenticated |
| --- | --- | --- | --- | --- |
| GET /api/admin/access | 200 | 200 | 403 | 401 |

#### T1.11 local verification

- 18 dedicated automated RBAC tests passed.
- 144 automated tests passed across nine test suites,
  with one opt-in integration test skipped by default.
- Real MongoDB 8.0.38 and HTTP permission testing passed.
- Admin and Editor access returned HTTP 200.
- Reader access returned HTTP 403.
- Unauthenticated access returned HTTP 401.
- Manipulated JWT role claims returned HTTP 401.
- Admin-to-Reader demotion correctly revoked privileged
  access while using the same access token.
- Temporary synthetic test accounts were removed.
- Zero lint warnings and errors.
- 145 automated tests passed across ten test suites
  with RUN_AUTH_INTEGRATION=1 enabled.
- All three native MongoDB authentication integration
  test cases passed (TC-03-01, TC-03-02 and TC-03-04).
- Frontend production build completed successfully.
- Zero skipped or failed tests in the integration-enabled run.

The reusable authorisation middleware provides the foundation
for the protected CMS and administrative endpoints.

Staging verification passed on 02/12/2026: Reader 403, unauthenticated 401, Admin and Editor 200 (see [US-03 test evidence](docs/test-evidence/sprint-1/us-03.md)).

### Real MongoDB authentication integration tests (T1.12 and T1.24)

The existing mocked unit and API tests run with `npm test`. The additional
real-database suite covers TC-03-01 to TC-03-07, TC-03-09, the admin-endpoint part of TC-03-08 and the local part of TC-03-10 in the
[Sprint 1 test plan](docs/test-plan.md). CI enables it with
`RUN_AUTH_INTEGRATION=1` and a disposable MongoDB 8.0 service, the same release series as staging Atlas.

For local verification, start MongoDB with `npm run db:up` and wait until
the container is healthy. Then run from the repository root:

```bash
RUN_AUTH_INTEGRATION=1 npm run test -w server -- --runInBand
```

On Windows PowerShell:

```powershell
$env:RUN_AUTH_INTEGRATION = '1'
npm run test -w server -- --runInBand
Remove-Item Env:RUN_AUTH_INTEGRATION
```

The suite connects only to localhost:27017, creates a uniquely named test
database and drops only that database on completion. It uses synthetic
accounts and randomly generated signing secrets, never staging credentials.
If enabled but MongoDB is unavailable, the suite fails rather than silently
skipping. Without the opt-in variable the real-database suite is skipped.
The native integration file enables production-mode settings (`env.isProduction = true`) for all tests, including secure cookie flags and sanitised errors. It does not connect to a production database.

T1.24 adds cookie attribute checks, email throttling and simulated cooldown recovery, IP throttling across distinct emails, expired access tokens and refresh replay rejection, current database role enforcement (including demotion using the same token), unauthenticated access rejection and a controlled local server error. All nine native cases passed in [CI run 46760739320](https://github.com/ed1thub/the-kk-factor/actions/runs/46760739320). The T1.09 follow-up (PR #41) adds a tenth case for the per-IP limit behind the Azure proxy chain, and PR #69 adds an eleventh for ST10 (logout ends the session, issue #67). HTTPS staging results from 02/12 and 03/12/2026 are recorded in [US-03 test evidence](docs/test-evidence/sprint-1/us-03.md).

See [API documentation](server/docs/README.md) and the
[OpenAPI contract](server/docs/openapi.yaml) for further details.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you open your first branch. Testing and quality rules are in [docs/test-plan.md](docs/test-plan.md) and [docs/definition-of-done.md](docs/definition-of-done.md). In short: never commit to `main` directly, create one branch per task, and open a pull request that fills in the template.
