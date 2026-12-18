# Sprint 2 security test summary and regression handover

**Status:** Interim, review-ready evidence as of 18 December 2026 (Melbourne time). Security test execution is partially complete. This document consolidates the results without replacing the T2.19 test matrix or declaring Sprint 2 accepted.

**Scope:** US-10, with related CMS, media storage, music, radio and external-news functionality. See [T2.19 test plan and detailed evidence](t2.19-security-test-plan.md), [requirements](../../requirements.md), [team test plan](../../test-plan.md) and [Definition of Done](../../definition-of-done.md).

## 1. Verified automated baseline

The tested PR #107 head was `cc37e9ad1d0cc9b3e6c609c6ae36306a63e9bd1e`. GitHub Actions reports all five workflows completed successfully. The recorded results in the PR description are:

| Check | Result | Evidence |
| --- | --- | --- |
| CI: lint, test, build and dependency audit | Pass; 826 backend tests passed, 19 opt-in skips; 41 client tests passed; 16 dedicated integration tests passed | [CI run and job](https://github.com/ed1thub/the-kk-factor/actions/runs/50260398419/job/155017374927) |
| Secret scan | Pass | [Gitleaks](https://github.com/ed1thub/the-kk-factor/actions/runs/50260398419/job/155017375461) |
| Static analysis | Pass | [CodeQL](https://github.com/ed1thub/the-kk-factor/actions/runs/50260398434) |
| Chromium article sanitisation | Pass | [Article security](https://github.com/ed1thub/the-kk-factor/actions/runs/50260398459) |
| CMS browser regression | Pass | [CMS browser](https://github.com/ed1thub/the-kk-factor/actions/runs/50260398363) |
| Weather browser regression | Pass | [Weather browser](https://github.com/ed1thub/the-kk-factor/actions/runs/50260398452) |

The 19 skips are in the normal backend invocation; the dedicated invocation runs opt-in replica-set tests separately. Do not sum nested CMS subprocess scenarios, overlapping invocations or emulator checks into a unique-test total. The four local MongoDB/Azurite subtests and 25-file client-build marker scan were recorded as passing at this head. A new commit needs its own checks. These results are not proof that the same revision is deployed.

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
| S2-07 | Pass (emulator): unsigned read denied, changed signature 403, valid range 206. [T2.12](t2.12-media-staging.md) and [T2.05](t2.05-demo-seed.md) record deployed private storage, scoped HTTPS read URL, expired 403 and fresh range 206. | Independently confirm current Azure managed-identity behaviour for altered signature; precise expiry boundary not asserted. |
| S2-08 | Pass (limited isolated checks): response serializer review, synthetic credential/error markers, build marker scan, Gitleaks and CodeQL. | Production environment and all actual response shapes not exhaustively scanned. |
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
| R2-01 | Health reports connected database and expected main commit; home, category and article routes work over HTTPS. | Earlier read-only staging spot check at `d97134c`; repeat on final deployment. |
| R2-02 | Signed-out CMS shell requires login; protected APIs return 401; Reader cannot access Admin/CMS/media routes (403); authorized Editor/Admin routes follow merged contract. | Signed-out and Admin shell observed 18 Dec; authenticated Reader/Editor checks pending. |
| R2-03 | Designated Editor can edit another synthetic Editor article, with correct audit attribution; Editor cannot unpublish/delete. Admin can preview and publish/unpublish a designated article. | Automated pass; teammate Admin lifecycle reported; integrated UI and current role evidence pending. |
| R2-04 | Published synthetic article appears in list/detail; unpublished or draft content is excluded. Rendered preview/public HTML is safe and retains permitted formatting. | Automated pass; teammate detail visibility reported; live integrated UI/list pending. |
| R2-05 | Private media: read-only signed reference works; unsigned/altered/expired references are denied; fresh reference works; unauthorized roles and invalid uploads rejected. | Earlier Azure/T2.05 evidence and isolated checks; current altered signature and controlled deployment cleanup verification pending. |
| R2-06 | Existing licensed demo tracks load; bounded playback/seek uses valid range requests; playlist owner isolation holds. | Existing seeded tracks and historical delivery evidence; current UI regression pending music-player merge. |
| R2-07 | Radio directory and player load with safe error state; news source attribution and weather widget work; denied/invalid requests produce generic errors without credentials. | Automated regression passed on PR head; current final-deployment smoke pending. |
| R2-08 | Login/session/refresh/logout, headers, bounded authorization validation, and Origin rejection retain Sprint 1/2 behaviour. | Historical T2.15 and current CI; repeat safe smoke after final integration. |
| R2-09 | Final main CI, applicable browser workflows, required scan gates, current open security alert review and independent reviewer acceptance. | PR head checks green; final-main run and independent review pending. |

For cases needing a deployed mutation, confirm the fixture and cleanup owner first; use the existing teammate T2.10 evidence where equivalent rather than repeating permanent deletion. If the CMS still displays an integration placeholder, record the case as blocked, not failed or passed. For defects, follow the team test plan: failed security cases are at least High, record a defect and retest the fix. Use isolated CI for deletion races, intentional storage failures, high-volume rate-limit tests and malicious-content fixtures.

## 5. Sign-off

- Evidence consolidation: prepared 18 December 2026.
- Security test PR: [#107](https://github.com/ed1thub/the-kk-factor/pull/107), draft at the recorded review point.
- Remaining: current staging role/CMS integration, deployed storage verification, final regression including music UI when integrated, independent peer review and Product Owner acceptance.
- Decision: **do not claim Sprint 2 security acceptance or full staging completion yet**. The automated baseline and evidence are ready for reviewers to inspect while the remaining integration dependencies are resolved.
