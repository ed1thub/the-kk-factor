# B1: Merge rules on `main`

Sprint 2 Retrospective action B1, done as the team lead's Sprint 2 follow-up in Sprint 3: teammate approval and the Browser checks are required on `main`, with no admin bypass. Measure, checked at the Sprint 3 Retrospective: 0 merges without a prior approval.

## 1. Settings

Read from the GitHub branch protection API.

| Setting | Before (27/12/2026) | After |
| --- | --- | --- |
| Required checks | Lint, test and build; Secret scan (Gitleaks); CodeQL | Pending |
| Approving reviews required | 1 | Pending |
| Stale approvals dismissed on new commits | Yes | Pending |
| Conversations resolved before merge | Yes | Pending |
| Branch up to date before merge | Yes | Pending |
| Rules apply to administrators | No | Pending |
| Force pushes | Allowed | Pending |

## 2. Is the Browser checks workflow safe to require?

- It has no path filter, so it runs on every pull request and cannot leave one waiting for a check that never starts.
- From 23/12 to 25/12/2026 it ran 15 times: 12 runs passed and 3 were cancelled by a newer commit on the same pull request. One of the 12 (#162) passed on its second attempt.
- The search browser test is known to be unstable (action B7, Anas Delowar, Week 1). Until it is fixed, a failed run may need to be started again.

## 3. Check

| Check | Expected | Result |
| --- | --- | --- |
| The pull request that adds this file, before a teammate approves it | GitHub blocks the merge for the repository owner as well | Pending |
