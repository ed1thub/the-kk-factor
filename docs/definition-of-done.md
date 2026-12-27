# Definition of Ready and Definition of Done

The KK Factor: Online News Portal (BN304, Group G1_Mel). Task T1.20 (US-01).

The wording of both definitions is the wording agreed in the Sprint Plan. This document adds the checklist the team uses to apply them, and how each item is verified. The test cases referred to below are in [test-plan.md](test-plan.md).

## 1. Definition of Ready

A story may enter a sprint only when it has:

- [ ] agreed acceptance criteria;
- [ ] a story-point estimate;
- [ ] tasks of no more than 12 hours;
- [ ] identified dependencies;
- [ ] (for UI work) an approved wireframe.

Checked by the Scrum Master at Sprint Planning and backlog refinement.

## 2. Definition of Done

A backlog item counts as done only when all of the following hold:

1. The code is peer-reviewed and merged;
2. Its acceptance criteria pass;
3. Automated tests pass in CI with no high or critical security findings;
4. It is deployed to HTTPS staging and verified on mobile and desktop, with no critical accessibility issues;
5. The Product Owner accepts it at the Sprint Review.

## 3. How each item is verified

| # | DoD item | How it is verified | Who | Evidence |
| --- | --- | --- | --- | --- |
| 1 | Peer-reviewed and merged | At least one approving review from another member, then **Squash and merge** into `main`. Authentication, token and RBAC changes also reviewed by the security reviewer. | Reviewer | Approved and merged pull request |
| 2 | Acceptance criteria pass | Every test case linked to the story's acceptance criteria has passed | Task owner, then QA lead | Test case results (test plan, Section 5) |
| 3 | CI passes with no high or critical security findings | The four required checks pass: **Lint, test and build** (since T2.16 with `npm audit --audit-level=high`), **Secret scan (Gitleaks)**, **CodeQL** (no new high or critical alert) and, since 27/12/2026, **Browser checks**; push protection has not been bypassed | Author and reviewer | CI run linked from the pull request |
| 4 | Deployed to HTTPS staging, verified on mobile and desktop, no critical accessibility issues | Change is live on staging over HTTPS; UI changes checked at 360 px (mobile) and 1280 px (desktop); axe shows no critical violations on changed pages. API-only changes are verified by calling the endpoint on staging. | Task owner | Screenshots and axe results in `docs/test-evidence/` |
| 5 | Product Owner accepts it at the Sprint Review | Live demonstration of each acceptance criterion | Product Owner | Sprint Review notes |

## 4. Checklists

### 4.1 Before requesting a review (author)

- [ ] Branch and pull request title include the task ID
- [ ] The task's acceptance criteria are met
- [ ] Tests added or updated; `npm test` passes locally
- [ ] `npm run lint` and `npm run build` pass locally
- [ ] No secrets, passwords, keys or `.env` files in the change
- [ ] User input is validated and errors are handled (API changes)
- [ ] Documentation updated if behaviour or setup changed
- [ ] Pull request template filled in; reviewer requested

### 4.2 Before approving (reviewer)

- [ ] The change does what the task says, and nothing unrelated
- [ ] Code is readable; no obvious bugs or leftover debug code
- [ ] Tests cover the new behaviour, including at least one failure case
- [ ] No secrets or personal data in code, tests or screenshots
- [ ] All four required checks are green (the dependency scan runs inside **Lint, test and build**)
- [ ] The **CodeQL** check is green, or every alert it raises is fixed or explained in the pull request

### 4.3 Before the Sprint Review (story owner)

- [ ] All tasks in the story are merged
- [ ] All linked test cases have passed and results are recorded
- [ ] Deployed to HTTPS staging and checked on mobile and desktop
- [ ] No open Critical or High defects for the story
- [ ] Demo steps prepared for each acceptance criterion

## 5. Sprint 1 notes

- **Staging deployment.** From T1.19, every merge to `main` that passes CI is deployed to staging automatically. Items merged before the first automatic deployment complete DoD item 4 once they have been verified on staging.
- **Accessibility threshold.** "No critical accessibility issues" is measured with axe, which rates each issue as minor, moderate, serious or critical. Critical issues block Done. Serious issues are logged as Medium defects and planned at backlog refinement.
- **Severity levels** for defects are defined in the test plan, Section 6.
- **Merges without an approving review.** Branch protection requires one approval. It is not enforced for administrators; from Sprint 3 each bypass is recorded with its reason ([action B1](test-evidence/sprint-3/b1-merge-rules.md)). During Sprints 1 and 2, most pull requests were merged by the team lead after his own verification (tests, CI and staging checks) because no reviewer was available in time. Self-verification does not meet DoD item 1. Each one counts as peer-reviewed only once a teammate has approved it on GitHub. Review-based test cases (for example TC-02-02 to TC-02-04) stay open until then.

  Merged pull requests with no approving review from anyone other than their author, from the GitHub reviews API on 28/12/2026 (109 of 158 merged; all opened by the team lead; it was 101 of 150 on 25/12/2026 and 103 of 140 on 23/12/2026): #1 to #10, #13, #16 to #18, #22 to #26, #29, #30, #34 to #36, #38, #42, #44, #46, #48, #51, #52, #54, #55, #62 to #64, #66, #68 to #70, #72 to #78, #80 to #83, #85 to #91, #94 to #102, #109, #110, #116 to #118, #120, #121, #123, #126, #130, #132 to #134, #137 to #139, #141 to #147, #150 to #158 and #160 to #169. Gagan Shrestha approved #11, #21, #45, #50, #53 and #58 after they were merged (07/12/2026), #79 (14/12/2026), #129 (20/12/2026), and #108, #119, #122, #124, #125, #131, #136, #140, #148, #149 and #159 after they were merged (24/12/2026). GitHub still shows #11 as "changes requested", because the team lead's earlier request for changes was not dismissed. This list is updated as after-the-fact reviews are recorded.
