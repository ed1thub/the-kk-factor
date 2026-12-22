# Architecture design notes (T1.05)

Task T1.05 (US-02). These notes explain the four diagrams in this folder: the target system architecture, the network and deployment topology of staging, the CMS editorial workflow and the CI/CD pipeline. The design covers all six proposal objectives and follows the requirements confirmed with the client in T1.04 ([docs/requirements.md](../requirements.md)).

| Diagram | Shows |
| --- | --- |
| `system-architecture.png` | Components of the full product, what is in place on staging and what is planned in which sprint |
| `network-topology.png` | Where each component runs, the trust boundaries and how traffic and deployments flow between them |
| `cms-editorial-workflow.png` | How Editors and Admins create, publish, schedule and unpublish articles, and how breaking news reaches readers |
| `ci-cd-pipeline.png` | How a change goes from a feature branch to staging |

The data model and ER diagram (T1.06) are in [data-model.md](data-model.md).

`system-architecture.png` was updated on 06/12/2026 to show the Sprint 1 components now in place on staging (public news pages, authentication and roles, news API) and the long-polling route found in spike T1.17.

**Note (23/12/2026, T1.20 audit).** `system-architecture.drawio` and `network-topology.drawio` were brought up to date on 23/12/2026: the Sprint 2 components and connections are shown as in place, the stream proxy route decided in T2.03 is shown, the Guardian, Open-Meteo, the central banks and treasuries and the TradingView widget are added, user management is in the CMS boxes, and the API runs Node 24. Socket.IO, schedules and live updates stay dashed (Sprint 3). The two `.png` files have not been exported again yet, so until they are, the images still show the 06/12/2026 state and the table below is the current status.

Each `.png` is exported from the `.drawio` file of the same name. To change a diagram, open the `.drawio` file in [diagrams.net](https://app.diagrams.net/), edit it, then export it again with File > Export as > PNG so the image and the source stay the same.

## 1. Components

| Component | Technology | Responsibility | Story (sprint) |
| --- | --- | --- | --- |
| Client | React (Vite) on Azure Static Web Apps | Public site (home, six categories, articles, breaking news, live updates, schedule), radio and music players, CMS screens | US-04 (S1), US-05 and US-06 (S2), US-07 (S2), US-11 (S3) |
| API | Node.js and Express on Azure App Service (Linux B1) | REST endpoints from the OpenAPI contract (`server/docs/openapi.yaml`) | US-03 and US-04 (S1), later stories |
| Authentication and roles | bcrypt, JWT access and refresh tokens in httpOnly cookies, login throttling, role checks | Login for Readers, Editors and Admins; Readers refused (403) on admin APIs; Admins change roles and suspend or delete accounts on the CMS Users page | US-03 (S1), US-16 (S2, T2.28) |
| Real-time updates | Socket.IO over HTTPS long-polling through `/api`, as tested in spike T1.17 and approved by the client instead of WSS (requirements change log, 06/12/2026) | Breaking-news ticker and live updates page | US-11 (S3) |
| Database | MongoDB Atlas (M0, AWS Sydney) through Mongoose | Users, articles, categories, playlists, saved articles, schedules, live updates | S1 onwards |
| Media storage | Azure Blob Storage, private container `media` | Article images and music tracks, shared through time-limited SAS URLs | US-08 (S2) |
| Radio sources | Radio Browser API, called only by the API (T2.01: station search, featured list, click counting); Icecast and SHOUTcast streams | Station directory and live audio | US-05 (S2) |
| External news | The Guardian Open Platform Content API, called only by the API with the key in App Service settings | Current headlines per category, refreshed every 40 minutes by default, and recent articles read in full on the portal (older ones link to the original, outside the free key's tier), stored for less than 24 hours ([data model](data-model.md), Section 3.14) | US-15 (S2); accepted by the Product Owner on 14/12/2026 |
| Weather | Open-Meteo, called only by the API (`GET /api/weather`); no key needed | Current weather in the header, for Melbourne or the reader's rounded location, cached for 10 minutes | US-15 (S2), Product Owner confirmation pending |
| Markets | Central banks and treasuries, called only by the API (`GET /api/markets`); TradingView's widget in a frame for stock indexes; no key needed | Currencies and 10-year yields (one figure per business day, refreshed at most every 6 hours) and indexes on the home page | US-15 (S2), Product Owner confirmation pending |

The client asked for one new feature in T1.04: Readers can save news articles. It is in the Product Backlog and is shown in the architecture under "Music and saved items".

## 2. Main data flows

1. **Reading news.** The browser loads the client from Static Web Apps. Calls to `/api/*` go to the same site and are forwarded to the linked App Service, which reads articles and categories from Atlas. No login is needed.
2. **Logging in.** Login returns httpOnly cookies. Because the API is linked to Static Web Apps, every `/api` call is same-site, so the cookies work in all browsers, including Safari on iPhone.
3. **Publishing.** An Editor writes a draft, previews it and either publishes it at once or sets a publish time; a scheduler publishes scheduled articles within one minute. If the article is marked as breaking, or an Editor posts a short live update, the API pushes it to browsers through Socket.IO, and the ticker updates within two seconds. An Admin can unpublish any article, which hides it and returns it to editing (see `cms-editorial-workflow.png`).
4. **Radio.** Stations come from the Radio Browser API, plus featured stations picked by an Admin. HTTPS streams play directly in the browser. HTTP-only streams are first tried as `https://`, and only stations with no working HTTPS go through an HTTPS proxy in the API, so the page never loads insecure content. The browser opens that proxy on the App Service's own address (Section 4), because Static Web Apps cuts every `/api` request off at 45 s.
5. **Media.** The API checks the type and size of each upload, stores it in the private container and gives the browser a time-limited SAS URL to read it.

## 3. Security decisions

| Decision | Reason |
| --- | --- |
| API linked to Static Web Apps; direct requests to the API return 401 | Same-site cookies for login, and only one public entry point |
| HTTPS only and TLS 1.2 minimum on App Service and Storage; FTP and basic-auth publishing off | Encrypts all traffic and removes password-based deployment |
| Atlas IP access list holds only the App Service outbound addresses; database user has `readWrite` on `kkfactor` only | The database is not reachable from the internet, and the API account cannot administer the cluster |
| Secrets only in App Service settings and GitHub environment secrets | No secrets in the repository; Gitleaks and push protection check every change |
| Deployments sign in with OpenID Connect as a managed identity with Website Contributor rights on the API only | No stored Azure password; the identity can manage only the API web app, and only from this repository's staging environment |
| Private media container with time-limited SAS URLs | Files cannot be listed or downloaded without a link issued by the API |
| Article HTML sanitised on the server when saved (US-07), and again in the browser before display (DOMPurify allow-list, PR #58) | Stops stored cross-site scripting; the browser layer protects readers even if a bad record reaches the database |
| HTTP-only radio streams proxied over HTTPS, only when the `https://` address fails (spike T1.16); the proxy route cannot sit behind the Static Web Apps `/api` path because of its 45 s request limit (spike T1.17) | Avoids mixed-content blocking and warnings (US-05) |

The network and security settings are recorded and verified in `docs/staging.md`.

## 4. Open design points

| Point | Settled by |
| --- | --- |
| Whether WebSocket traffic goes through Static Web Apps or straight to App Service | Settled. Spike T1.17 ([report](../spikes/t1.17-realtime-messaging.md)) found that Static Web Apps does not carry WebSocket and direct App Service access is restricted, so Socket.IO uses HTTPS long-polling through `/api/socket.io` (delivery median 292 ms, all messages within 0.65 s). The client approved long-polling instead of WSS (requirements change log, 06/12/2026) |
| How the HTTPS stream proxy handles the Icecast and SHOUTcast formats and CORS | Settled by spike T1.16 ([report](../spikes/t1.16-radio-streaming.md)): play `url_resolved` over HTTPS directly, try an `https://` rewrite of `http://` addresses next, and use the proxy only for stations with no working HTTPS; the proxy passes Icecast and SHOUTcast audio through unchanged and does not handle HLS. |
| How the browser reaches the HTTPS stream proxy | Settled in T2.03 (12/12/2026): the browser calls the App Service directly, and only `/api/radio/stream/*` is open there ([evidence](../test-evidence/sprint-2/t2.03-stream-proxy.md), Sections 1 and 4a; threat model E3 and D2). Background: spike T1.17 confirmed that Static Web Apps cuts every `/api` request off at 45 s, so a live stream relayed through `/api` would stop after 45 s, and the API refuses direct requests (ST14). The diagrams still draw the proxy path as planned |
| How many proxy hops sit in front of the API, so login throttling sees the real client IP | Settled in the T1.09 follow-up: two hops (Static Web Apps, then the App Service front end), confirmed with temporary staging logging (PR #39) and configured in PR #41 |
