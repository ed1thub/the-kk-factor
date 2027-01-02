# B1: Merge rules on `main`

Sprint 2 Retrospective action B1, done as the team lead's Sprint 2 follow-up in Sprint 3: teammate approval and the Browser checks are required on `main`. The action also proposed no admin bypass. On 27/12/2026 the team lead decided to keep the bypass for his own account, so that he can take over pending tasks without being held up. Measure, checked at the Sprint 3 Retrospective: 0 merges without a prior approval.

## 1. Settings

Changed by the team lead on 27/12/2026. Both columns were read from the GitHub branch protection API; the force push limit was read on the settings page.

| Setting | Before (27/12/2026) | After (27/12/2026) |
| --- | --- | --- |
| Required checks | Lint, test and build; Secret scan (Gitleaks); CodeQL | The same three and **Browser checks** |
| Approving reviews required | 1 | 1 |
| Stale approvals dismissed on new commits | Yes | Yes |
| Conversations resolved before merge | Yes | Yes |
| Branch up to date before merge | Yes | Yes |
| Rules apply to administrators | No | No (kept, decision above) |
| Force pushes | Allowed for the repository owner only | Allowed for the repository owner only |

## 2. Is the Browser checks workflow safe to require?

- It has no path filter, so it runs on every pull request and cannot leave one waiting for a check that never starts.
- From 23/12 to 25/12/2026 it ran 15 times: 12 runs passed and 3 were cancelled by a newer commit on the same pull request. One of the 12 (#162) passed on its second attempt.
- The search browser test is known to be unstable (action B7, Anas Delowar, Week 1). Until it is fixed, a failed run may need to be started again.

## 3. Merges with the bypass in Sprint 3

Every merge made without a prior approval is added here.

| Pull request | Date | Reason | Reviewed afterwards by |
| --- | --- | --- | --- |
| #164 | 27/12/2026 | Small documentation change; no reviewer available during the holidays; merged by decision of the team lead | Open |
| #165 | 27/12/2026 | Correction needed for the first production release; no reviewer available during the holidays; merged by the team lead. All required checks had passed; review requested from Anas Delowar | Open |
| #166 | 27/12/2026 | Documentation only (T3.14 evidence); no reviewer available during the holidays; merged by the team lead. All required checks had passed; review requested from Anas Delowar | Open |
| #167 | 27/12/2026 | Live updates API (T3.01); no reviewer available during the holidays; merged by the team lead. All required checks had passed; review requested from raghav235119, Shryzen and Anas Delowar | Open |
| #168 | 28/12/2026 | CMS screen for live updates (T3.28); merged by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #169 | 28/12/2026 | Admin guide (T3.16), documentation only; merged by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #170 | 28/12/2026 | Repository audit and CMS dashboard drafts (T3.24); merged by the team lead without an approval. All required checks had passed; review requested from dakshh805, raghav235119, Shryzen and Anas Delowar | Open |
| #175 | 28/12/2026 | Staging results of the audit and a focus check fix (T3.24), merged as 65d3d1f by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #176 | 28/12/2026 | Demo articles (T3.25), documentation only, merged as 2446de9 by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #177 | 28/12/2026 | Paste link fix in the article editor (T3.25), merged as ba25a8b by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #178 | 28/12/2026 | Record of the second production release (T3.25), documentation only, merged as fde7c66 by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #179 | 28/12/2026 | Dark mode, category pages and full-width header (no task ID; replaces #172, #173 and #174), merged as 9ed3d87 by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #180 | 28/12/2026 | Featured picture width on category pages (no task ID, follow-up to #179), merged as 6670299 by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #181 | 28/12/2026 | Appearance row in the account menu and a longer staging deploy wait (no task ID, follow-up to #179), merged as f695366 by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #182 | 28/12/2026 | Record of the third production release (T3.14), documentation only, merged as 43df961 by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #183 | 28/12/2026 | New CMS menu, common style and media library (T3.29), merged as c85c5f9 by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #184 | 28/12/2026 | CMS dashboard with content figures (T3.29), merged as d96e1bd by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #185 | 28/12/2026 | CMS articles, users and live updates (T3.29), merged as 17c0b9b by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #186 | 28/12/2026 | Fix for lost letters and tabs in the CMS search (T3.29), merged as f6352e0 by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #187 | 28/12/2026 | New article editor with a cover picture window (T3.29), merged as d5b9d33 by the team lead without an approval. All required checks had passed; review requested from dakshh805, Anas Delowar and Gagan | Open |
| #188 | 28/12/2026 | Staging results of the article editor (T3.29), documentation only, merged as a875622 by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #189 | 29/12/2026 | Fixes for the ten findings of the code audit (T3.24), merged as 66de08b by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #190 | 29/12/2026 | Staging results of the code audit fixes (T3.24), documentation only, merged as e8ef72c by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
| #193 | 02/01/2027 | Fix for the package audit and the radio browser test on `main` (T3.24), merged as b95330c by the team lead without an approval. All required checks had passed; review requested from dakshh805, Anas Delowar and Shryzen | Open |
| #195 | 03/01/2027 | Record of the fourth production release (T3.14), documentation only, merged as 60240d2 by the team lead without an approval. All required checks had passed; review requested from dakshh805 and Anas Delowar | Open |
