# T2.20: Sprint 2 security test summary (results, defects and evidence)

**Status:** Prepared on 18/12/2026 for the Sprint 2 Review (planned for 28/12/2026, a public holiday, so the date is to be confirmed), with verified results, open defects and blocked acceptance checks explicitly identified. This is the assigned T2.20 deliverable; it does not declare Sprint 2 accepted. Detailed test execution is in [T2.19](t2.19-security-test-plan.md) and [T2.21](t2.21-staging-regression.md).

**Scope:** US-10, with related CMS, media storage, music, radio and external-news functionality. See [T2.19 test plan and detailed evidence](t2.19-security-test-plan.md), [requirements](../../requirements.md), [team test plan](../../test-plan.md) and [Definition of Done](../../definition-of-done.md).

## 1. Verified automated baseline

The earlier tested PR #107 head was `cc37e9ad1d0cc9b3e6c609c6ae36306a63e9bd1e`. GitHub Actions reports all five workflows completed successfully. The recorded results in the PR description are:

| Check | Result | Evidence |
| --- | --- | --- |
| CI: lint, test, build and dependency audit | Pass; 826 backend tests passed, 19 opt-in skips; 41 client tests passed; 16 dedicated integration tests passed | [CI run and job](https://github.com/ed1thub/the-kk-factor/actions/runs/50260398419/job/155017374927) |
| Secret scan | Pass | [Gitleaks](https://github.com/ed1thub/the-kk-factor/actions/runs/50260398419/job/155017375461) |
| Static analysis | Pass | [CodeQL](https://github.com/ed1thub/the-kk-factor/actions/runs/50260398434) |
| Chromium article sanitisation | Pass | [Article security](https://github.com/ed1thub/the-kk-factor/actions/runs/50260398459) |
| CMS browser regression | Pass | [CMS browser](https://github.com/ed1thub/the-kk-factor/actions/runs/50260398363) |
| Weather browser regression | Pass | [Weather browser](https://github.com/ed1thub/the-kk-factor/actions/runs/50260398452) |

The 19 skips are in the normal backend invocation; the dedicated invocation runs opt-in replica-set tests separately. Do not sum nested CMS subprocess scenarios, overlapping invocations or emulator checks into a unique-test total. The four local MongoDB/Azurite subtests and 25-file client-build marker scan were recorded as passing at this head. A new commit needs its own checks. These results are not proof that the same revision is deployed. The later exact head `1e6cbeffd09bd86ade0683c06eeed935788ec1e5` passed all six workflows: [CI](https://github.com/ed1thub/the-kk-factor/actions/runs/50273042158), [CodeQL](https://github.com/ed1thub/the-kk-factor/actions/runs/50273042302), [article security](https://github.com/ed1thub/the-kk-factor/actions/runs/50273042230), [CMS](https://github.com/ed1thub/the-kk-factor/actions/runs/50273042377), [weather](https://github.com/ed1thub/the-kk-factor/actions/runs/50273042111) and [staging evidence](https://github.com/ed1thub/the-kk-factor/actions/runs/50273042201). The last collected actual axe violations despite successful scan execution; the earlier test counts are not re-attributed to this later commit.

## 2. Security matrix disposition

“Pass (isolated)” means the stated checks passed in controlled CI, not that every environment or input is proven secure. Earlier staging evidence is identified separately and not represented as newly executed.

| Case | Verified result and evidence basis | Remaining acceptance or environment gap |
| --- | --- | --- |
| S2-01 | Pass (isolated): visitor/Reader denial for 14 protected CMS, media, Admin access and featured radio operations. | Current deployed authenticated role regression; older [T2.12 staging](t2.12-media-staging.md) documents Reader media list/upload denial. |
| S2-02 | Pass (isolated real database): cross-editor actor, original author and timestamp verified. | Current deployed Editor audit history. |
| S2-03 | Pass (isolated): Editor unpublish/delete denied; Admin lifecycle and published-only list checks. Teammate [T2.10 report](https://github.com/ed1thub/the-kk-factor/pull/111) records Admin publish, unpublish and detail visibility. | Current deployed Editor denial and public list visibility. |
| S2-04 | Pass (isolated): permanent deletion, audit fields and competing deletion behaviour. Teammate T2.10 report records disposable Admin deletion and subsequent 404. | Azure log delivery and independent confirmation that unrelated deployed records were unaffected. |
| S2-05 | Pass (isolated): stored and public API content sanitisation, safe formatting, synthetic API responses rendered in Chromium. | Integrated deployed editor preview/public rendering on designated synthetic fixtures. |
| S2-06 | Pass (isolated): file validation, 5 MiB image acceptance, oversized uploads rejected, simulated metadata failure cleans blob; [T2.12](t2.12-media-staging.md) records invalid image/wrong-kind rejection. | Actual deployed size/cleanup verification with team-controlled storage inventory. |
| S2-07 | Pass (emulator): unsigned read denied, changed signature 403, valid range 206. [T2.12](t2.12-media-staging.md) and [T2.05](t2.05-demo-seed.md) record deployed private storage, scoped HTTPS read URL, expired 403 and fresh range 206. | The deployed read-only probe now confirms user-delegation SAS scope, valid 206/1024-byte range, unsigned 409 and altered signature 403. Exact expiry boundary not asserted; historical expiry result retained. |
| S2-08 | Pass (limited isolated checks): response serializer review, synthetic credential/error markers, build marker scan, Gitleaks and CodeQL. | Both deployed public track records passed the field allow-list check; all production response shapes and environment values remain non-exhaustive. |
| S2-09 | Pass (isolated replica set): concurrent CMS image/Track creation or replacement vs media deletion retains integrity. | Do not enable or exercise media deletion on shared staging merely for this test. |
| S2-10 | Pass (isolated): other-owner playlist reads/edits/deletion denied. | Current deployed Reader-to-Reader access regression if synthetic fixtures are available. |
| S2-11 | Pass (isolated): Reader/Editor track writes denied, missing licence and wrong media kind rejected. | Current deployed role and validation regression using designated fixtures. |
| S2-12 | Pass (isolated): missing/untrusted Origin denied across tested mutation routes, global Origin guard documented in [T2.15](t2.15-security-hardening.md). | Current deployment regression without modifying existing records. |
| S2-13 | Pass (isolated replica set): competing track deletion and playlist creation or update cannot retain deleted track references. | Keep destructive concurrency tests in isolated CI. |
| S2-14 | Pass (isolated, selected inputs): malformed JSON, invalid IDs, paging, invalid status/fields and generic errors. | Not an exhaustive input proof; bounded current deployment smoke checks only. |

## 3. Related US-10 evidence and residual risks

- [T2.15 security hardening](t2.15-security-hardening.md) documents security headers, CORS, Origin protection, atomic login throttling, token/session refresh and a dated A+ security header scan. These are implementation and historical test results; they are not a fresh scan of the current deployment.
- [T2.16 dependency and code scanning](t2.16-dependency-and-code-scanning.md) documents the CI failure gate, a negative dependency-audit test, and the main-branch CodeQL triage: 23 of 25 historical alerts fixed, two dismissed with recorded rationale; zero open alerts reported on 14 December. A green PR check alone does not establish current repository-wide alert count.
- PR #107's review correction aligns with merged CMS contract: Editors may create, edit, preview and publish; only Admins may unpublish or permanently delete.
- Local Azurite uses a development signing key rather than Azure managed identity. Mocked provider responses, synthetic session data, historical staging observations and CI successes must remain distinguished.
- Provider quotas, rate limits and service outages require safe bounded regression. Do not deliberately exhaust shared staging quotas. Do not claim music-player end-to-end acceptance while the player integration remains unmerged.

## 4. Staging regression checklist after integration

Use a current HTTPS deployment whose `/api/health` commit matches the intended main revision. Obtain team-designated synthetic Reader, Editor and Admin sessions, and disposable test records where needed. Do not create or alter existing content, accounts or storage just to close a checklist. Record exact revision, UTC date/time, role, redacted result, expected versus actual, evidence link and tester. Never record cookie values, provider credentials or SAS query strings.

| ID | Regression and expected result | Current disposition |
| --- | --- | --- |
| R2-01 | Health reports connected database and expected main commit; home, category and article routes work over HTTPS. | Repeated health/home/Business checks at `d97134c`, desktop and mobile accessibility runs; repeat on final deployment. |
| R2-02 | Signed-out CMS shell requires login; protected APIs return 401; Reader cannot access Admin/CMS/media routes (403); authorized Editor/Admin routes follow merged contract. | Signed-out and Admin shell observed 18 Dec; authenticated Reader/Editor checks pending. |
| R2-03 | Designated Editor can edit another synthetic Editor article, with correct audit attribution; Editor cannot unpublish/delete. Admin can preview and publish/unpublish a designated article. | Automated pass; teammate Admin lifecycle reported; integrated UI and current role evidence pending. |
| R2-04 | Published synthetic article appears in list/detail; unpublished or draft content is excluded. Rendered preview/public HTML is safe and retains permitted formatting. | Automated pass; teammate detail visibility reported; live integrated UI/list pending. |
| R2-05 | Private media: read-only signed reference works; unsigned/altered/expired references are denied; fresh reference works; unauthorized roles and invalid uploads rejected. | Earlier Azure/T2.05 evidence and isolated checks plus the deployed read-only range probe (valid, unsigned and altered links). Controlled deployment upload/cleanup verification pending. |
| R2-06 | Existing licensed demo tracks load; bounded playback/seek uses valid range requests; playlist owner isolation holds. | Existing seeded tracks and verified live range probe; UI regression blocked by current music placeholder and #92. |
| R2-07 | Radio directory and player load with safe error state; news source attribution and weather widget work; denied/invalid requests produce generic errors without credentials. | Automated regression and deployed home/weather/Business spot check; radio is a Coming soon placeholder; repeat on final integration. |
| R2-08 | Login/session/refresh/logout, headers, bounded authorization validation, and Origin rejection retain Sprint 1/2 behaviour. | Historical T2.15 and current CI; repeat safe smoke after final integration. |
| R2-09 | Final main CI, applicable browser workflows, required scan gates, current open security alert review and independent reviewer acceptance. | PR head checks green; final-main run and independent review pending. |

For cases needing a deployed mutation, confirm the fixture and cleanup owner first; use the existing teammate T2.10 evidence where equivalent rather than repeating permanent deletion. If the CMS still displays an integration placeholder, record the case as blocked, not failed or passed. For defects, follow the team test plan: failed security cases are at least High, record a defect and retest the fix. Use isolated CI for deletion races, intentional storage failures, high-volume rate-limit tests and malicious-content fixtures.

## 5. Defects and deployed verification

- [Deployed read-only media probe](https://github.com/ed1thub/the-kk-factor/actions/runs/50273042201/job/155059968501) reported catalogue 200, both track field allow-lists passed, read-only HTTPS user-delegation SAS, a valid range 206 (1024 bytes), unsigned range denied 409 and altered signature denied 403. No live writes or SAS values recorded. Existing T2.05 evidence supplies expired link denial and fresh-link recovery; deployed oversize/orphan cleanup remains explicitly outstanding.
- [T2.21 actual axe scan and defects](t2.21-staging-regression.md) records six public page/width pairs on deployment `d97134c`, with definite issues [#112](https://github.com/ed1thub/the-kk-factor/issues/112) (weather contrast), [#113](https://github.com/ed1thub/the-kk-factor/issues/113) (mobile target size) and [#114](https://github.com/ed1thub/the-kk-factor/issues/114) (Home role/landmarks). Fix [PR #115](https://github.com/ed1thub/the-kk-factor/pull/115) addresses the user's weather contrast issue; [isolated weather browser log](https://github.com/ed1thub/the-kk-factor/actions/runs/50273566765/job/155061728503) confirms computed contrast/opacity regression passed. [CI](https://github.com/ed1thub/the-kk-factor/actions/runs/50273566722), [CodeQL](https://github.com/ed1thub/the-kk-factor/actions/runs/50273566695) and [CMS browser](https://github.com/ed1thub/the-kk-factor/actions/runs/50273566705) passed at `5541166`. The fix is unmerged and deployed axe retest is required.
- No newly verified High security defect in the recorded test cases; accessibility defects remain open and are not security-pentest findings. No exhaustive absence-of-vulnerabilities claim is made.

## 6. Sign-off

- Evidence consolidation: prepared 18 December 2026.
- Security test and evidence PR: [#107](https://github.com/ed1thub/the-kk-factor/pull/107). The isolated suite and live read-only probe results can be independently reviewed now. This is not authority to merge before team acceptance requirements.
- Remaining: authenticated staging role/CMS integration, controlled deployed upload size/cleanup verification, final regression of integrated radio/player, accessibility defect retests, independent peer review and Product Owner acceptance.
- Decision: **do not claim Sprint 2 security acceptance or full staging completion yet**. The automated baseline and evidence are ready for reviewers to inspect while the remaining integration dependencies are resolved.


**Note (23/12/2026, T1.20 audit): not covered by this summary.** Four changes merged after it was written are outside its cases and have not had an independent security test: T2.08 playlist screen (#140; S2-10 covers the playlist API only), T2.14 keyword search (#148; new `q` and `days` query parameters), T2.24 markets panel (#144; the site CSP now allows frames from `https://www.tradingview-widget.com`, and the API reads eight outside data hosts) and T2.28 user and role management (#149; new Admin-only routes that change roles, suspend and delete accounts, and suspension checks at login, refresh and every request). Their threats are now in the [threat model](../../security/threat-model.md) (S3, T4, E4, I4). They need a security test, at least for T2.28, before Sprint 2 security acceptance is claimed.

**Note (22/12/2026, T1.20 audit):** the music player (T2.06, T2.07) is merged, #92 is closed, and #127 is closed after two clean staging scans. See [T2.21](t2.21-staging-regression.md), Section 7. The text below is as written on 20/12/2026.

## Post-merge disposition (20/12/2026 Melbourne time)

PR #107 was [approved by the team lead](https://github.com/ed1thub/the-kk-factor/pull/107#pullrequestreview-6428247722) on the main-merge revision `c351e90` and merged as `00a001b`. [Gagan’s comment review on `c351e90`](https://github.com/ed1thub/the-kk-factor/pull/107#pullrequestreview-6428801468) confirms his S2-03 change request is resolved. Main at inspection `88794b25e5c2139043b9600c390fb6fd9bd7f467` passed [CI](https://github.com/ed1thub/the-kk-factor/actions/runs/50592166921/job/156108266034) (913 backend, 19 skips; 74 client passed; 16 separate integration tests passed; private storage/marker checks passed), [Gitleaks](https://github.com/ed1thub/the-kk-factor/actions/runs/50592166921/job/156108265842) and [CodeQL](https://github.com/ed1thub/the-kk-factor/actions/runs/50592166920). These are exact main-head checks, not fresh live staging results. The code and documentation deliverables for T2.19/T2.20/T2.21 are merged; final staging acceptance is not.

The [19 Dec public staging scan](https://github.com/ed1thub/the-kk-factor/actions/runs/50448140701/job/155659880364) at `0f25c0a` found no recurrence of #112–#114 (closed) and verified radio playback/pause once. It found a new serious axe rule violation (desktop radio colour contrast, four nodes, [#127](https://github.com/ed1thub/the-kk-factor/issues/127)). See [T2.21 updated per-page results](t2.21-staging-regression.md). Removal of tile text opacity animation passed the [isolated radio browser check](https://github.com/ed1thub/the-kk-factor/actions/runs/50592608647/job/156109625230) at `7d442fe`; deployed regression remains pending. Keep #127 open until the staging T2.21 workflow reports no radio color-contrast violation at 1280 px. The [media probe](https://github.com/ed1thub/the-kk-factor/actions/runs/50448140701/job/155659880671) again verified public catalogue field allow-list, signed 206, unsigned 409 and altered 403. The music player is still a placeholder and #92 is open.

20 Dec current staging health showed `2dfc5c2`, DB connected, behind main `88794b2`. Public Home, Business, radio directory and signed-out CMS were spot-checked; no physical device, new axe scan or authenticated session was executed. Teammates' [T2.11](t2.11-article-editor.md) and [T2.26](t2.26-media-upload.md) staging reports cover Admin draft/preview, sanitisation, upload validation, controlled cleanup and phone checks; this supplies partial R2-02–05 evidence without repeating their writes. Deployed UI with mocked API is not live Editor/Reader role verification. The isolated role/XSS tests remain useful but cannot substitute for authenticated staging. Controlled size/forced-failure storage tests remain isolated.

Remaining: manual T2.21 workflow_dispatch on the intended deployed main, desktop radio contrast retest and any remaining manual axe items, authorized Reader/Editor access checks and signed-in CMS axe, integrated music player and physical-device/manual accessibility coverage as applicable, independent review of follow-up and Product Owner acceptance at the 28 Dec Sprint Review. No credentials or signed URLs recorded, no shared staging data changed.


## Current status update (02/01/2027)

The following updates supersede only the corresponding open items above; historical test results and their original dates are unchanged.

- **T2.28 user and role management (#149):** Anas Delowar submitted a security review on 01/01/2027 at head `d1470a8`. Because this review was submitted by the same contributor responsible for this security-summary work, it is not counted as independent peer review. The review covered Admin-only route wiring, Origin protection, validation, suspension/session revocation, transactional account changes, last-Admin protection and deletion handling, and found no blocking code issue within that scope. It is a code/evidence review, not a live authenticated staging test. The T2.28 evidence still records that real Admin, Editor and Reader staging sessions have not been used to verify listing, role changes, suspension, deletion or 403 denials. Product Owner confirmation and iPhone/Safari/real screen-reader checks also remain open.
- **Other post-summary features:** T2.08 playlist screen (#140), T2.14 search (#148) and T2.24 markets panel (#144) remain outside the original S2-01 to S2-14 execution matrix. Their merged implementation and ordinary CI are not a substitute for dedicated security regression. No new security attack test for these features is claimed in this update.
- **T2.21:** the later staging report records the two 25/12/2026 scans at deployment `8a21eda`, including the music page and manual review of the axe colour-contrast nodes. It still records the signed-in CMS scan on the real staging API as outstanding. See [T2.21, Section 8](t2.21-staging-regression.md#8-music-page-added-to-the-scan-25122026).
- **T2.05:** the current evidence records ten licensed demo tracks, successful bounded range requests, expired-link denial and the duration correction. No new destructive or shared-data test was performed for this update.

The repository default-branch commit checked for this update was `e8ef72cf6a816afd751c3577dfdd11a3668d1d2a`; its push-triggered CI and CodeQL workflows completed successfully. This update does not claim a new test run, complete security coverage, live authenticated staging acceptance or Product Owner sign-off.
