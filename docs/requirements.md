# Requirements (T1.04)

The KK Factor: Online News Portal (BN304, Group G1_Mel). Task T1.04 (US-02): requirements validation with the client and backlog refinement.

**Status:** confirmed with the client, Dr Osamah A. Mahdi (Product Owner); recorded 29/11/2026; updated 06/12/2026 (Section 8), 09/12/2026 (NFR-02 and NFR-03 status; a proposed change in Section 8), 11/12/2026 (Section 7 wireframe note; Section 8 implementation note), 12/12/2026 (NFR-04 status), 22/12/2026 (Section 5 role management and saved articles, Section 8 changes, new Section 9), 23/12/2026 (search and role management: FR-07, Sections 5, 8 and 9) and 23/12/2026 in the T1.20 audit (FR-10 and FR-11 added for US-15 and US-16, NFR-08 status, Section 8 in date order, Section 9 updated) and 28/12/2026 in the T3.24 repository audit (FR-08, NFR-05 to NFR-07 status, Sections 1, 2, 5, 8 and 9).

This document is the requirements baseline for the project. It traces every requirement to the project proposal and the approved backlog, and records the decisions the client made on the points the proposal left open (Section 6). Design and build tasks start from it, in particular T1.06 (data model), T1.07 (wireframes), T1.13 (news API) and the Sprint 2 and 3 stories.

## 1. Sources

| Source | Used for |
| --- | --- |
| Project proposal, "THE KK FACTOR - ROULA KRIKELLIS": Design and Development of an Online News Portal with Live Radio, Music Player, and Live News Streaming | Objectives O1 to O6, scope of work, deliverables |
| Assignment 1 sprint plans (G1_Mel), approved baseline | User stories US-01 to US-14, acceptance criteria, risk register |
| Sprint 1 plan (G1_Mel) | Sprint 1 tasks, owners and dates |
| [OpenAPI contract](../server/docs/openapi.yaml) (T1.22) | Sprint 1 endpoints, roles and error codes |
| [Staging environment](staging.md) (T1.18, T1.19) | Hosting, network and security setup |

Proposal objectives used for tracing:

- **O1** News portal with categories, search and real-time updates
- **O2** Live radio streaming
- **O3** Music player with playlists, audio controls and background playback
- **O4** CMS for articles, media and live content schedules
- **O5** Responsive UI/UX on all devices
- **O6** Scalability and security, including user authentication and role management

## 2. Scope decisions confirmed with the client

| Topic | Decision | Objective |
| --- | --- | --- |
| Live news streaming | Real-time breaking-news updates and a live updates feed with Socket.IO. Transport changed on 06/12/2026 (see Section 8): Socket.IO over HTTPS long-polling through `/api`, instead of WSS. | O1 |
| Live radio | Public radio sources (Radio Browser API, Icecast/SHOUTcast streams). HTTPS streams play directly; HTTP-only stations go through a server-side HTTPS proxy. | O2 |
| Music | The client supplies no music. The player uses a small set of royalty-free demo tracks, with the licence source recorded for each track. The ten tracks used are under CC BY 4.0: free to use with credit, but not free of copyright (wording corrected on 28/12/2026). | O3 |

Technology choices from the approved baseline: React (Vite) front end, Node.js/Express API with Socket.IO, MongoDB Atlas, Azure Static Web Apps, App Service and Blob Storage, GitHub Actions for CI/CD.

## 3. Functional requirements

Eleven functional requirements cover the four product objectives (O1 to O4) and authentication and role management (O6). FR-01 to FR-09 map to the approved baseline stories. FR-10 and FR-11 come from stories added in Sprint 2 (US-15 from the Product Owner's requests at the Sprint 1 Review, US-16 from the T1.20 audit); their acceptance criteria are proposed and not yet confirmed by the Product Owner.

| ID | Requirement | Objective | Story | Sprint | Acceptance criteria (approved baseline) |
| --- | --- | --- | --- | --- | --- |
| FR-01 | Secure login with role-based access (Admin, Editor, Reader) | O6 | US-03 | 1 | Passwords hashed with bcrypt; tokens in httpOnly cookies; login throttled after five failures; Readers refused (HTTP 403) on admin APIs |
| FR-02 | Browse news by category and read articles | O1 | US-04 | 1 | Responsive at 360, 768 and 1280 px; Lighthouse performance score of 80 or more; regression and axe scans pass |
| FR-03 | Live radio directory and playback | O2 | US-05 | 2 | Playback starts within 5 s; three automatic reconnection attempts; no mixed-content warnings |
| FR-04 | Music player with playlists and background playback | O3 | US-06 | 2 | Playback continues across pages; playlists persist; keyboard-operable |
| FR-05 | CMS article workflow (draft, preview, publish) | O4 | US-07 | 2 | Draft, preview and publish work end to end; XSS payloads stripped; Editor and Admin only |
| FR-06 | Media upload and library | O4 | US-08 | 2 | Type and size validated; private Blob Storage with time-limited SAS URLs |
| FR-07 | Keyword search with filters | O1 | US-09 | 2 | Results in under 1 s across 1,000 articles; filters can be combined |
| FR-08 | Live news streaming: breaking-news ticker and live updates page | O1 | US-11 | 3 | Ticker shown within 2 s of publishing; live updates page with LIVE badge; real-time delivery over HTTPS (Socket.IO long-polling, changed from WSS on 06/12/2026, see Section 8) with automatic reconnection and replay of missed updates |
| FR-09 | Scheduling of shows, live coverage and articles | O4 | US-12 | 3 | Overlapping slots rejected; scheduled items publish within 1 min |
| FR-10 | Home page with current news per category from a news API, weather and markets | O1, O5 | US-15 | 2 | Proposed in the Sprint 2 plan, not confirmed: each of the six categories shows current news from the news API (Guardian Open Platform) with source and link; the home page leads with developing and most recent stories; Business shows stock, gold and ETF prices with their source; weather forecast beside the date (Melbourne by default); API keys stay on the server. Changes proposed since then (no developing-news strip, markets on the home page with different figures) are in Section 8 |
| FR-11 | Admin manages user accounts and roles | O6 | US-16 | 2 | Proposed, not confirmed: an Admin lists and searches accounts; changes a role between Reader, Editor and Admin; Editors and Readers get 403 and visitors 401; the last Admin cannot be demoted; a change applies on the next request; every change is recorded |

The design work itself is US-02 (Sprint 1): client sign-off on key wireframes, reviewed ERD, topology and workflow diagrams, and a spike report on radio streaming and real-time messaging.

## 4. Non-functional requirements

| ID | Area | Target | Story | Status |
| --- | --- | --- | --- | --- |
| NFR-01 | Delivery | Pull requests merge only when CI passes; staging deploys automatically over HTTPS within 10 minutes | US-01 | Met: merge to live in 2 min 0 s ([TC-01-05](test-evidence/sprint-1/us-01.md)) |
| NFR-02 | Responsive UI (O5) | Layouts work at 360, 768 and 1280 px widths | US-04 | Met: TC-04-03 passes at all three widths and on a real phone ([US-04 evidence](test-evidence/sprint-1/us-04.md)) |
| NFR-03 | Front-end performance | Lighthouse performance score of 80 or more | US-04 | Met: median 100 on staging after the #60 fix (TC-04-04, [US-04 evidence](test-evidence/sprint-1/us-04.md)) |
| NFR-04 | Security baseline (O6) | Security headers rated grade A; login endpoints rate-limited; CI fails on high-severity vulnerabilities; designed against the OWASP Top 10 | US-10 | Met on staging, awaiting Product Owner acceptance: securityheaders.com grade A+ on 11/12/2026 and login throttling plus per-IP rate limits ([T2.15 evidence](test-evidence/sprint-2/t2.15-security-hardening.md)); CI fails on high or critical `npm audit` findings and CodeQL alerts since 12/12/2026, and the 25 CodeQL alerts raised on the existing code are fixed or recorded with a reason ([T2.16 evidence](test-evidence/sprint-2/t2.16-dependency-and-code-scanning.md), Section 2.1); STRIDE and OWASP mapping in the [threat model](security/threat-model.md) |
| NFR-05 | Load and scalability (O6) | 200 concurrent users with 95th-percentile response under 500 ms; no high-risk ZAP alerts | US-13 | Not measured yet: load test T3.12 and ZAP scan T3.11 (Sprint 3) |
| NFR-06 | Accessibility (O5) | WCAG 2.2 AA checks pass; no critical axe issues | US-13 | In part: axe scans of the Sprint 1 and 2 pages show no critical issues ([T2.21](test-evidence/sprint-2/t2.21-staging-regression.md)); the full WCAG 2.2 AA check is T3.17 and T3.22 (Sprint 3) |
| NFR-07 | Operations | HTTPS in production on App Service and Static Web Apps; scheduled backups with a tested restore; admin guide delivered | US-14 | In part: production runs over HTTPS since 27/12/2026 ([T3.14](test-evidence/sprint-3/t3.14-production.md)) and the [admin guide](admin-guide.md) is written ([T3.16](test-evidence/sprint-3/t3.16-admin-guide.md)); backups and the restore test are T3.18 |
| NFR-08 | Licensing | Every music track has a recorded licence source | US-06 | Met: all ten demo tracks record their source page and CC BY 4.0 attribution (TC-06-04, [T2.05 evidence](test-evidence/sprint-2/t2.05-demo-seed.md)) |

## 5. User roles and access

Reading news needs no account. Logging in adds saved playlists and saved articles for Readers, and the CMS for Editors and Admins.

| Role | How they get it | Can do | Basis |
| --- | --- | --- | --- |
| Visitor (not logged in) | No account | Browse categories and read published articles; listen to live radio and use the music player | Public endpoints in the OpenAPI contract; decision Q4 |
| Reader | Public registration; every new account is a Reader | Everything a visitor can, plus playlists and news articles saved to the account | US-03 is a prerequisite for playlists; US-06: playlists persist; decision Q5 |
| Editor | Assigned by an Admin | Create, edit, preview and publish articles; upload media; post live updates | US-07: Editor and Admin only; decisions Q1, Q6 and Q8 |
| Admin | Assigned by an Admin | Everything an Editor can, plus unpublish any article and manage users and roles | O6 role management; public registration can never assign Editor or Admin (OpenAPI contract); decision Q1 |

**Status (28/12/2026).**

- Managing users and roles was missing until 23/12/2026. It is now built: an Admin can list and search accounts, change roles, and suspend or delete accounts in the CMS (US-16, T2.28, [evidence](test-evidence/sprint-2/t2.28-user-role-management.md)). It is on staging. There, only deleting an account was done with a real Admin login (27/12/2026, [T3.14](test-evidence/sprint-3/t3.14-production.md), Section 7); the other actions were not tried, and the Product Owner still has to confirm its criteria.
- Saved articles are not built. They are in the Product Backlog and have no task (Section 7).

Sprint 1 check of these rules (US-03): `GET /api/admin/access` returns 200 for Admin and Editor, 403 for a Reader and 401 without a login.

## 6. Client decisions

The proposal leaves these ten points open. The team proposed an answer for each, and the client decided.

| # | Question | Team proposal | Client decision | Affects |
| --- | --- | --- | --- | --- |
| Q1 | Does an article need approval before it goes live, or can an Editor publish directly? | Editor writes a draft, previews it and publishes; an Admin can unpublish any article | Agreed | T1.05 CMS workflow, US-07 |
| Q2 | Which news categories should the portal launch with? | Client to provide the list | Six categories: Sports, Business, Health, Technology, Entertainment and Travel. Home is the front page; Breaking News is a page and ticker fed by the breaking flag (Q8). | T1.06, T1.07, T1.14 seed data |
| Q3 | Beyond title, summary, body, image, category, author and publish date, which article fields are needed? | Those seven fields only | Agreed | T1.06, T1.13 |
| Q4 | Can visitors use live radio and the music player without logging in? | Yes, both are public | Agreed | T1.07, US-05, US-06 |
| Q5 | What does a Reader account give beyond public access? | Playlists saved to the account | Playlists and news articles saved to the account | T1.06, T1.07, US-06 |
| Q6 | Can Editors upload media, or only Admins? | Editors and Admins | Agreed | T1.06, US-08 |
| Q7 | Radio: a curated list of stations chosen by an Admin, or the full Radio Browser directory with search? | Full directory with search and filters, plus Admin-picked featured stations | Agreed | T1.16 spike, US-05 |
| Q8 | Breaking news: does an Editor flag an article as breaking, or post short live updates separately? | Both: a breaking flag on articles and short live update posts | Agreed | T1.05, T1.06, US-11 |
| Q9 | Live content schedules: what is scheduled, and is the schedule shown to the public? | Radio shows, live coverage slots and article publish times; a public schedule page | Agreed | T1.06, US-12 |
| Q10 | Is there a logo or colour scheme for The KK Factor, and is English the only language? | Team designs a simple brand; English only | Layout inspired by major news portals such as BBC (structure and layout only; no BBC branding, logo or design assets). Team designs an original logo and colour scheme. English only. | T1.07 wireframes |

## 7. Backlog refinement

The 14 approved stories cover every requirement above except one new request from Q5: **Readers save news articles to read later**. Under change control it goes to the Product Backlog for the client to prioritise for Sprint 2 or 3; no Sprint 1 story changes. The other decisions refine details of existing stories only.

| Task | Builds on |
| --- | --- |
| T1.05 Architecture, topology and CMS workflow diagrams | Done: [docs/architecture](architecture/) follows Q1 and Q8 |
| T1.06 ER / data model | Done: [docs/architecture/data-model.md](architecture/data-model.md). User from T1.08; Article and Category from the OpenAPI contract and Q2, Q3; playlists and saved articles (Q5), media (Q6), stations (Q7), live updates (Q8) and schedules (Q9) |
| T1.07 Wireframes (five key screens) | Done: [docs/wireframes/](wireframes/) (Home, Category, Article, Login and Registration) follow FR-01, FR-02, the roles in Section 5 and Q2, Q4, Q10 |
| T1.23 Threat model | Done: [docs/security/threat-model.md](security/threat-model.md) |
| T2.18 Wireframes (Sprint 2 screens) | Drafted 12/12/2026, approved by the Product Owner at the 14/12/2026 workshop: [docs/wireframes/sprint-2.html](wireframes/sprint-2.html) (radio, music player, home page, Business market panel and CMS screens) follows US-05 to US-08 and US-15, and Q1, Q5, Q6, Q10 |

Changes to these requirements follow change control: a new request goes to the Product Backlog for the client to prioritise, and this document is updated when it is accepted.

The five Sprint 1 wireframes cover the public site and login. The CMS screens (US-07, US-08) and the radio and music player screens (US-05, US-06) need approved wireframes, as the Definition of Ready requires. These were deferred to Sprint 2 (T2.18). The Sprint 2 plan starts UI work on these screens only after T2.18 is signed off; the server tasks that need no screens (T2.01, T2.05, T2.12) started first. The Sprint 2 wireframes are in [wireframes/sprint-2.html](wireframes/sprint-2.html) (T2.18, drafted 12/12/2026). Dr Mahdi approved them at the 14/12/2026 workshop; see [the T2.18 evidence](test-evidence/sprint-2/t2.18-wireframes.md), Section 7.

## 8. Change log

| Date | Change | Reason | Approved by |
| --- | --- | --- | --- |
| 06/12/2026 | Live news transport: Socket.IO over HTTPS long-polling through the static web app's `/api` route, instead of WSS (Section 2 and FR-08). The 2 s ticker target, reconnection and replay of missed updates are unchanged. | Spike T1.17: Azure Static Web Apps carries only HTTP requests to the linked API, not WebSocket, and the API accepts only traffic through the static web app (ST14). Long-polling delivered 30 of 30 test updates with a median of 292 ms ([report](spikes/t1.17-realtime-messaging.md)). | Dr Osamah A. Mahdi (Product Owner), as reported by the team lead on 06/12/2026 |
| 09/12/2026 | Proposed: current news per category from an external news API (The Guardian Open Platform), read in full on the portal beside the portal's own articles (US-15, T2.22). The portal's own articles and CMS are unchanged. | Product Owner's request at the Sprint 1 Review on 07/12/2026 for news fetched from APIs for each category | Dr Osamah A. Mahdi (Product Owner) at the 14/12/2026 workshop, as reported by the team lead on 15/12/2026 (action A6). T2.22 was built ahead of that confirmation (PRs #76 to #78, merged 09/12/2026), because on 07/12 Dr Mahdi had asked to see the news fetched per category early, and the team planned to show it at the 14/12 workshop |
| 14/12/2026 | Proposed: US-15 weather widget (Open-Meteo, T2.25), the reader's own rounded location, requested on page load (Melbourne, named, when it is not available). | Sprint 2 weather proposal. On 15/12/2026 the team lead asked for location on load instead of a button, the provider credit in the footer and no on-page privacy note. | Product Owner confirmation pending. |
| 14/12/2026 | Proposed: the developing-news strip planned for the home page (T2.23) is removed. The Breaking News page and ticker stay. | Team lead's request on 14/12/2026 ([T2.23 evidence](test-evidence/sprint-2/t2.23-real-news-and-reading.md), request 11). | Product Owner confirmation pending. |
| 18/12/2026 | Proposed: now-playing song or programme titles on the radio page, read by the server from the station stream (FR-03 addition); station details shown in the now-playing bar instead of a separate panel; radio reached from a Listen live link in the header and the home page mini player. | Team lead's request on 18/12/2026 after the first radio page (T2.02). | Product Owner confirmation pending. |
| 21/12/2026 | Proposed: the music panel is removed from the home page; the menu opens the player. | Team lead's request on 21/12/2026 ([T2.06 evidence](test-evidence/sprint-2/t2.06-music-player.md)). | Product Owner confirmation pending. |
| 22/12/2026 | Proposed: a Close button on the player bar, which appears after the first play (the wireframe shows it always and has no Close button); the header link reads Live radio; the top stories can be swiped. | Team lead's requests on 22/12/2026 ([T2.07](test-evidence/sprint-2/t2.07-background-playback.md), [T2.02](test-evidence/sprint-2/t2.02-radio-page.md) and [T2.23](test-evidence/sprint-2/t2.23-real-news-and-reading.md) evidence). | Product Owner confirmation pending. |
| 22/12/2026 | Proposed: the playlist screen (T2.08) stays in Sprint 2 instead of moving to Sprint 3; the panel adds rename, delete, reorder and remove, and a choice of track and playlist, to the wireframe's Save to playlist button. | Team lead's request on 22/12/2026 ([T2.08 evidence](test-evidence/sprint-2/t2.08-playlists.md)). | Product Owner confirmation pending. |
| 22/12/2026 | Proposed: the market panel (T2.24) is on the home page instead of the Business page, and shows stock indexes, currencies and 10-year government bond yields instead of stocks, gold and ETFs. Indexes come from TradingView's widget, the rest from central banks and treasuries. | Team lead's request on 22/12/2026 ([T2.24 evidence](test-evidence/sprint-2/t2.24-markets-panel.md)). | Product Owner confirmation pending. |
| 23/12/2026 | Proposed: keyword search (US-09, T2.14) is built in Sprint 2 after all, instead of moving to Sprint 3. It also covers the Guardian stories the portal holds, and has category and publication time filters. | Team lead's request on 23/12/2026 ([T2.14 evidence](test-evidence/sprint-2/t2.14-article-search.md)). | Product Owner confirmation pending. |
| 23/12/2026 | Proposed: user and role management (US-16) is built in Sprint 2 as task T2.28. It includes suspending accounts (indefinitely or for a number of days) and deleting them permanently, which US-16 did not include. | Team lead's request on 23/12/2026; proposal objective O6 names role management and no task covered it ([T2.28 evidence](test-evidence/sprint-2/t2.28-user-role-management.md)). | Product Owner confirmation pending: priority and acceptance criteria. |

## 9. Status against the proposal objectives (28/12/2026)

What a reader or Editor can use on staging today, and what is missing. The Product Owner accepted US-01 to US-04 on 07/12/2026. No acceptance of a Sprint 2 story is recorded. Production runs the release of 27/12/2026 and has no articles, music or featured stations yet.

| Objective | Working on staging | Missing or open |
| --- | --- | --- |
| O1 News portal with categories, search and real-time updates | Six categories, portal and Guardian news, breaking news page and ticker, keyword search with category and time filters (US-09, [T2.14](test-evidence/sprint-2/t2.14-article-search.md)) | Real-time updates (US-11): Editors can open stories and post live updates in the CMS ([T3.01](test-evidence/sprint-3/t3.01-live-updates-api.md), [T3.28](test-evidence/sprint-3/t3.28-live-updates-screen.md)), and the API sends real-time events ([T3.05](test-evidence/sprint-3/t3.05-socket-io-server.md)), but the public live page (T3.02) is not built, and the ticker does not update by itself (T3.06); search time across 1,000 articles is measured locally only |
| O2 Live radio streaming | Station search, featured stations, HTTPS proxy, reconnect, song titles | HLS stations do not play in Firefox |
| O3 Music player with playlists, audio controls and background playback | Player, queue, shuffle, repeat, playback across pages, playlists for Readers, ten licensed demo tracks | Saving a playlist with a real Reader login on staging is not checked yet ([T2.08](test-evidence/sprint-2/t2.08-playlists.md)) |
| O4 CMS for articles, media and live content schedules | Article editor and list, preview, publish, unpublish, media library with upload, live updates screen | Schedules (US-12, Sprint 3); deleting an article has an API but no button |
| O5 Responsive UI/UX on all devices | Checked at 360, 768 and 1280 px and on an iPhone 12 | Safari on a Mac, Android for the Sprint 2 pages, and a real screen reader (T3.17) |
| O6 Scalability and security, with authentication and role management | Login, three roles enforced on the server, security headers, rate limits, scans in CI, Users page for Admins (US-16, [T2.28](test-evidence/sprint-2/t2.28-user-role-management.md)) | User management tried on staging with a real login only for deleting an account; #149 was approved by a teammate on 24/12/2026, after the merge, but has had no independent security test (T3.20); security event logging (ST16); load test and ZAP scan (US-13, Sprint 3) |
