# Domain navigation Phase 3: implementation report

Branch `feat/domain-nav-phase3` (worktree `.claude/worktrees/domain-nav-phase3`), from `96a340c` (Phase 2 sign-off) to
**`20d9904`**: 21 commits, 100 files, +8964 −551 (16 to `fb0d04f`, the authorized fix pass in 4, then the learner's
recovery decision in 1). Plan: `docs/superpowers/plans/2026-12-17-domain-navigation-phase3.md`
(revision 6). Ledger: `.superpowers/sdd/2026-12-17-domain-navigation-phase3/progress.md` (git-ignored). After `20d9904`
came `222f0f7` (startup recovery messages), then the commit "Fix Domain Home roadmap ownership and progress" (the I1/I2
fix pass, section "I1/I2 fix pass" below), which also carries this report, the plan and the spec, committed at the
learner's authorization of 2026-12-19; until then they were uncommitted. Nothing was pushed; no PR, merge, release or
deployment.

## A. Task status

| Task | Result | Commit(s) |
|---|---|---|
| 1 Exam sittings, append-only in the database | done | 5fa2af1 |
| 2 Sittings: record, correct and list | done | bf05501, 8cf7c14 (reset probe) |
| 3 The learner's order of a Domain's preparations | done | fb748dd |
| 3b Every unfinished session of a preparation | done | 65e1617 |
| Checkpoint 1 fix: INSERT OR REPLACE can't replace a sitting | done | fbd9b18 |
| 4 Sittings and order: frontend types and rules | done | 1d4bb33 |
| 5 Domain Home model | done | 545e3c0 |
| Checkpoint 2 fixes | done | 6f520d3 |
| 6 Study, Proven, Recent, set-up checklists | done | 61cdd00 |
| 7 Compose the existing reads | done | fbf5fb7 |
| 8 Domain Home: the page | done | b8a0db9 |
| 8b Runner: ask before submitting a timed-out paper (`?timeUp=ask`) | done | f08c555, 6875373 (trailing blank line) |
| 9 Browser tests and a performance budget | done | 2caa919 |
| 10 Docs (CLAUDE.md, Domains wiki, release note, Architecture) | done | fb0d04f |
| Final whole-branch review (opus) | no Critical, no Important, 9 Minor | none (no fix pass) |
| Fix pass, authorized 2026-12-18 after the final audit (four items) | done | 7ed8373 |
| Fix pass: review follow-up (heading description, spec wording) | done | 270218b |
| Fix pass: spec, what a backup taken again after a failed start holds (two review rounds) | done | 4b5bbfd, 3efedeb |
| Recovery: the first backup of the upgrade's step, never a retry's (the learner's decision, 2026-12-18) | done | 20d9904 |
| Startup recovery messages follow the recovery rule (authorized 2026-12-18) | done | 222f0f7 |
| Final independent audit at `222f0f7`: I1/I2 fix pass and "completed" wording (authorized 2026-12-18 and 19) | done | 6614610 |

## A2. Commit record

- `5fa2af1` (Task 1) was approved separately.
- The next 15 commits, `bf05501` to `fb0d04f`, were covered by the Autonomous Execution Mandate (2026-12-17), including
  the four fix commits `8cf7c14`, `fbd9b18`, `6f520d3` and `6875373`.
- `7ed8373`, `270218b`, `4b5bbfd` and `3efedeb` were made under the fix-pass authorization of 2026-12-18 and the
  Mandate; `20d9904` records the learner's recovery decision of the same day (documentation only).
- `222f0f7` (startup recovery messages) and `6614610` (I1/I2, with this report, the plan and the spec) were each
  approved by the learner before they were made (2026-12-18 and 2026-12-19).
- No commit was amended, squashed or rebased. Nothing was pushed.

## A3. Fix pass (2026-12-18)

1. **Time-up panel.** When it appears (on load, or after a refused save), focus moves to its heading, which is
   focusable by script only (`tabIndex -1`). The heading is described by the number of answers the server holds, plus,
   when there are any, the line saying answers kept on this device won't be sent. Tab then goes to Submit saved
   answers, then Not now. `PageHead` gains optional `titleRef`, `titleTabIndex` and `titleDescribedBy`.
2. **Change order.** After Up or Down, focus stays with the moved preparation: on the same button, or at the top or
   bottom (where that button is now disabled) on its other one.
3. **Lint.** The unused `openPreparation` is gone from `HomePage.tsx`: 0 errors, 64 warnings, the Phase 2 baseline.
4. **Recovery wording.** The Domains architecture spec (four passages, each marked as a correction) and the
   `backup_before_data_steps` docstring now say: restore the newest backup named after the first data step of the
   upgrade being undone, never the oldest backup indiscriminately. Migration code, wiki and release note unchanged.

Tests written first, each seen to fail:
- `ExamRunnerPage.test.tsx`: "after a refused save, focus moves to the time-up heading, which says what the server
  holds" (focus, description, Tab order) and "a paper already out of time on load puts focus on the time-up heading";
- `ChangeOrderDialog.test.tsx`: up to the top, and down to the bottom, by keyboard.

The review of `7ed8373` (opus, read-only) found it ready, with five Minors. Three were fixed in `270218b`, each in an
authorized item: the heading's description now includes the device line, which item 1 requires (the test was extended
and seen to fail first), and two inaccuracies in my own spec corrections. The other two were deferred at first. One
of those, the §9.6 paragraph, was then fixed. It belongs to the recovery passages item 4 says to correct consistently,
and the next review graded it Important.

Two more review rounds on the spec (`270218b`, then `4b5bbfd`) led to `4b5bbfd` and `3efedeb`. The spec now says:
- a backup from an upgrade's first start is exactly the previous release's database;
- a backup taken again after a failed start also holds every table, column and trigger that start added, because a
  failed step is logged and the start goes on;
- recovery restores the newest backup named after the upgrade's first data step, and a retry after a later step is
  named after that step.

I first rebutted one reviewer example and was wrong (see section D).

## B. Validation on `fb0d04f`

- Backend, full: `pytest -q` → 1585 passed, 3 skipped (deltalake not installed, pre-existing), 0 failed.
- Backend, each focused or database-dependent file alone, one at a time: sittings db 18, sittings api 21, domain order 17,
  unfinished sessions 14, exam detail clock 5, learning domains 11, phase 8 isolation matrix 185, subject isolation
  hardening 8, preparation isolation 17, real database isolation 12, OpenAPI contract 2: all passed.
  `test_settings_reset.py` alone: 6 passed, **1 failed** (`test_reset_clears_every_table_in_the_schema`), the pre-existing
  failure reproduced at baseline `96a340c`; with `test_learning_domains.py` first, 18 passed. Not described as passing alone.
- Frontend: `npm test -- --run` → 182 files, 2265 passed. `npm run typecheck` → 0. Lint → 0 errors, 65 warnings.
  **Correction:** this report first said "baseline 65". The Phase 2 baseline at `96a340c` was **64**. The extra warning
  was an unused `openPreparation` in `HomePage.tsx` (from `b8a0db9`), removed in the fix pass. `npm run build` → 0 (the
  usual chunk-size notice).
- `git diff --check 96a340c fb0d04f` → clean.
- Browser, full (`PREPBENCH_E2E_WORKERS=2`, PowerShell, Playwright's own exit code), three runs on the same commit:
  - run 1: 182 passed, 2 failed (navigation crawl `/preparations/4/edit` no heading; Workspace/Evidence axe contrast), 2 did not run (performance);
  - run 2: 182 passed, 2 failed (navigation crawl `/subjects/4` blank page with `net::ERR_INSUFFICIENT_RESOURCES`; Edit plan poll timeout), 2 did not run;
  - each of those four passed when re-run alone; none is on a page this branch changed except via shared primitives;
    the machine sat at 17.5 of 23 GB commit at rest (other programs open);
  - **run 3: 186 passed, 0 failed, 0 skipped, exit 0**, performance included: Domain Home settled in 1030 ms with 37
    requests (budget 1750 ms).

## B2. Validation on `270218b` (after the fix pass)

- Frontend, on the final tree: `npm test -- --run` → 182 files, 2269 passed (2265 plus the 4 new tests).
  `npm run typecheck` → 0. `eslint .` → 0 errors, **64 warnings** (the Phase 2 baseline). `npm run build` → 0.
  The same checks on `7ed8373` gave the same results.
- Backend, full: `pytest -q` → 1585 passed, 3 skipped, 0 failed, run on the `7ed8373` tree. `270218b` changes no backend
  file. The standalone `test_settings_reset.py` failure is pre-existing and was not re-run alone in the fix pass.
- `git diff --check 96a340c 20d9904` → clean.
- Browser, full (`PREPBENCH_E2E_WORKERS=2`, PowerShell, ports checked free, no edits during the run), on `270218b`:
  **186 passed, 0 failed, exit 0, 34.6 min, first attempt**, accessibility, responsive and performance included.
  Domain Home settled in **1096 ms** with 37 requests (budget 1750 ms).
- Reviews (opus, read-only, independent of the author):
  - `7ed8373`: ready, five Minors;
  - `270218b`: code and test ready, spec not ready (Important);
  - `4b5bbfd`: not ready (Important, consistency);
  - `3efedeb`: **ready**: no Critical or Important; Minors deferred (below);
  - `20d9904`: **ready** for what it covers; flagged the startup message below (outside the commit).
- `20d9904` changes documents and one docstring; no test reads those documents. `test_domains_migration.py` and
  `test_domain_order.py` were re-run on it: 34 passed.
- Startup recovery messages (uncommitted, on `20d9904`): the two new tests failed first, then passed. Focused
  (`test_review_fixes`, `test_domains_m3_migration`, `test_domains_migration`, `test_domain_order`, `test_install_paths`):
  76 passed. Full backend: **1587 passed, 3 skipped, exit 0** (1585 before, plus the 2 new). `git diff --check` clean.
  Review (opus, read-only): first pass not ready, two Important: the message didn't say to copy the backup *to*
  `exam_simulator.db`, and it assumed a backup existed when an upgrade without a data step takes none. Both fixed,
  tests updated first (seen failing); re-check: both resolved, nothing false or contradicting the rule or the wiki.
  A later source rewrap of one m3 line leaves the string identical (its whole-text test passes).
- Startup recovery messages, second wording pass (the learner's three changes, 2026-12-18): a real file-name example
  (`pre-domains-pins-v1-<UTC timestamp>.db`); the m3 text names "the first data step of the entire upgrade (which might
  be domains-pins-v1, not domains-m3-v1)"; "Do not choose the newest backup; a backup made by a retry may contain partial
  changes from the failed start." in both. Both exact-message tests updated first (seen failing), now also asserting
  "because it is newest" and "its first data step" are gone. Focused: 76 passed. Full backend: **1587 passed, 3
  skipped, exit 0**. `git diff --check` clean. Final review (opus, read-only): **not ready, two Important, both from
  the learner's exact wording, left for the learner's decision**: I1 "Do not choose the newest backup" drops the
  rule's "merely because it is newest"; on this release's first failed start the one `pre-domains-order-v1-…` file is
  the earliest, the newest and the right one. I2 the only example is pins; on this release's upgrade the right file is
  `pre-domains-order-v1-…`, and with "earliest" the example points toward the oldest pins backup. Minors: hyphens vs the
  Details line's underscores; the m3 text omits "never another step's" (the outer message says it).
- Startup recovery messages, third wording pass (the learner's decision on I1 and I2, 2026-12-18): the full message now
  says "Select the earliest backup from the current upgrade attempt whose name matches this upgrade's first data step",
  gives both prefixes (`pre-domains-pins-v1-<UTC timestamp>.db` for the Domains pins upgrade, `pre-domains-order-v1-<UTC
  timestamp>.db` for this Domain Home release) and "Do not select a later backup with the same prefix merely because it
  is newer; ..." (file names plain, not in backticks: the message is plain text). The m3 text keeps "the first data step
  of the entire upgrade, not this step itself", and **departs from the learner's instruction to name
  `domains_order_v1` there**: plans waits for m3's marker and order for plans', and the backup is named after the first
  pending step, so whenever the m3 stop shows the first step was pins or m3. The text names pins, or m3 only if the
  release upgraded from had already run pins, and rules out `pre-domains-order-v1`. Both exact-message tests updated
  first and seen failing (also asserting "Do not choose the newest backup" is gone). Focused: 76 passed. Full backend:
  **1587 passed, 3 skipped, exit 0**. `git diff --check` clean. Final review (opus, read-only): **ready to commit**, no
  Critical or Important; the m3 departure checked against the code and judged correct. Minors deferred: the outer
  example names order while the m3 Details rule it out (framed as examples, not contradictory); backticks dropped; the
  m3 condition asks what the learner may not know; the wiki and CLAUDE.md examples name only pins and order
  (pre-existing); the m3 text is singular when several roadmaps are named (pre-existing).
- `4b5bbfd` and `3efedeb` change only the spec, which no test reads. The test results above are from `270218b`'s tree and
  still apply.

## C. Repository state at `20d9904` (historical, before `222f0f7` and `6614610`)

*Kept as recorded on 2026-12-18. The state at close-out is in "Phase 3 close-out" below.*

HEAD `20d9904` on `feat/domain-nav-phase3`. `git status`: only `?? docs/superpowers/` (plan, spec, this report). Git-ignored and kept: the ledger directory,
`test-results/`, e2e databases, `logs/`. Disclosed side effect from Task 1's baseline: one early run appended to
Phase 2's ignored `logs/exam_simulator.log` and created/removed its ignored test database; Phase 2's branch and tracked
files were not changed. The learner's database, recordings and secrets were never opened.

## D. Outstanding risks

- **Recovery rule: decided by the learner on 2026-12-18, recorded in `20d9904`.** Recovery restores the earliest backup
  named after the upgrade's first data step in the current attempt, taken before the first start tried the
  migration. It never restores a later retry's backup (a failed step is logged and the start goes on, so a retry's
  backup can hold that start's changes, e.g. the plan-sheet trigger the pre-Domains import trips), never another
  step's, and stops rather than guess. Written into the spec (§9.3, §9.4, §9.6, §10.3), the
  `backup_before_data_steps` docstring, the Domains wiki, the release note and CLAUDE.md. Migration code unchanged.
- **Startup recovery messages: corrected and committed as `222f0f7` (authorized 2026-12-18; the learner accepted the m3 wording, which rules out `pre-domains-order-v1`, see B2).** No push, PR, merge or release.
  `_raise_if_migrations_failed` no longer says "Restore your last backup ... and try again". It now points to the
  Recovery steps in `docs/wiki/Domains.md`: move the database aside; copy to `exam_simulator.db` the earliest backup
  named after this upgrade's first data step from the current attempt; never the newest because it is newest; never
  another step's; stop if it can't be identified; then start the previous release; and, if this upgrade took no backup
  (none is taken without a Domains data step to run), restore nothing. The m3 precondition message says the same in
  short instead of "restore the backup in backups/". Only the two strings changed; migration, backup creation and
  naming, startup order and failure handling are untouched. Pinned by
  `test_a_failed_migration_points_to_the_first_backup_and_the_recovery_steps` (whole message) and
  `test_the_stopped_step_says_which_backup_takes_you_back` (whole m3 text), both seen failing first.
- (Historical, 2026-12-18.) The full browser suite is close to this machine's memory limit with two workers: two of three runs lost a test or two
  to load (the crawl twice). A clean run needed the third attempt.
- R6 (plan): Home's own Continue on a timed-out mock still submits at once; only Domain Home's links ask first.
- The deferred minors below, chiefly: a late session check can still navigate after another click (the runner's guard
  still protects the paper). The focus findings were fixed in the fix pass.
- Kept deferred on purpose (fix-pass brief): answers kept on the device during the 30-second grace are discarded when
  the learner confirms Submit saved answers on the time-up panel. This follows the approved server-time-up behaviour.
- `domains_order_v1` can change a Domain's displayed order once, because it numbers members by creation date (the
  approved rule, unchanged). Phase 4 must check this against real data before the learner upgrades.
- The data step `domains_order_v1` runs on the learner's install at first start of this release; it backs up first
  (`pre-domains-order-v1-…`). It was tested on throwaway databases only.

## E. Remote safety

No push, pull request, merge, rebase, amend, force-push, release or deployment. Phase 1 and Phase 2 branches untouched.

## Rulings I made (ledger order, each with its cost if wrong)

- Task 1: Ruling: model file was written before its test — set aside, tests written and run RED (16 failed: no table), then restored unchanged — TDD order kept — none.
- Task 1: Ruling: test_settings_reset.py's _fill_every_table gives exam_sittings a certification (made if none) and result 'passed' — the table's own trigger and CHECK refuse the generic probe row; no assertion changed — if wrong, the reset test could miss a table (it still asserts every table empties).
- Task 1: Ruling: regenerated docs/api/openapi.json and frontend/src/types/generated/api.ts in Task 1 (plan puts regeneration in Task 2) — SubjectDeleteCounts gained exam_sittings here, and rule 10 forbids committing a schema change without them; full suite had 1 failure, test_openapi_contract — none.
- Task 1: Ruling: task-done runs tests/test_exam_sittings_db.py only, not with tests/test_settings_reset.py as the brief's command pairs them — run alone, the reset file has the pre-existing baseline failure (test_reset_clears_every_table_in_the_schema, reproduced at 96a340c), which would block the ledger line; that test is NOT described as passing; the reset file's sitting test passes and the full suite (1526 passed, 3 skipped) is the evidence — cost if wrong: none hidden, the failure stays documented.
- Task 2: Ruling: corrected_on is the local date of the correction's created_at (to_local_date), not its UTC date — the app shows dates in the learner's local day (timeutils), and a correction made between 00:00 and 05:30 IST would otherwise show yesterday — cost if wrong: a one-day difference near midnight.
- Task 2: Ruling: the 409 message is "That entry was already corrected: correct the newer entry." (contains the plan's phrase) — readable sentence — none.
- Task 3: Ruling: the numbering test's ids now run against creation order (14,12,13,11), so ordering by id alone gives a different answer — the plan's data didn't separate the two, and the first mutation would have passed — none.
- Task 3: Ruling: an empty Domain accepts PUT order with [] (the list is exactly its members); the plan lists "empty" as a 422 only "for a Domain with members", and the test covers that — none.
- Task 3b: Ruling: test_home_resumable_is_unchanged asserts Home's rule directly (newest within 3 days by session_belongs_to, including a session filed under another preparation with the same string, and the same seven keys) rather than a before/after snapshot — a snapshot would pass whatever the rule, the direct assertion fails if the shared query changes Home — none.
- Task 3b: Ruling: time_up is seconds_remaining == 0 with remaining truncated to whole seconds, as get_resumable already computed it (§6 defines it so) — up to 1 s earlier than the exact deadline — negligible.
- Task 4: Ruling: ExamDetail.time_up/seconds_remaining are required in the type (the server always sends them), so three test fixtures that build an ExamDetail gained them — an optional type would let the runner read undefined as "time left" — none.
- Task 4: Ruling: examClock.ts also exports serverTimeMs (the one reader of a naive-UTC server time), used by remainingSeconds and by the clock's nextDeadline, instead of a second copy of the parsing — the plan named only the optional argument — none: remainingSeconds' behaviour is unchanged and its new test pins it.
- Task 4: Ruling: sittingHistory orders by sat_on, then id (a later entry first on the same day) — the plan says "newest first" without a tie-break — none.
- Task 5: Ruling: the baseline-line test first asserted the lines don't match /ready/i, which matches "readiness" in the plan's own required line; it now asserts the lines equal exactly that one line — a test defect, the model unchanged — none.
- Task 5: Ruling: the model returns links as {to, prepId}; the components turn them into hrefs through usePrepLink() (plan §7.2: every link through usePrepLink), so the model stays pure — none.
- Task 5: Ruling: You are here: a certification whose sittings are loading or failed takes no marker, and the marker does not pass it to a later certification (never invent, rule 2) — briefly no marker while sittings load.
- Task 5: Ruling: a scenario whose pack content isn't loaded counts as unfinished only with an open check attempt (no completed_at); its answered/total comparison needs the pack's check count, which is never guessed — a half-answered scenario may be missing from Pick up here until the pack detail loads (Task 6/7 load it).
- Task 5: Ruling: dates read "2 Mar 2026" from a fixed English month list (dayLabel), not toLocaleDateString, so the model's text is the same on every machine and in tests — the app's other screens use the locale's format.
- Task 5: Ruling: the model has pickUpUnknown (names whose roadmaps, details, attempts or unfinished read is missing) so Pick up here can say it may be incomplete — the plan only requires that failed reads never invent values — none.
- Task 5: Ruling: the Domain's own roadmap step appears whenever chooseRoadmap returns one, including a loose (unassociated) roadmap, which yields "Start a roadmap" → /roadmaps, as §7.1 says literally — if wrong, a Domain without its own roadmap shows a Start-a-roadmap step.
- Checkpoint 2: Ruling: Important 2 — only the pack version the context reads (a member's effective content_packs, the Domain's pins) counts for open scenarios; D6 says "in that context" and is silent on version — a half-answered older-version scenario is no longer listed, but the scenario page can't continue it anyway.
- Checkpoint 2: Ruling: three existing scenario tests used a member with no kafka pin; they now use KAFKA_READER (kafka v2 pinned), so they still test what they named — none.
- Checkpoint 2: Ruling: an id in possible_subject_ids found in neither archivedMembers nor preparations reads "another preparation's" — no name or place is invented (rule 2) — the learner sees less detail for a preparation archived outside this Domain.
- Checkpoint 2: Ruling (declined to judge): a skill given the Domain's roadmap as inherited shows "Start a roadmap → /roadmaps/<id>" beside the Domain step resuming it — follows §7.1's linked row — a duplicate-looking pair if inherited enrolments aren't active for the skill.
- Checkpoint 2: Ruling (declined to judge): every lab experiment with a fresh run's predict row is an open item, per D7 — none.
- Checkpoint 2: Ruling (declined to judge): a check committed but never completed counts as open, per D6 — conservative.
- Task 6: Ruling: Recent's Say-it answers need a read §4 doesn't list: ContextReads gains sayIt (the context's interview questions, filtered by parseSayItSource), which Task 7 reads per context with getInterviewQuestions — the brief's test names Say-it answers — one more request per context against the 2000 ms ceiling.
- Task 6: Ruling: Recent reads mocks from mockHistory, topics started and demonstrated from the active enrolments' topic dates (a topic is completed only by demonstration), checks from the service's scenario_check evidence with a verdict, finished lab runs from attempts (retrieve completed, every run), and sittings from created_at ("Recorded" or, with supersedes_id, "Corrected"). Nothing reads a roadmap's created/updated date, so an import never appears — none.
- Task 6: Ruling: Study lists a pack once per owner (the Domain's pin and a skill's own pin of the same pack are two entries, each with its own version and marks) while the header counts distinct packs — "counted once" read as the count — if wrong, Study shows the same guide twice under two owners.
- Task 6: Ruling: the header's roadmap count is null while any roadmaps read is unknown (never a smaller number); the Study checklist needs a known count of 0 — the component shows the count as unknown briefly while loading.
- Task 6: Ruling: lab links in Study stay in the component (today's labLinks with learningLabStatus, §7.2 keeps capabilities for this) rather than in the model — none.
- Task 6: Ruling: the gap and checklist links go to /domains#domain-<id> (D9's Domain settings link), and the set-up checklist offers "Put a preparation in this Domain" and "Create a preparation" (/preparations/new) — the plan names the archived line only — none.
- Task 6: Ruling: labRunItems now shares labRuns() with Recent (every run per track, latest flagged); Pick up here still lists only the latest unretrieved run (D7) — none: the Task 5 lab tests still pass.
- Task 7: Ruling: the hook takes a fourth argument, preparations (KnownPreparation[] from the provider), because DomainHomeInput needs it to name an uncertain paper's possible owners and the plan's signature has three — none.
- Task 7: Ruling: the generation guard is the effect's own `live` flag plus a load key (Domain id, its pins, members' ids, kinds and pins) rather than a numeric counter; the key also restarts the load when a pin changes, so chapter marks follow an upgrade — none.
- Task 7: Ruling: reload() resets every part to loading before fetching again, so sections show their loading state briefly — the alternative (keeping stale values) could show a session already submitted.
- Task 7: Ruling: Say-it answers are read with getInterviewQuestions({subject_id|learning_domain_id, limit: 500}) per context (Task 6 ruling) — one request per context.
- Task 8: Ruling: SessionAction is a plain <a href> that navigates itself (component="a"), not a RouterLink — a RouterLink prevents the default on every plain click, so the untimed test's "default not prevented" could not hold; the test now asserts navigate(href) with no read — cost if wrong: an untimed link opens through navigate() rather than the router's own click handler (same address, same history entry).
- Task 8: Ruling: no PLAIN entry for the uncertain session's /exam/<id> — its href goes through prepLink(item.to, null), which the link check already reads as kept, and the check's "no exemption that no longer applies" test would fail on an entry that matches nothing — cost if wrong: none to links; the plan's wording differs from the file.
- Task 8: Ruling: a paper found already submitted reloads every read (reload()), not only that owner's unfinished list — the loader has one reload — cost if wrong: one extra round of reads after a rare event.
- Task 8: Ruling: an empty Pick up here (nothing unfinished and nothing unknown) is removed once settled, like the other sections (plan §4 "removed only after it has settled") — cost if wrong: the learner sees no "Nothing unfinished" line.
- Task 8: Ruling: the HomePage Domain test no longer asserts getEvidence is never called — Proven reads each preparation's and the Domain's evidence by design (D10); it still asserts no Track Home figures (getFocusTopics) are read — cost if wrong: none; the claim was about Track Home's reads.
- Task 8: Ruling: the old DomainHome tests "says plainly when there is nothing to practise" and "points to its preparations' practice" are dropped — their Practice section is replaced by Your path and Study (plan §7.2) — the certification practice, no-mock and lab claims are kept against the new links — cost if wrong: that copy is gone from the page.
- Task 8: Ruling: Panel gains an optional aria-busy prop (primitives.tsx) so a section region can report "settled" (plan §4) — cost if wrong: one more passthrough prop on a shared primitive.
- Task 8: Ruling: the 390px and dark-mode visual check of the new page is carried into Task 9, where the browser suites (accessibility.spec, responsive.spec) and a running app are set up — cost if wrong: a layout or contrast fault is found one task later.
- Task 8b: Ruling: on a refused save with the marker, the browser's own zero still runs today's handleTimeUp first; only with time left on the browser's clock does the runner re-read GET /exams/{id} — §7.3 keeps the on-screen countdown reaching zero as today's rule, and the re-read exists for the server-called-time case (R8) — cost if wrong: a marked paper refused at the browser's zero submits without asking, as any paper does at zero.
- Task 8b: Ruling: "Not now" is a plain link to "/" (Home is the link rule's own exception) — cost if wrong: none; Home opens as the header's context.
- Task 8b: Ruling: the count lines say "1 answer is"/"isn't" for one, "<n> answers are"/"aren't" otherwise — the plan's template wrote the plural only — cost if wrong: wording.
- Task 9: Ruling: Study links a skill's own pinned guide to its lab, under that skill (prepLink(lab, skillId), "<Lab>, opens <skill>"), by the skill's own learningLabStatus — the plan's test "follow the skill's ADF Behaviour Lab link in Study" and spec §4 ("each skill's own pin, labelled … scenarios and lab") need it, and Task 8 linked only the Domain's pins; fixed test-first in this task — cost if wrong: one extra link per skill-pinned guide with a lab.
- Task 9: Ruling: the performance fixture's Proven item is a demonstrated ADF lab Predict row, not a scenario check — both are demonstrated evidence from GET /evidence, and the lab row is written exactly as the lab writes it (as workspace-evidence.spec does) — cost if wrong: none for the measurement; every section is non-empty either way.
- Task 9: Ruling: the time tests' "1 minute" exam format was accepted by the API (exam_minutes ge=1), so no shorter-limit ruling was needed.
- Task 9: Ruling: the "a paper that names no preparation" focus-bar check is "no text naming the certification on the runner", since the plain bar renders nothing with no preparation open (PrepBar unit test, Task 8b) — cost if wrong: none.
- Task 10: Ruling: R2 wording — restore the backup the upgrade being undone took, named by its first step (pre-domains-pins-v1 for Domains, pre-domains-order-v1 for this release), the newest of that name, never an older one; the release note keeps its own upgrade's file and says a later upgrade has its own — cost if wrong: wording only; Phase 4 rehearses it.
- Task 10: Ruling: docs/wiki/Architecture.md:106 listed three data steps; the fourth (domains_order_v1) is added there though the plan's file list omits Architecture.md — it states the startup order, which this release changes — cost if wrong: none.
- Final: Ruling: reused ids across two tabs (a deleted member's id reused by a new preparation while Domain Home is open) — outside the plan; a refresh shows the truth; needs two tabs and a delete — cost if wrong: one stale card until refresh.
- Final: Ruling: "Not now" leaves a timed-out paper unfinished with no discard — plan D22 as approved — cost if wrong: the paper waits on Domain Home until submitted.
- Final: Ruling: the browser's leave prompt on the guard panel — kept: the paper is still in progress, so the prompt is truthful — cost if wrong: one extra confirmation.
- Final: Ruling: saving a new order re-reads every section — harmless, the plan is silent, the reads are local — cost if wrong: a short re-load.
- Final: Ruling: Proven's top five ranks the Domain's and its preparations' items together by level, then date — spec §5 ("strongest first, then most recent … top five, then All evidence"); no figure is combined — cost if wrong: product call for the learner.
- Final: Ruling: with the marker, a refusal at the browser's own zero still submits via handleTimeUp — stands as ruled in Task 8b (§7.3 keeps the countdown's zero rule) — cost if wrong: that one case submits without asking, as any paper at zero does.

## Deferred minors

- Final: minor (deferred): CP1 M1 set_order race (membership checked outside the write; a concurrent leave could keep a stray position) — single-learner local app.
- Final: minor (deferred): CP1 M2 a learner session with NULL start_time makes the unfinished read 500 for that preparation (Domain Home would show that read failed) — every app-created row has start_time.
- Final: minor (deferred): CP1 M3 a COMPLETED timed paper's detail still reports a live clock — the plan's consumers (revalidation, Task 8b) check status first; revisit if Task 8b reads time_up without status.
- Final: minor (deferred): CP1 M4 an IntegrityError other than the correction race is a 500 (e.g. the preparation deleted mid-request).
- Final: minor (deferred): CP1 M5 the join-race test is probabilistic (two threads may serialise).
- Final: minor (deferred): CP1 M6 the D19 rollback test raises before _leave's changes are flushed, so it doesn't prove a flushed leave is undone (the code does flush inside _join and rolls back on any error).
- Final: minor (deferred): CP1 M7 sitting ids may be reused after a cascade (rowid without AUTOINCREMENT); harmless, ids are compared only within one preparation.
- Final: minor (deferred): CP2 M1 — a failed or loading Domain roadmaps read drops the Domain's step silently (only pickUpUnknown names the Domain).
- Final: minor (deferred): CP2 M2 — a loose (unassociated) roadmap gives the Domain a "Start a roadmap → /roadmaps" step (plan-literal, ruling in Task 5).
- Final: minor (deferred): CP2 M3 — rule 3's "newest" mock relies on the server's start_time desc order; the model doesn't sort.
- Final: minor (deferred): CP2 M4 — on snapshots taken across a claimant change, member order decides certification vs uncertain.
- Final: minor (deferred): CP2 M5 — open Lakehouse challenges share one title and link.
- Final: minor (deferred): CP2 M6 — the "Started <date>" test depends on the machine's time zone near midnight (its fixture time is 09:00 UTC, safe in UTC and IST).
- ~~Final: minor (deferred): after a refused save turns on the guard, focus falls to <body> and nothing is announced~~ — fixed in 7ed8373 / 270218b.
- Final: minor (deferred): a session check that answers after the learner clicked elsewhere can still navigate to the runner (useSessionOpen.ts:50-66) — skip navigate after unmount or a newer click.
- Final: minor (deferred): "today" on an open Domain Home doesn't roll over at local midnight unless a session deadline or a visibility change moves `now` (DomainHome.tsx:64) — arm a midnight timer in useExpiryTick.
- Final: minor (deferred): the Study checklist says "Couldn't read PrepBench's guides." while the catalogue is still loading (model.ts:604, SetupChecklist.tsx:38) — keep loading and failed apart.
- Final: minor (deferred): a failed evidence read hides Proven with no "couldn't read" line (ProvenSection.tsx:17) — a provenUnknown list like pickUpUnknown.
- ~~Final: minor (deferred): Change order's Up/Down can drop keyboard focus when a button disables or its row moves~~ — fixed in 7ed8373.
- Final: minor (deferred): "Which preparation?" lists a Domain's preparations in the provider's order, not the learner's (PrepStateNotice.tsx:79-81) — map domain.tracks as PrepBar does.
- ~~Final: minor (deferred): backup_before_data_steps' docstring still says recovery restores the oldest backup~~ — fixed in 7ed8373 (the docstring and four spec passages).
- Final: minor (deferred): TimeUpConfirm counts the just-refused pick among answers "kept on this device", though it isn't stored (plan §7.3's wording).
- Audit N1 (lint warning from b8a0db9) — fixed in 7ed8373.
- Audit N2: grace-window kept answers are discarded on the time-up panel's submit (ExamRunnerPage.tsx, f08c555) — kept deferred per the fix-pass brief.
- Audit N3: the order backfill by created_at can change the displayed order once (database.py _domains_order_v1, fb748dd) — kept deferred; Phase 4 verifies against real data.
- Audit N4: append-only bypass through INSERT OR REPLACE INTO subjects or a kind change (no app path) — deferred.
- Fix pass: minor (deferred): the spec's §9.6 paragraph ("The backup predates every Domains schema change ... exactly the previous release's database") is untrue for a backup taken again after a failed data step; outside the four authorized passages.
- Fix pass: minor (deferred): backend/tests/test_domains_migration.py:331-332 docstring says the first backup is "the one recovery restores (§9.6)"; a test file outside the four items.
- Fix pass: minor (deferred): ChangeOrderDialog's first mid-list focus assertion would pass without the fix (React keeps that row's node); the boundary assertions fail without it.
- Review of 3efedeb, minor (deferred): §9.4 "a failed step is logged and the start goes on" can read as the app starting; the remaining steps run, then startup refuses (`_raise_if_migrations_failed`).
- Review of 3efedeb, minor (deferred): the retry test's variable `oldest` (test_domains_migration.py:359), with its docstring (above).
- Review of 3efedeb, nit (deferred): spec §10.3 retry bullet runs past the file's usual wrap.
- Review of 3efedeb, minor 1 → your decision (section D): the spec records the retaken-backup hazard, but neither §9.6 nor the wiki says what to do about it.
- Review of 20d9904, minor (deferred): the docstring and spec §9.3 leave the stop-if-unsure rule to §9.6.
- Review of 20d9904, minor (deferred): "dated after that restore" — backup names are UTC and the learner may remember the restore in local time; the docs say "(the time is UTC)" in the same step.
- Review of 20d9904, minor (deferred): a same-name backup also follows an interrupted start, not only a failed one (still covered by "may hold").

## Final independent audit at `222f0f7` (2026-12-18)

A separate Opus reviewer audited the branch read-only: **pass with conditions**, no Critical. Two Important findings in
Domain Home's model, both confirmed: I1, the Domain's roadmap step appears for a roadmap linked to no context (spec "if it
has one"); I2, a skill's step shows no progress (spec "Each step shows its own progress"). 16 Minors. Gate at `222f0f7`:
typecheck 0; lint 0 errors, 64 warnings; Vitest 2269 passed; build OK; backend 1587 passed, 3 skipped; full Playwright 183
passed, 1 failed (`guides.spec.ts:16`, passes alone), 2 not run (performance, passes alone, Domain Home 1025 ms). The full
run was not clean. Audit file: the session scratchpad's `audit/phase3-final-audit-222f0f7.md`.

## I1/I2 fix pass (2026-12-18 to 19, on `222f0f7`; committed as `6614610` with this report)

**What changed** (`frontend/src/services/domainHome/model.ts` only, plus tests):
- **I1.** `buildSteps` adds the Domain's roadmap step only when `chooseRoadmap(domainRoadmaps, ref)` returns
  `linked: true` (started in the Domain, or linked to it and not started). A roadmap linked to no context is listed for
  every scope but is never the Domain's own: no step. Ownership and linking are unchanged.
- **I2.** `roadmapRule` gives a skill's step, and the Domain's roadmap step, its own progress when the roadmap is started
  there: `<completed> of <total> topics completed`, from that roadmap's own summary (`progress.completed_count`,
  `progress.total_topics`: that context's enrolment; the server leaves retired topics out). Each step reads only its own
  context's summary; nothing is added up or borrowed. A roadmap not started there has no progress line.
- **Wording (learner's decision, 2026-12-19):** "topics completed", not "topics demonstrated", because an import can mark a
  topic completed without a demonstration (`roadmap_import_service.py`).
- **Empty roadmap:** a started roadmap with no topics reads `No topics yet` (never "0 of 0", and no longer
  `Every topic is demonstrated or skipped.`), only once its detail has been read.
- **Detail loading or failed:** the step keeps the summary's count only when the summary has topics, then
  `Reading its roadmap…` or `Couldn't read its roadmap, so its next step isn't shown.` It never shows a zero it lacks or
  `No topics yet`. A failed roadmaps (summary) read is unchanged: the step says its roadmaps couldn't be read.

**Tests, written first:**
- `model.test.ts`: 13 tests (skill progress; two skills each their own; not started, no line; empty; detail failed with
  another skill's figures untouched; empty summary with the detail failed; empty summary with the detail loading;
  Domain roadmap progress; linked but not started still offers Start; loose roadmap gives no Domain step; loose roadmap in
  a single-preparation Domain; Domain empty roadmap; Domain detail failed with a skill's figures untouched).
- `DomainHome.page.test.tsx`: 2 tests (a skill card's own progress and no Domain card for a loose roadmap; "No topics yet"
  and a failed detail showing no count or "No topics yet").
- `e2e/domain-home.spec.ts`: 2 tests against the real backend (linked versus loose roadmap with each step's own progress,
  then a roadmap made in the Domain; an empty started roadmap, and two roadmaps whose detail reads are made to fail with
  `page.route`, one with topics and one empty).
- RED evidence: on `222f0f7`'s model, the progress, empty, loose-roadmap and page tests failed for the intended reasons
  (no progress line; a loose roadmap gave a Domain step). After the wording decision, all 11 tests carrying the new
  wording or the empty and unread rules failed on the "demonstrated" version (old wording; "0 of 0"; a zero shown with the
  detail unread). The two new e2e tests failed on `222f0f7`'s model (3 articles where 2 were expected; "No topics yet"
  missing), run with that model swapped in and then restored (hash checked). Two guard tests (not started, no line;
  linked but not started) pass on both versions by design.

**Validation on the final working tree** (logs in the session scratchpad's `audit/finalgate/`):
- Domain Home Playwright spec (`e2e/domain-home.spec.ts`, chromium project): 17 passed (5.1 min).
- Vitest, full: 182 files, 2284 passed.
- Typecheck: 0. Lint: 0 errors, 64 warnings (the baseline). Production build: 0. `git diff --check`: clean.

**Not rerun for this narrow frontend correction** (no backend, API, schema, migration, routing, exam or
performance-sensitive change): the full Playwright suite, the performance project and the backend suite. Recorded
earlier: a full Playwright run of 186 passed (section B2); at `222f0f7`, backend 1587 passed, 3 skipped, and the
performance project run alone passed (Domain Home settled in 1025 ms, budget 1750 ms). The last full Playwright attempt,
after the first I1/I2 change, was **not clean**: 183 passed, 1 failed, 2 did not run (performance, skipped after the
failure). The failure was the navigation crawl (`navigation.spec.ts:49`) hitting its 10-minute test timeout under load;
alone it passed in about 5.2 minutes. It was not a Domain Home failure. No clean full run exists for the current tree.

**Docs.** The plan's Steps bullets and the skill table now state the linked-only rule, the "topics completed" wording, the
empty roadmap and the unread detail. The Domains wiki is unchanged: it doesn't mention the progress line or the Domain's
roadmap step, which leaves it incomplete but not contradicting the screen.

**Independent review of the final diff** (a separate Opus subagent, read-only, modified no files; it re-ran the two unit
test files, 105 passed, and read the e2e tests without running them): **ready**, no Critical, no Important. Minors,
deferred (none changes I1/I2's correctness; wording is the learner's call):
- M1: `Every topic is demonstrated or skipped.` (pre-existing) now sits under "N of N topics completed", and Recent's
  "Demonstrated <title>" for any completed topic has the same import caveat; candidate wording "Every topic is completed or
  skipped." for the learner to decide.
- M2: no singular form ("1 of 1 topics completed").
- M3: no test where the Domain and a skill hold the same roadmap id with different progress.
- M4 (pre-existing): a failed Domain roadmaps read leaves out the Domain step with no message in Your path (Pick up here
  and the header show the failure).
- M5: after the reload, e2e test 1 doesn't repeat its no-total check (the unit tests cover it).

**Copy follow-up (learner's decision, 2026-12-19, review M1).** Two more lines claimed a demonstration the data may not
hold, so they now say "completed": the step line `Every topic is demonstrated or skipped.` is now
`Every topic is completed or skipped.`, and Recent's `Demonstrated <title>` is now `Completed <title>` (any topic whose
status is completed, imported or demonstrated). The internal `RecentKind` value `topic-demonstrated` is an identifier, not
copy, and is unchanged. UI copy and tests only: 3 expectations in `model.test.ts` updated first and seen failing on the
old strings (3 failed), then the two strings in `model.ts`; one test title reworded to match. Domain Home tests 140 passed;
Vitest 182 files, 2284 passed; typecheck 0; lint 0 errors, 64 warnings; build 0; `git diff --check` clean (logs in
`audit/copygate/`). No e2e test asserts either string, so no Playwright test was rerun for this change. The plan's skill
table and Recent test name now use the new wording. M1 is resolved; M2-M5 stay deferred.
Review of the copy follow-up (a separate Sonnet subagent, read-only, modified no files; Domain Home tests 140 passed):
**ready**, no Critical or Important. Minor, deferred: the internal kind `topic-demonstrated` could be renamed
`topic-completed` to match its label; it is never shown on screen. The roadmap page already used "Every topic is completed
or skipped.", so Domain Home now matches it.

## Phase 3 close-out (2026-12-19)

**Git.** `6614610` ("Fix Domain Home roadmap ownership and progress", parent `222f0f7`) holds exactly the seven intended
files: `model.ts`, `model.test.ts`, `DomainHome.page.test.tsx`, `e2e/domain-home.spec.ts`, and this report, the plan
and the spec. The tree was clean after it. Phase 4's work follows it on the same branch (see
`docs/superpowers/plans/2026-12-19-domain-navigation-phase4.md`).

**Validation history, kept apart.** Every result above is dated and belongs to the tree it names. The last full
Playwright run of Phase 3's tree (after the first I1/I2 change) was **not clean** (183 passed, 1 failed, 2 not run). The
final full-suite results for the branch are recorded below ("Final validation, Phase 4 candidate").

**Every deferred finding, classified** (release blocker / important technical risk / accepted minor /
documentation-only). "Still present" was checked against `6614610`. None is a release blocker; none is an important
technical risk on the learner's data (the rehearsal found no NULL `start_time` row, no tie in a Domain's creation dates,
and no order change).

| Finding | Still present | Class | Why it stands, and when to remedy |
|---|---|---|---|
| CP1 M1 / audit M2: `set_order` checks membership outside the write | yes | accepted minor | Needs two concurrent writers; a single local learner rarely has them. Readers tolerate a stray position; the next Change order fixes it. Remedy if sync or a second device arrives. |
| CP1 M2 / audit M16: a NULL `start_time` makes the unfinished read 500 | yes | accepted minor | No app path writes one; the learner's data has none (rehearsal). Domain Home marks that read failed, not silent. Remedy if an import can write such rows. |
| CP1 M3: a COMPLETED timed paper's detail reports a live clock | yes | accepted minor | Every consumer checks status first. Remedy if a reader uses `time_up` alone. |
| CP1 M4: an IntegrityError other than the correction race is a 500 | yes | accepted minor | Needs a preparation deleted mid-request. |
| CP1 M5, M6; fix-pass ChangeOrderDialog focus assertion; I1/I2 review M3, M5 | yes | accepted minor (test quality) | The behaviour is right and covered elsewhere; strengthen when the code next changes. |
| CP1 M7: sitting ids may be reused after a cascade | yes | accepted minor | Ids are compared only within one preparation. |
| CP2 M1 / audit M4 / I1/I2 review M4: a failed Domain roadmaps read drops the Domain step silently | yes | accepted minor | Pick up here and the header still show the failure. Remedy: a "couldn't read" line on the path. |
| CP2 M2: a loose roadmap gave the Domain a step | no | resolved | I1, `6614610`. |
| CP2 M3, M4, M5, M6 | yes | accepted minor | Server order, a claimant change mid-read, one Lakehouse title, a test's time zone near midnight. |
| Late session check navigates (audit M9) | yes | accepted minor | The runner's guard still protects the paper; the effect is a page change. |
| `today` doesn't roll over at midnight (audit M8) | yes | accepted minor | A pass that expired at midnight reads current until the page is revisited or reloaded. Remedy: a midnight timer in `useExpiryTick`. |
| Study checklist "Couldn't read" while loading; chapter-marks failure wording (audit M6) | yes | accepted minor | Wording in a failure or loading moment. |
| Proven and Recent vanish when their reads fail (audit M5) | yes | accepted minor | A local read failure; remedy with a `provenUnknown` line. |
| "Which preparation?" not in the learner's order (audit M12) | yes | accepted minor | Change order's sentence that claimed the sidebar follows the order was untrue; it is **fixed** in Phase 4 ("Your path and the switcher follow this order."). The list's own order is unchanged. |
| TimeUpConfirm's kept count; reused "saved in time" wording (audit M11) | yes | accepted minor | Plan §7.3 wording. |
| Audit N2 / M13: grace-window answers discarded on the guard's submit | yes | accepted by design | Plan R10, §7.3; the panel says so. |
| Audit N3 / M14: the order backfill can change the displayed order once | yes (rule) | accepted by design; verified | The rehearsal on the learner's data: **no Domain's order changes** (all four keep the previous release's order). |
| Audit N4 / M15: append-only bypass outside the app | yes | accepted minor | No app path. |
| Audit M1: the sittings 422 says "cannot be in the future" while the API takes tomorrow (UTC) | yes | accepted minor | API clients only; the dialog blocks the date first. |
| Audit M3: a half-answered scenario leaves Pick up here when its pack read fails | yes | accepted minor | Rare (a built-in pack read failing); remedy: mark the owner unknown. |
| Audit M7: `useExpiryTick` focus and timer overflow | yes | accepted minor | Overflow needs a paper over about 35,800 minutes. |
| Audit M10: focus and dialog loose ends after a save | yes | accepted minor | |
| I1/I2 review M1: "demonstrated" wording | no | resolved | `6614610` ("Every topic is completed or skipped.", "Completed <title>"). |
| I1/I2 review M2: "1 of 1 topics completed" | yes | accepted minor | Copy. |
| Copy review: rename `topic-demonstrated` | yes | accepted minor | Internal identifier, never shown; the learner said keep it. |
| Fix-pass doc minors: spec §9.6 "exactly the previous release's database"; the test docstring "the one recovery restores" | no | resolved (documentation) | §9.6 now separates the first backup from a retry's; the docstring matches the decided rule. The rehearsal confirms both (the retry's backup holds the failed start's column and table). |
| Reviews of 3efedeb and 20d9904: §9.4 "the start goes on" wording; variable `oldest`; §10.3 wrap; §9.3 leaves stop-if-unsure to §9.6; UTC note; an interrupted start | yes | documentation-only | Wording; none misleads the recovery the rehearsal followed. |
| R6: Home's own Continue on a timed-out mock submits at once | yes | accepted (plan follow-up) | Only Domain Home's links ask first, as approved. |
| Reviews of `222f0f7` (startup recovery messages): hyphens in the message vs underscores in Details; m3 text omits "never another step's"; outer example names order where m3's Details rule it out; backticks dropped; m3 asks what the learner may not know; wiki and CLAUDE.md examples name only pins and order; m3 singular with several roadmaps | yes | documentation-only | Wording of messages and examples; the recovery rule they state was followed exactly in the Phase 4 rehearsal. |

**Outstanding release blockers for Phase 3:** none.

## Final validation, Phase 4 candidate (2026-12-19 to 20)

On the tree committed after `6614610` with the Phase 4 work (rehearsal tooling, docs, the Change order wording fix):
typecheck and ESLint 0 errors (64 warnings, pre-existing); Vitest 182 files, 2285 tests; build passed; backend
1587 passed, 3 skipped; focused migration, isolation and integrity tests 294 passed. Full Playwright once, 3 workers:
**184 passed, 2 failed, 2 not run.** The failures (accessibility part 3: `/domains` still loading at the run's start;
the navigation crawl: `net::ERR_NETWORK_CHANGED`) each passed alone, and the performance project, skipped by the
failure, passed alone (Domain Home 889 ms, budget 1750 ms). They are load and infrastructure, not application
failures. The migration rehearsal is `docs/superpowers/reports/2026-12-19-domain-migration-rehearsal.md`.
