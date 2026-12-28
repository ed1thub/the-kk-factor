# Staging environment (Azure)

Tasks T1.18 and T1.19 (US-01). This document records how the staging environment is built and secured. It contains no secrets: passwords, keys and connection strings live only in Azure App Service settings and in the GitHub `staging` environment secrets.

## 1. Architecture

```
Browser
  |  HTTPS
  v
Azure Static Web Apps (Standard)            serves the React client
  |  /api/* is proxied to the linked backend (same site for the browser)
  v
Azure App Service (Linux, B1, Node 24 LTS)  runs the Express API
  |  TLS, IP access list + database user
  v
MongoDB Atlas (M0, AWS Sydney)              database "kkfactor"

Azure Blob Storage (private container "media")  used by the media upload task (T2.12) in Sprint 2
```

**Why the API is linked to Static Web Apps.** The client and the API would otherwise sit on two different sites (`*.azurestaticapps.net` and `*.azurewebsites.net`). Browsers such as Safari block cookies on cross-site requests by default, so cookie-based login (T1.09) would fail on iPhones. Linking the API makes every `/api` call same-site, so authentication cookies work in all browsers and can use `SameSite=Strict` or `Lax`. A linked App Service also accepts only requests proxied through the static web app.

## 2. Resources

| Resource | Name | Region | Plan / SKU |
| --- | --- | --- | --- |
| Resource group | `rg-kkfactor-staging` | Australia East (metadata only) | |
| App Service plan | `asp-kkfactor-stg` | Australia Southeast | B1, Linux |
| App Service (API) | `kkfactor-api-stg-32326` | Australia Southeast | Node 24 LTS (Node 22 LTS until 13/12/2026) |
| Static Web App (client) | `swa-kkfactor-stg` | East Asia (content served globally) | Standard |
| Storage account | `stkkfactorstg32326` | Australia Southeast | Standard LRS, StorageV2, Hot |
| Database | Atlas cluster `kkfactor-staging` | AWS Sydney (ap-southeast-2) | M0 (free) |
| Deployment identity | Managed identity `id-kkfactor-deploy` | Australia Southeast | User-assigned managed identity |

Staging client URL: https://blue-plant-05f65f500.4.azurestaticapps.net

**Region note.** The plan named Australia East. The Azure for Students subscription has no App Service B1 quota in Australia East (limit 0), so the API and storage are in Australia Southeast (Melbourne). The B1 Linux list price is the same in both regions (AUD 0.027 per hour). Static Web Apps offers only five regions for its managed functions and staging environments (Central US, East US 2, East Asia, West Europe and West US 2), none of them in Australia; East Asia is the nearest. The static content itself is distributed globally, not served from that region.

**Runtime note (13/12/2026).** The API runtime was changed from `NODE|22-lts` to `NODE|24-lts` with `az webapp config set --linux-fx-version` at 12:17 UTC on 13/12/2026, before the matching repository change (`.nvmrc` 24, `engines` `>=24.15`). Reasons: T2.11 needs current jsdom, whose dependencies are published only as ES modules, and Jest loads those only on Node 24.9 or later; Azure lists Node 22 LTS as nearing its end of support (30/04/2027), and Node 24 LTS is supported until 30/04/2028. The container log shows image `appsvc/node:24-lts` pulled at 12:18 UTC. After the restart, through the static web app: `/api/health` 200 with the database connected (commit `9ee09f4`), articles, radio stations and Guardian news 200, Admin sign-in, the media list and a signed image URL all working. The package then deployed was built on Node 22; the only native module, `bcrypt`, uses Node-API prebuilt binaries, which work on both versions. The network topology diagram (`docs/architecture/network-topology.png`) shows Node 24 LTS since its revision of 23/12/2026.

## 3. Security configuration

**App Service (API)**

- HTTPS only; plain HTTP redirects to HTTPS (301)
- Minimum TLS 1.2; TLS 1.1 connections are refused
- FTP and FTPS disabled; basic-auth publishing credentials disabled for both FTP and the deployment endpoint (deployments use GitHub Actions with Microsoft Entra ID sign-in, see Section 6)
- Accepts only traffic proxied through the linked static web app (direct requests return 401)
- Always On, HTTP/2
- Startup command `node src/server.js`; `SCM_DO_BUILD_DURING_DEPLOYMENT=false` (the deployment package already contains the production dependencies)
- App settings: `NODE_ENV=production` (no stack traces in error responses), `CLIENT_ORIGIN` (the static web app URL), `MONGODB_URI` (secret), and since T1.09 `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (secrets, generated separately for staging, at least 64 characters and different from each other; the API refuses to start without them). From T2.22, `GUARDIAN_API_KEY` (secret; the Guardian Open Platform developer key for external news; the feature stays off without it)
- External news refresh (T2.23): the server refreshes eight Guardian feeds (the six portal categories plus the World and Australia home-page feeds). `EXTERNAL_NEWS_REFRESH_MINUTES` defaults to 40, which uses 288 requests a day. If staging sets this value, it must be 40 or more. Since 27/12/2026 staging uses 240 minutes and 15 on-demand articles a day, to stay within the daily Guardian limit now that production reads The Guardian too ([production.md](production.md)).

**Radio stream proxy route (T2.03, decided 12/12/2026)**

- Static Web Apps limits every `/api` request to 45 seconds [Microsoft Learn, "API support in Azure Static Web Apps", API constraints](https://learn.microsoft.com/en-us/azure/static-web-apps/apis-overview), so a radio stream relayed through the static web app would stop after 45 seconds.
- Decision: the player opens the proxy on the App Service's own address. The App Service setting `STREAM_PROXY_ORIGIN=https://kkfactor-api-stg-32326.azurewebsites.net` makes the API return that address in `proxyStreamUrl`, and the App Service authentication excludes only `/api/radio/stream/*` from the "Azure Static Web Apps (Linked)" check (`globalValidation.excludedPaths`). Every other path still answers 401 when called directly. Both settings are applied on Azure after PR merge; the result is recorded in `docs/test-evidence/sprint-2/t2.03-stream-proxy.md`. Status on 12/12/2026: both settings applied by Nur after the PR #89 deploy. A proxied stream ran 60 s on the App Service address and `/api/health` there still answers 401 (evidence Section 4a).
- The site's Content-Security-Policy already allows `https:` audio, and the stream response sends `Cross-Origin-Resource-Policy: cross-origin` so the audio element may load it from the other origin. No cookies are sent or needed.
- On the direct route the forwarded client address is not the one Express trusts (`trust proxy` 2 assumes the static web app hop), so per-IP limits on this path are weaker. The proxy therefore also caps itself at 20 streams at once (5 for one address, T1.20) and only relays stations the site has shown.

**Security headers and rate limits (T2.15, NFR-04)**

- Static web app (`client/public/staticwebapp.config.json`, `globalHeaders`): `Content-Security-Policy` (`default-src 'self'`; scripts, styles and fonts from the site only, no inline code; images `'self' data: https:` for Guardian pictures and station logos; audio `'self' https:` for radio streams; `connect-src 'self'` because the page only calls its own `/api`; `frame-ancestors 'none'`; `upgrade-insecure-requests`), HSTS one year with subdomains, `X-Frame-Options: DENY`, nosniff, `Referrer-Policy: strict-origin-when-cross-origin`, and a `Permissions-Policy` that turns off camera, microphone, payment and USB, and allows geolocation for the site itself only (weather, T2.25). JSON files cannot hold comments, so the reasons are kept here.
- Weather (T2.25) is fetched on the server through `/api`, so `connect-src` did not change. Market data (T2.24) works the same way for currencies and yields. Its stock indexes are TradingView's widget, the only frame the site allows (`frame-src https://www.tradingview-widget.com`). hls.js is not used (T2.04). If it is added later, add the stream hosts or `https:` to `connect-src` and `blob:` to `media-src`.
- API (`server/src/app.js`): Helmet defaults with `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (the API only returns JSON).
- Rate limits per client IP address (`server/src/middleware/rateLimit.js`, built on express-rate-limit, which also sends `RateLimit` and `RateLimit-Policy` headers): 3,000 requests a minute on every `/api` route, 60 registrations an hour, 30 radio searches, 30 radio stream starts, 30 now-playing requests, 30 weather requests with a location and 30 Guardian article requests a minute, each counted separately; 429 with `Retry-After`. Login keeps its own email and IP throttle. Counts live in the API process (one instance on staging).

**Storage**

- HTTPS only, minimum TLS 1.2
- Public blob access disabled at account level; container `media` is private (anonymous list and read both refused with 409 on 13/12/2026). T2.12 serves files through user delegation SAS URLs that are read-only, HTTPS-only and valid for 15 minutes; configured and checked on 13/12/2026.

**Media runtime configuration (T2.12; applied 13/12/2026)**

Applied by the team lead on 13/12/2026 after PR #93 merged, with Azure CLI in Cloud Shell: the App Service system-assigned managed identity was turned on, given **Storage Blob Data Contributor** on `stkkfactorstg32326` only, and the three settings below were set (which restarted the API). The staging check is in [T2.12 staging evidence](test-evidence/sprint-2/t2.12-media-staging.md). The rest of this section is the original guidance.

Keep `AZURE_STORAGE_MODE=disabled` until the team leader has configured the account and identity following PR approval and merge. The existing deployment identity is not the API's runtime identity. Enable the App Service system-assigned managed identity for the current `ManagedIdentityCredential()` code path, confirm the private container exists and assign the runtime identity the required blob data permissions and user-delegation-key permission at storage-account scope. For a dedicated account, Storage Blob Data Contributor at account scope is a straightforward starting point; review narrower assignments with the deployment owner. No storage account key or connection string is required by the Azure code path.

| App Service setting | Value for configured staging |
| --- | --- |
| `AZURE_STORAGE_MODE` | `azure` (set 13/12/2026) |
| `AZURE_STORAGE_ACCOUNT_NAME` | `stkkfactorstg32326` (set 13/12/2026; matches Section 2) |
| `AZURE_STORAGE_CONTAINER` | `media` (set 13/12/2026) |

`NODE_ENV=production` remains required. SAS URLs are HTTPS-only on Azure, read-only and expire 15 minutes after generation; a process-local delegation key cache requests keys with an approximately 60-minute remaining lifetime and refreshes before the returned expiry can no longer cover the SAS lifetime plus a two-minute margin. Concurrent key requests are shared. Do not record SAS query strings, delegation keys or cookies in logs or evidence.

After configuration, verify Admin/Editor upload/list/detail, Reader denial, Origin rejection, anonymous blob denial, signed image reads and audio range requests, URL expiry/renewal, public article image fallback, and the deployed upload size limits. Check browser media loading against the existing CSP and configure Blob CORS only if required for actual frontend requests. Confirm Atlas transaction support before CMS/Track reference writes are enabled. Do not expose media deletion before both reference paths and concurrency checks are verified. Redacted staging evidence is in the [T2.12 staging evidence](test-evidence/sprint-2/t2.12-media-staging.md) file (13/12/2026). See [media setup](../server/docs/media-setup.md).

**MongoDB Atlas**

- IP access list contains only the App Service's possible outbound IP addresses (20 entries since 27/12/2026, each a single `/32` address; 19 before, when `13.77.50.97` was missing, see the [T3.14 evidence](test-evidence/sprint-3/t3.14-production.md)); no `0.0.0.0/0`
- Database user `kkfactor-api-stg`: SCRAM password authentication, privilege `readWrite` on database `kkfactor` only (no admin roles, no access to other databases); the password is stored only in the `MONGODB_URI` App Service setting
- Sample dataset not loaded

**If the App Service outbound IPs change** (for example after a plan change), update the Atlas IP access list from:

```bash
az webapp show -g rg-kkfactor-staging -n kkfactor-api-stg-32326 --query possibleOutboundIpAddresses -o tsv
```

## 4. Verification (28/11/2026)

| Check | Result |
| --- | --- |
| Direct HTTPS request to the API | 401 (only proxied traffic accepted) |
| Plain HTTP request to the API | 301 redirect to HTTPS |
| TLS 1.1 request to the API | Refused |
| Static web app front end | 200 |
| App Service settings present | `CLIENT_ORIGIN`, `MONGODB_URI`, `NODE_ENV` |
| `MONGODB_URI` format (checked without displaying the value) | Correct user, host, database and options; Atlas SRV record resolves |
| Atlas database user privileges | `readWrite@kkfactor` only |
| Atlas IP access list | Exactly the 19 App Service outbound IPs (one possible address was missing; corrected to 20 on 27/12/2026) |

**After the first automatic deployment (T1.19, 28/11/2026):**

| Check | Result |
| --- | --- |
| `/api/health` through the static web app | `{"status":"ok","database":"connected"}` (App Service reaches Atlas) |
| Plain HTTP request to the client | 301 redirect to HTTPS (TC-01-06) |
| Plain HTTP request to the API | 301 redirect to HTTPS (TC-01-06) |
| Direct HTTPS request to the API | 401 (only proxied traffic accepted) |
| Client-side route refreshed in the browser | 200 (served `index.html`) |
| Unknown `/api` path through the static web app | 404 with a JSON error from the API |
| Client response headers | `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` present |
| API response headers | Helmet `Content-Security-Policy` present; no `X-Powered-By` |
| Deployment workflow smoke test | Passed |

**After the T1.09 deployment (30/11/2026):** PR #20 merged at 09:20:00 UTC and the deployment run, including its smoke test, finished at 09:22:57 UTC ([run](https://github.com/ed1thub/the-kk-factor/actions/runs/46389571526)).

| Check | Result |
| --- | --- |
| `/api/health` through the static web app | `{"status":"ok","database":"connected"}`, so the API started with both JWT secrets set |
| `GET /api/auth/me` without cookies | 401 |
| `POST /api/auth/refresh` without cookies | 401 |
| `POST /api/auth/logout` without a session | 200 |
| Six failed logins for one email (TC-03-05) | Attempts 1 to 5 returned 401; attempt 6 returned 429 with `Retry-After: 900` |
| Trusted proxy hop count | Not verified at this point: the API did not expose the client IP it sees (open point, T1.09). Checked on 03/12/2026: the per-IP login limit never triggered on staging, so the client address seen by the API changed on every request (see `docs/test-evidence/sprint-1/us-03.md`). Diagnosed and fixed later; see below |

**After the T1.11 and T1.24 deployments (02/12/2026):** both deployments succeeded. Through the static web app, `/api/health` reported the database connected and `GET /api/admin/access` without cookies returned 401 "Authentication required".

### T1.09 trusted proxy remediation (04/12/2026)

The staging per-IP throttling failure recorded in PR #36 was
investigated using temporary diagnostics deployed through PR #39.

The diagnostics confirmed:

- Requests reach Express through Static Web Apps and App Service.
- The original one-hop setting selected the Static Web Apps address.
- Forwarded addresses included changing source ports.
- The real client address appeared second from the right in the
  observed X-Forwarded-For chains.
- Spoofed entries appeared before the legitimate Azure entries.

The permanent correction uses two trusted proxy hops in production
and validates and normalises the selected client IP before generating
login counter keys.

Direct App Service access must remain restricted to the linked
Static Web App. Any future change to the proxy topology requires
reverification of the trusted proxy configuration.

Temporary diagnostic middleware and tests have been removed from
the follow-up implementation. Application logging was turned off
and the PROXY_DIAGNOSTIC_TOKEN setting was removed on 03/12/2026.

Local testing confirms HTTP 429 on the twenty-first failed login
despite changing forwarded ports and distinct email addresses.

**Status:** merged as PR #41 and deployed to staging on 05/12/2026
([deployment run](https://github.com/ed1thub/the-kk-factor/actions/runs/47492034249),
smoke test passed). The ST06 staging retest passed on 05/12/2026 (see `docs/test-evidence/sprint-1/t1.27-security-summary.md`).

See [T1.09 test evidence](test-evidence/sprint-1/t1.09-trusted-proxy.md).

## 5. Cost control

Prices are Azure list prices in AUD (Azure Retail Prices API, 28/11/2026).

| Item | Price | Approx. per month |
| --- | --- | --- |
| App Service B1 Linux (Australia Southeast) | AUD 0.027 per hour | AUD 19.71 |
| Static Web Apps Standard | AUD 12.79 per app per month | AUD 12.79 |
| Blob Storage | usage based (test files only) | cents |
| MongoDB Atlas M0 | free | AUD 0 |
| **Total** | | **about AUD 32.50** |

- Funded from the Azure for Students credit.
- Subscription budget `kkfactor-budget`: AUD 100, with email alerts to the subscription owner at 50%, 80% and 100% of actual spend and at 100% of forecast spend.

## 6. Deployment (T1.19)

Workflow: `.github/workflows/deploy.yml`.

1. Starts when the CI workflow succeeds for a push to `main`, so only code that passed lint, tests, the build and the secret scan is deployed. It can also be started by hand from the Actions tab.
2. Builds the client, packages the API with its production dependencies only and deploys the API to App Service.
3. Checks the API through the static web app (the same path a browser uses): `/api/health` must report `"database": "connected"` and the deployed commit (`"commit"`, the first 7 characters of the SHA, written to `build.json` when the API is packaged) within 10 minutes, otherwise the run fails. Checking the commit stops the old container, which keeps answering for a few minutes, from passing the check (T2.15).
4. Uploads the client to Static Web Apps, then checks that the home page loads over HTTPS. The client goes last (T1.20), so a failed API deployment leaves the old site with the old API.

| Target | How the workflow signs in | Stored in GitHub (`staging` environment) |
| --- | --- | --- |
| App Service (API) | OpenID Connect as managed identity `id-kkfactor-deploy`. Its federated credential trusts only tokens for subject `repo:ed1thub@152958274/the-kk-factor@1424129467:environment:staging` (GitHub includes the owner and repository ID numbers, so a renamed or recreated repository with the same name is not trusted). Role: Website Contributor on the API web app only. | `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` (identifiers, not passwords) |
| Static Web Apps (client) | Deployment token | `AZURE_STATIC_WEB_APPS_API_TOKEN` (secret) |

- The GitHub environment `staging` accepts deployments only from protected branches (`main`), and its secrets are available only to jobs that deploy to it.
- No Azure password or publish profile exists in GitHub; basic-auth publishing stays disabled on the App Service.
- Actions in the workflow are pinned to full commit SHAs, as in CI.
- If the Static Web Apps deployment token is ever exposed, reset it in the Azure portal (Static Web App, Overview, Manage deployment token, Reset) and update the GitHub secret.

**Client routing and headers** (`client/public/staticwebapp.config.json`): any path that is not under `/api` and is not a file is served `index.html`, so refreshing a page on a client-side route does not return 404. The static web app also sends `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy` headers; the full content security policy is set in T2.15.

## 7. Seeding the staging database (T1.14)

The Atlas IP access list admits only the App Service, so the seed runs from the App Service itself. The deployment package includes `scripts/` for this.

1. In the Azure portal, open `kkfactor-api-stg-32326`, then **Development Tools > SSH**, and select **Go**.
2. Run:

   ```bash
   cd /home/site/wwwroot
   node scripts/seed.js --yes --app-service-env
   ```

   An SSH session does not always inherit the app settings, so `--app-service-env` copies `MONGODB_URI` and `NODE_ENV` (only those two) from the running app's environment when they are missing. No value is printed.

3. The script prints the database host and name before it changes anything, then a summary such as `Done: 6 categories, 27 sample articles (24 published).`
4. Check through the static web app: `/api/categories` returns the six categories, and `/api/articles` returns the published sample articles with `"total": 24`.

The script reads `MONGODB_URI` from the App Service settings, so no secret is typed or shown. Running it again replaces only the seed author's sample articles (see `server/scripts/README.md`).

**Removing the sample articles (T2.23).** Once the news pages show real headlines, the sample articles can be taken off staging. In the same SSH console run:

```bash
cd /home/site/wwwroot
node scripts/seed.js --remove-samples --yes --app-service-env
```

It runs instead of the seed and prints `[seed] Removed <n> sample articles`. It deletes only articles credited to `seed.newsroom@example.com`; categories, users and articles written by people stay. Running the normal seed again brings the samples back.

**First seed (30/11/2026).** Run after PR #25 was deployed (10:22:46 UTC). It reported the staging Atlas cluster and the `kkfactor` database as its target, then `Done: 6 categories, 27 sample articles (24 published).` Before seeding, `/api/categories` returned `[]` and `/api/articles` returned `total: 0`; afterwards both returned the seeded data (TC-04-01 and TC-04-02, recorded in [docs/test-evidence/sprint-1/us-04.md](test-evidence/sprint-1/us-04.md)).

## 8. Role test accounts for security testing (T1.24)

Public registration only creates Readers, so the Admin, Editor and Reader accounts for the role tests (TC-03-07 to TC-03-09) come from `server/scripts/testAccounts.js`, as the test plan requires. The accounts are synthetic: `tc03.admin@example.com`, `tc03.editor@example.com` and `tc03.reader@example.com`.

1. In the Azure portal, open `kkfactor-api-stg-32326`, then **Development Tools > SSH**, and select **Go**.
2. Run:

   ```bash
   cd /home/site/wwwroot
   node scripts/testAccounts.js create --yes --app-service-env
   ```

3. The script prints a new random password for each account, once, in that console only. Pass them privately to the tester; never commit, post or paste them into a document or chat. Running `create` again gives new passwords and signs out any existing sessions of these accounts.
4. When the staging verification is finished, remove the accounts:

   ```bash
   node scripts/testAccounts.js remove --yes --app-service-env
   ```

The script can only change these three accounts. It never changes or deletes any other user.

The accounts were created for the T1.24 staging verification on 02/12/2026 and removed by the team lead on 03/12/2026. They were created again for the 07/12/2026 staging checks (US-04 smoke checks and ST10) and the 09/12/2026 ST10 Editor and Admin retest, and removed after each run. They were created again on 10/12/2026 at 12:48 UTC (used for the T2.01 and T2.15 staging checks) and were not removed after that run; the team lead found them on 13/12/2026 and removed all three accounts and their one remaining session at about 00:04 UTC. Create them again only for a later retest that needs them, and remove them afterwards.

**Staging Admin account (13/12/2026).** For repeated CMS and media checks in Sprint 2, the team lead registered `staging.admin@example.com` ("KK Staging Admin") through the public registration page on 13/12/2026, choosing its password himself, and the account was then changed from `reader` to `admin` in the `kkfactor` database. No password was generated, printed or shared. This account stays until the end of Sprint 3. It exists only in the staging database; production has its own database without test accounts (T3.14). The change was made through the App Service Kudu command console with a single update on that one account (matched by ID, email and the `reader` role); the scripts used were deleted afterwards. Users on staging after the change: 1 Admin (this account), 1 Editor (the seed author) and 1 Reader.
