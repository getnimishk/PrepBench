# Domain navigation, Phase 3: Domain Home, preparation order and exam sittings. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Status: **revision 6, approved by the learner on 2026-12-17. Implementation is not yet authorized; commit, push, PR and
release each need separate approval.** Written 2026-12-17 from the code at
`96a340cefa7723861a7cde7e65223bdf2c2f61d5` (Phase 2, signed off), which this plan never changes. Revisions 1 to 5 were
reviewed on 2026-12-17; the change logs below say what changed and where.

## Change log: revision 5 → revision 6 (R10 correction only)

| # | Review item | Audit finding | What changed | Where |
|---|---|---|---|---|
| 1 | The grace was described as covering only saves in flight | `save_answer` compares the **arrival** time with `start_time + time_allowed_seconds + ANSWER_GRACE_SECONDS`. The constant's comment states the intent (a save that left as the clock reached zero), but nothing enforces it: any otherwise-valid save arriving within 30 s of the deadline is accepted. | §6 and R10 now say exactly that. The backend test is described as pinning the grace as it behaves. | §6, §13 R10, Task 3b |
| 2 | Phase 3's own rule | None | Stated as the intended behaviour: a marked Domain Home paper stops sending local answers once the server reports `time_up`, though the backend may still accept saves during the grace. A choice for this flow, not a server rule. | §7.3, §13 R10 |
| 3 | "saved in time" | The count is the server's `answered_questions`, which can include answers accepted during the grace. | The panel says `<n> answers are already saved on the server.`; Domain Home's timed-out lines and the ladder's sub-line say `the <n> answers already saved on the server`; the kept-answers line says `aren't saved on the server, and this page won't send them`. Test expectations updated. | §7.1, §7.3, Task 8b, §13 D20 |
| 4 | "Not now" wording | None | `Not now` keeps the local answers on the device, and this guarded flow never sends them. It no longer claims the server rejects every later save. Home's unchanged `Continue` may still send them, and the server accepts any that arrive within its grace. | §7.3, §13 R8 |

The 30-second grace is unchanged. Nothing else changed from revision 5.

## Change log: revision 4 → revision 5

| # | Review item | Audit finding (read in the code) | What changed | Where |
|---|---|---|---|---|
| 1 | R8: the server's clock must decide | `GET /exams/{id}` carries no server verdict on time; the runner judges by the browser's clock alone. `save_answer` refuses after the deadline **plus 30 s** (`ANSWER_GRACE_SECONDS`) with a plain 400 whose only signal is its message (`InvalidExamStateException`), the same status as "question not in this session". | **Server authoritative:** `ExamDetailResponse` gains `time_up` and `seconds_remaining` from one helper, `session_clock`, which also feeds Home's resumable mock and the unfinished read. Domain Home still calls a paper timed out by **either** clock; revalidation lets the server's `time_up` win. **Runner, with the marker only:** the guard applies on load when the server has called time even if the browser shows time left, and **after a refused save**: the runner re-reads the paper and, if the server says `time_up`, asks instead of finishing (a re-read saying time is left keeps today's handling; a failed re-read finishes nothing). Unmarked paths, Home's Continue included, unchanged. Tests: server expiry with the browser's time left (runner unit and a browser test), click-time revalidation by the server's flag, the refused-save path (time up, time left, read failed), and unmarked paths unchanged. | §6, §7.2, §7.3, Tasks 3b, 8, 8b, 9, §13 R8, R10, R12 |
| 2 | D21: does `/exam/:id` need a preparation? | There is no `needsPreparation` symbol; Phase 2's classification is `need` in `services/routeContext.ts`. `/exam/:sessionId` is **`global`** (transfer none), so `PrepGate` with a Domain header and no `prep` shows the page; `Which preparation?` appears only for `preparation` and `unowned`. `/exam-review/:sessionId` is `owned`, and `RecordOwnerCheck` shows a review with no owner under `This <mock\|practice> review belongs to no preparation.`. `saveExamAnswer` and `finishExam` carry no scope. `PrepBar plain` names nothing in a Domain with no preparation open. Only the header picker and the focus-area list call `selectContext`. | **No exception is needed; no route changes.** New tests pin it: the route need of `/exam/:id` (`global`) and `/exam-review/:id` (`owned`); `PrepGate` showing the paper in a Domain with none open; the focus bar naming no one; the runner answering and finishing with no preparation; and the browser test now asserts no gate, no prompt, a successful save, the no-owner review, `subject_id` still NULL, and the header (`prepbench.selectedContext`) unchanged throughout. | §3.1, Tasks 8b, 9, §13 D21, R11 |
| 3 | Local kept answers | Today `handleTimeUp` sends the current pick and every kept answer before `finishExam`. | Confirming `Submit saved answers` calls a new `submitSavedAnswers()`: `finishExam` only, then the kept answers are cleared. No kept answer, and no pick the server refused, is ever sent once the guard applies. Test: two kept answers plus a refused pick, then confirm: `finishExam` once, no `saveExamAnswer` call after the click, storage emptied. `Not now` keeps them on the device. | §7.3, Task 8b |

Kept from revision 4: D18, D20-D22 (refined as above), base SHA `96a340c`, the task order and dependencies (Task 8b now
also consumes Task 3b's new detail fields, which already precede it), the three checkpoints and the final gate.

## Change log: revision 3 → revision 4

| # | Review item | Audit finding (read in the code) | What changed | Where |
|---|---|---|---|---|
| 1 | D20: `time_up` goes stale, and opening must never submit without the learner's say | The runner decides "time is up" on the **browser's clock**, by `remainingSeconds(start_time, time_allowed_seconds)` (`services/examClock.ts`), in three places: `ExamTimer`'s interval, the "server is back" subscriber, and a refused save. Each calls `handleTimeUp`, which sends what was kept and calls `finishExam` with no question asked. `GET /exams/{id}` already returns `status`, `start_time`, `time_allowed_seconds` and `answered_questions`. | **Live expiry:** the read adds `time_allowed_seconds`, and Domain Home treats a session as timed out when the server said so **or** the same `remainingSeconds` (given a `now`) reaches 0. One timer, armed for the earliest deadline, rebuilds the model at that moment, and focus or visibility returning re-checks. **Revalidation:** following a timed session's action first reads `GET /exams/{id}`; a paper that has run out stays on Domain Home and turns into the timed-out item (announced), and one already submitted elsewhere is said so and removed. **Runner guard:** every timed-session link from Domain Home carries `?timeUp=ask`. With it, a paper **already** out of time when the runner loads mounts no timer, sends nothing and asks first: the saved-answer count and, for a mock, the readiness line stay on screen; `Submit saved answers` runs today's time-up path, `Not now` returns to Domain Home and changes nothing. Without the marker (Home's own Continue, any other link) the runner behaves exactly as today. Tests for expiry while Domain Home is open and between the click and the runner's load, in unit and browser tests. | §3.1, §6, §7.1, §7.2, new §7.3, Tasks 3b, 4, 5, 8, new 8b, 9, §13 R6, R8, D20, D22 |
| 2 | R7: ambiguous ownership | New preparations can't share a certification string (`SubjectService` refuses a second claimant with a 409), but the column is not unique, so **older data can hold duplicates**. The codebase already treats such strings as unattributable: the question backfill in `core/database.py` and `QuestionRepository.resolve_subject_id` attribute only a string claimed by exactly one preparation. A certification-only `POST /exams` stores `subject_id` NULL; a session started with no certification is stored as `"General"`. | The read no longer uses `session_belongs_to` as is. **A real `subject_id` decides alone:** that session is listed for its owner only, never for another preparation sharing the string. **A NULL `subject_id`** is attributed by its certification string only when exactly one preparation (archived ones included) claims that string and the string is not `"General"`. Otherwise it is **uncertain**: listed for every claimant, with `ownership: "uncertain"` and `possible_subject_ids`. Domain Home shows it once, as `Ownership unclear`, naming every possible preparation, never as a step's action and never under the first member in order. Opening it is explicit: a dialog says PrepBench can't tell whose it is, and that it opens as no one's and nothing about its owner changes; confirming opens the runner with no `prep`. Assigning an owner is not offered in Phase 3 (D21). Backend, model, page and browser tests for a real `subject_id`, a NULL one, duplicate strings and `"General"`. `session_belongs_to`, and so readiness, the review queue and Home, are unchanged (R7). | §3.1, §6, §7.1, §7.2, Tasks 3b, 5, 8, 9, §13 R7, R9, D18, D21 |

Kept from revision 3: D18's endpoint (fields added), base SHA `96a340c`, scope (the runner guard is the one addition
outside Domain Home's own files, and only for links carrying the marker), task order with Task 8b slotted between 8 and 9
(it needs nothing from 8, and 9 needs both), the three checkpoints and the final gate.

## Change log: revision 2 → revision 3

| # | Review item | Audit finding (read in the code) | What changed | Where |
|---|---|---|---|---|
| 1 | Can a skill own unfinished sessions? | **Yes.** `QuestionCreate.subject_id` accepts any preparation, and `QuestionRepository.create` has no kind check. `ExamEngine.create_exam` refuses only a **mock** without an exam profile, so a skill holding questions can start a drill. `session_belongs_to` for a skill is `subject_id` alone. | `getUnfinishedSessions` runs for **every active preparation**, skills included. A skill's unfinished sessions go to Pick up here, since a skill's step never offers a session. New backend and model tests. | §3.1, §4, §6, §7.1, Tasks 3b, 5, 7, §13 R5 |
| 2 | Change order visibility | None | Shown when at least one active preparation exists **and** the Domain has at least two members in total, archived included. Hidden when every member is archived. Test: one active and one archived member, both moved and both sent. | §7.2, Task 8, §13 D3 |
| 3 | What a `resumable === false` session offers | `resumable` is only the 3-day window. It says nothing about whether a session can still be answered. An **untimed** session can be answered at any age (`save_answer` has no age limit). A **timed** session whose clock has run out cannot: `save_answer` refuses after the deadline, and **opening it in the runner submits it within about a second** (`ExamTimer` fires `onTimeUp` at 0, then `handleTimeUp` calls `finishExam`). A submitted mock then counts as a mock in readiness. | The read adds `time_up` (with `seconds_remaining`), computed by the server's wall clock as `get_resumable` already does. **Continue** only when `time_up` is false, at any age. A timed-out session never shows Continue; it reads "Time ran out: opening it submits the N answers saved in time", with the action **Submit saved answers** (D20). Ladder rule 3 uses the same split: "Finish your mock" or "Submit your timed-out mock". Tests on both. | §6, §7.1, Tasks 3b, 5, 8, §13 R6/D20 |
| 4 | Performance test could wait on nothing | None | The test first asserts the five named section regions exist (Your path, Pick up here, Study, Proven, Recent), then waits for each to report `aria-busy="false"`. Every region renders from the first paint. The fixture fills every section, so none is omitted. 2000 ms ceiling kept. | §4, §7.2, Tasks 8, 9 |
| + | Found in the audit | `session_belongs_to` falls back to an exact **certification-string** match. One session can then belong to two preparations that share a string (and sessions started with no certification are stored as `"General"`). Two members could both list one session. | The read returns each session's `subject_id`. The model lists a session once, under the member whose id equals it, else the first member in order. Test. **Replaced in revision 4** (no session is given to a member by order). | §6, §7.1, Task 5, §13 R7 |

Kept from revision 2: D18's endpoint (fields added), base SHA `96a340c`, task order, the three checkpoints and the
final gate.

## Change log: revision 1 → revision 2

| # | Review item | What changed | Where |
|---|---|---|---|
| 1 | R4: older unfinished mocks could be dropped | Audit: `/home`'s `resumable` is bounded to 3 days **and** returns only the newest session per preparation, so a mock and a drill both in progress would also lose one. New narrow read `GET /subjects/{id}/sessions/unfinished`: every unfinished learner session the preparation owns, no time bound, each flagged `resumable` by the server's own 3-day rule. Ladder rule 3 uses only the newest resumable mock (unchanged from Home). Every other unfinished session, older mocks included, goes to Pick up here, also when the certification has a current pass. **This is a new backend read: D18 asks for your approval.** | §3.1, §4, §6, §7.1, Task 3b, Task 5, §13 R4/D18 |
| 2 | Study drifted to "each member's own pin" | Restored to the spec: the Domain's pins, then each **skill's** own pins. The header's guide count and the gap rules read the same set. (Confirmed: a certification can't hold its own pin, since attaching one is a 400, so nothing else is lost.) | §7.1, Task 6, §13 D8/D15, §14 |
| 3 | Archived members undefined | Defined (D3): only active preparations count in the header, Your path, its empty-state checklist, Study, roadmap counts, Pick up here, Proven and Recent. Archived ones stay in Change order and in the server's required set. A Domain whose members are all archived shows the set-up checklist plus a line naming them. New tests. | §7.1, §7.2, Tasks 5, 6, 8, §13 D3 |
| 4 | The performance budget could exceed 2 s | 2 s is the hard ceiling on the measured settle time. The regression budget is `min(2 × slower run, 2000 ms)`. "Settled" is defined as every section region reporting `aria-busy="false"`. | Task 9, §11, §13 D11 |
| 5 | Lab ownership had no browser test | Two browser tests: a preparation's lab started from Domain Home records under that preparation, and the Domain's own lab records under the Domain. Both read the owner back through the API. | Task 9, §14 |
| 6 | Moves between Domains | Confirmed fact: `set_track_domain` already does leave and join in one commit. The plan requires the position change in that same transaction, with a rollback test. | §5.1, Task 3, §13 D19 |
| 7 | Sitting date maximum | The dialog's date field has `max` = the learner's local today, and Save refuses a later date. The API keeps the tomorrow-UTC tolerance. Boundary tests on both sides. | §6, §7.2, Task 8, §13 D16 |
| 8 | Domain settings focus | A unit test and a browser test check that following the link scrolls to and focuses the right Domain's panel. | Tasks 8, 9 |
| 9 | D10 Proven | Kept: one combined top-five list, ranked strongest then newest, each item labelled with its owner, plus "All evidence" links scoped per owner. The spec asks for "the top five from the Domain and its preparations", which fits one list. | §13 D10 |

Unchanged: scope, base SHA, task dependencies (plus Task 3b before Checkpoint 1), the three review checkpoints and the
final gate.

**Goal:** A Domain Home that answers "where am I, what do I do next, what is unfinished, what have I proven", plus two
pieces of new storage: the learner's order of preparations in a Domain, and an append-only record of real exam sittings.

**Architecture:**
- **Backend:** adds one column (`subjects.learning_domain_position`), filled once by a data step, and one table
  (`exam_sittings`), guarded by keys and triggers. It adds two routes for sittings, one for order, and one narrow read
  listing a preparation's unfinished sessions (D18).
- **Frontend:** Domain Home is rebuilt from existing reads, composed in the browser. A pure model function decides
  every step, action and list; a loader hook fetches; presentation components draw.
- **Unchanged:** ownership, readiness, evidence levels and grading.

**Tech stack:** FastAPI, SQLAlchemy 2.0, SQLite (triggers, composite foreign keys), Pydantic 2. React 19, MUI v9,
react-router 7, Vitest 4, Playwright 1.63.

**Spec:** `docs/superpowers/specs/2026-12-11-domain-navigation-and-home-design.md`: §5.8 (Domain Home and storage),
§5.10 (the Sittings, Order and Domain Home acceptance), §6 and §7 (decisions). The learner's Phase 3 brief of 2026-12-17
is binding where it adds to the spec.

## Global constraints

- "Header = working context. URL = current page and active preparation. Preparation = owner of learning records." One
  resolver; no parallel context mechanism; never switch the learner silently.
- `?prep` behaviour and standalone addresses are unchanged. Grading, readiness, evidence levels, capabilities and
  `roadmapNext` are unchanged.
- No combined completion percentage, readiness score or mock score across preparations (decision 12).
- Domain Home composes existing reads, plus the one narrow per-preparation read D18 asks approval for. It is not a
  Domain read model: it lists one preparation's rows, as `/subjects/{id}/mocks` does. A Domain-level backend read model
  is a separate decision for the learner (§13 D11).
- Sittings are append-only, enforced in the database. They never feed readiness or evidence.
- CLAUDE.md:
  - hard rule 1: never touch the learner's database, recordings or secrets;
  - rule 2: never fabricate a figure; a failed read says so;
  - rule 10: regenerate OpenAPI and the types;
  - rule 15: CLAUDE.md is updated in this same branch;
  - the design-system rules: primitives, `pb.*` tokens, `pxToRem`, no hex colours, 390px and dark mode.
- No weaker tests: no raised timeouts, no skips, no loosened assertions. A test changes only where wording or
  structure changed, and keeps its claim.
- Never modify `feat/domain-nav-phase1` or `feat/domain-nav-phase2`. No push, PR or release. Docs under
  `docs/superpowers/` stay uncommitted. *(2026-12-19: the learner authorized committing this plan, the spec and the
  report with the I1/I2 fix commit.)*

## Review focus

Inputs and conditions the spec implies but the tasks below would not otherwise exercise. Each has its test in the
owning task.

1. **A member archived while in a Domain.** It contributes nothing to Domain Home (D3) but stays in Change order (shown
   when at least one member is active and there are two or more in total) and in
   `PUT .../order`'s required set. *Tests: Task 5 `an archived member has no step`; Task 6
   `an archived member counts nowhere` and `a Domain whose members are all archived shows the set-up checklist and names them`;
   Task 8 `Change order lists an archived member, labelled`.*
2. **Today's date at a time-zone boundary.** A pass valid until today counts all of the learner's local day. *Test:
   Task 4 `a pass valid until today still counts…`, with `today` passed in and never read from the clock inside the
   rule.*
3. **A member deleted or moved out while Domain Home is open.** A read that 404s marks that member's part failed and
   never shows another preparation's data; the next provider refresh drops the step. *Test: Task 7
   `a member that disappears mid-load marks its part failed`.*
4. **Many unfinished items.** A preparation with several in-progress topics on several roadmaps: every one is listed
   once, newest first. *Test: Task 5's invariant test, built with three in-progress topics on two roadmaps for one
   member.*
5. **A retired roadmap or topic.** Retired topics never become an action or a Pick up item. `getRoadmap` already
   applies `withRetiredApart`, and the model must not read around it. *Test: Task 5
   `a retired in-progress topic is neither an action nor under Pick up here`.*

---

## 1. Executive summary

Phase 3 replaces today's Domain Home with the §5.8 page. Today's page has the sections Its roadmaps, Its guides, Its
practice and Each as itself. The new page has:
- a header;
- Your path, one step per preparation with exactly one next action;
- Pick up here;
- Study;
- Proven;
- Recent, collapsed;
- set-up checklists for thin Domains.

It also adds two pieces of storage the page needs:
- **Order:** `subjects.learning_domain_position`, backfilled under the marker `domains_order_v1` and set with
  `PUT /learning-domains/{id}/order`.
- **Sittings:** the `exam_sittings` table, append-only, read with `GET /subjects/{id}/sittings` and written with
  `POST /subjects/{id}/sittings`.

Plus one read Pick up here needs, so that no unfinished session is dropped: `GET /subjects/{id}/sessions/unfinished`
(D18, for approval). And one guard in the exam runner, only for links from Domain Home: a paper the server (or the
browser) finds out of time, on load or when a save is refused, is not submitted until the learner confirms, and then
only with the answers the server holds (D20, D22).

**How the work is split:**
- 12 tasks (1, 2, 3, 3b, 4-8, 8b, 9, 10) on `feat/domain-nav-phase3`, cut from `96a340c` in its own worktree with its own `npm ci`.
- Two review checkpoints mid-way and a full-branch review at the end.
- The usual gate: one final commit, with every check run on that same unchanged commit.

**Three findings change the plan beyond the brief. All need your approval (§13):**
- **Unfinished sessions:** no existing read lists every unfinished session of a preparation. `/home`'s `resumable`
  gives at most one, started in the last 3 days. Without a new read, Pick up here would drop older mocks, and a drill
  when a mock is also in progress (R4, D18).
- **Reset:** the whole-app reset would fail as soon as `exam_sittings` exists. It deletes child tables first, and the
  sittings' delete guard refuses that delete. The reset must leave that table to the cascade, as the spec says.
- **Recovery instructions:** the documented recovery restores the *oldest* `pre-domains-*.db`. After this release
  adds a data step, an install that already went through Domains would get a new `pre-domains-order-v1-*.db` backup.
  Following the instructions as written would restore the December backup and lose every change since. The wiki and
  release note must say which backup to restore.

## 2. Scope and exclusions

**In scope** (the learner's brief, §3 A-C):
- **A. Domain Home:**
  - the header;
  - Your path, with the skill and certification ladders and You are here;
  - Pick up here;
  - Study;
  - Proven;
  - Recent;
  - the thin-Domain checklists;
  - Change order;
  - recording and correcting a sitting on a certification's step.
- **B. Order:** the column, the ALTER, the `domains_order_v1` data step with its backup, the join, leave and move rules,
  `PUT .../order`, members listed in order everywhere the Domain's `tracks` are read, and the reader fallback.
- **C. Sittings:** the table, the 10 database rules, the service and API, the delete preview, the reset, and the ORM
  rules.
- **The unfinished-sessions read** Pick up here needs (D18, only if approved).
- **The runner's time-up guard** for papers opened from Domain Home (`?timeUp=ask`, D22). The runner is otherwise
  unchanged, and so is every other way into it.
- The docs this changes:
  - CLAUDE.md, the Domains section;
  - `docs/wiki/Domains.md`, including the recovery wording in §13 R2;
  - `docs/releases/domains.md`, the recovery step;
  - OpenAPI and the generated types (rule 10).

**Out of scope:**
- **Phase 4:** the four real Domains on a file copy, extending `scripts/upgrade_check.py`, checking existing records'
  ownership, Domain deletion and preparation moves on real data, and upgrade rehearsal. Phase 3's tests use synthetic
  data only.
- A backend read model for Domain Home. Only proposed if the measurement in Task 9 exceeds its budget, and then as a
  separate decision.
- **Sittings outside a Domain:** recording a sitting from a standalone certification's Home (§13 D4).
- **Deferred findings:** the loading layout shift (a separate usability issue) and the 13 deferred Phase 2 minors.
  Exception: Minor 9's whole-file exemption of `DomainHome.tsx` disappears, because the rewrite has to pass the link
  check.
- Visual restyling beyond the design system; no new route; no change to `?prep` or to standalone addresses.

## 3. Audit of the existing implementation (read at `96a340c`)

### 3.1 Confirmed facts (read in the code)

| Area | What exists | File |
|---|---|---|
| Phase 2 | All 12 commits present; the tree is clean apart from untracked `docs/superpowers/`. Spot checks found: `QuestionHit.subject_id`; `PrepBar plain`; `domainsRead`; `RecordOwnerCheck inline`; the `owned` route need. | `git log 7c0813a..HEAD` |
| Data steps | `DOMAINS_DATA_STEPS = (pins, m3, plans)`. Each runs in `BEGIN IMMEDIATE`, verifies before commit and writes its marker to `schema_migrations`. `pending_data_steps()` returns [] for a fresh file. `backup_before_data_steps()` names the backup `pre-<first pending step>-<time>.db`. `prepare_database()` order: backup, then `create_all`, then `apply_lightweight_migrations()`. Every step is wrapped by `_log_migration_failure`. | `core/database.py:1265-1800` |
| Triggers | String-returning helpers with `IF NOT EXISTS`. They are attached to `create_all` via `attach_statements` (fresh installs) and re-run in migrations (existing installs). `PRAGMA foreign_keys=ON` is set on every engine. | `core/context_triggers.py`, `core/database.py:18` |
| Reset | `delete_all_rows()` empties every table in `reversed(sorted_tables)`, children first. It keeps only `KEPT_ON_RESET = {"schema_migrations"}`. **A child table with a "refuse delete while parent exists" trigger makes this fail.** | `repositories/settings_repository.py` |
| Preparation delete | Explicit cascade in one transaction, then `self.db.delete(subject)`. `SubjectDeleteCounts` is hashed into `preview_token`, and a changed count gives a 409. | `services/subject_service.py:267-420`, `schemas/subject.py:115-171` |
| ORM | `Subject` declares **no** relationships. Only `Role.subject` points at it (many-to-one). | `models/subject.py`, `models/role.py:74` |
| Kind | `SubjectUpdate` does not offer `kind`: a certification never becomes a skill. `kind` is `Enum(SubjectKind)`, so SQLAlchemy stores the member **name** by default (`CERTIFICATION`). A trigger must test what is really stored (Task 1 pins this with a test). | `schemas/subject.py:98`, `models/subject.py:37` |
| Membership | Only two writers: `LearningDomainService.set_track_domain` (join, move = leave then join, or standalone) and `_leave`. A move is `_leave` and the new `learning_domain_id` in one session, then one `commit()`: a single transaction today. Domain delete calls `_leave` for every member before a hard delete or a tombstone. Creating a preparation never takes a Domain. | `services/learning_domain_service.py:178-218,270` |
| Member order today | `_to_response` and `_plan` order members by `display_order, name`. `domain.tracks` feeds the switcher (`PrepBar`), the sidebar, `PrepStateNotice` and the Domain Say-it page. Domain Home instead filters `subjects` (`HomePage.tsx:790`). | as listed |
| Exceptions | `ConflictException` → 409, `InvalidExamStateException` → 400, `ImportValidationException` → 422 (import-specific). There is no general 422 class. | `core/exceptions.py` |
| Review counts | `GET /review/counts?subject_id` → `{unreviewed, spaced_due}`. | `api/v1/review.py:298` |
| Mock in progress | Only `GET /home` exposes it: `per_subject[].resumable` (`session_kind`, `session_id`, `started_at`). It is bounded by `RESUMABLE_WITHIN_DAYS = 3`, includes drills, and returns **only the newest** unfinished session per preparation. **No read lists every unfinished session.** Neither `/exams` nor `/workspace` does (Workspace has no exam-session kind). Ownership is `session_belongs_to(subject)`: `subject_id`, or an exact certification-string match for a preparation that has one, so a session can match two preparations sharing a string. **Skills can own sessions:** a question may name any preparation (`QuestionCreate.subject_id`, no kind check), and `create_exam` refuses only a mock without an exam profile, not a drill. **Timed papers:** the clock is wall-clock from `start_time`. `save_answer` refuses after the deadline, and the runner submits a paper whose time is up within a second of opening it (`ExamTimer` `onTimeUp` → `handleTimeUp` → `finishExam`). Untimed papers can be answered at any age. **The runner's clock is the browser's** (`remainingSeconds` in `services/examClock.ts`), checked in three places that each submit with no question asked: `ExamTimer`'s interval, the "server is back" subscriber, and a refused save. `GET /exams/{id}` returns `status`, `start_time`, `time_allowed_seconds` and `answered_questions` (answers graded so far, the same count `/home` reports as `answered`). **Shared certification strings:** `SubjectService` refuses a second preparation claiming a string (409), but `subjects.certification` is not unique, so older data can hold duplicates; the question backfill (`core/database.py`) and `QuestionRepository.resolve_subject_id` attribute only a string with exactly one claimant. A certification-only `POST /exams` stores `subject_id` NULL. The browser tests' `e2e/db.ts` opens the database read-only. **Server time:** `GET /exams/{id}` carries no server verdict on time, and `save_answer` refuses only after the deadline plus `ANSWER_GRACE_SECONDS = 30`, with a 400 identified only by its message. **The runner's route:** `/exam/:sessionId` is `global` and `/exam-review/:sessionId` `owned` (`routeContext.ts`); `PrepGate` asks "Which preparation?" only for `preparation` and `unowned`; `RecordOwnerCheck` shows a review with no owner under a note; `PrepBar plain` names nothing in a Domain with none open; saves and finishing carry no scope. | `api/v1/home.py`, `services/home_service.py:117-160`, `repositories/subject_repository.py:24`, `repositories/question_repository.py:139`, `services/exam_engine.py:71,480,518`, `components/exam/ExamTimer.tsx`, `pages/ExamRunnerPage.tsx:181,322-335,524,555-560`, `services/examClock.ts`, `services/subject_service.py:155`, `core/database.py:550`, `services/exam_engine.py:30,529-538`, `services/routeContext.ts:68-75`, `components/common/PrepGate.tsx:58-79`, `components/common/RecordOwnerCheck.tsx:44`, `components/common/PrepBar.tsx:43-46`, `schemas/exam.py:144-179`, `schemas/workspace.py`, `e2e/db.ts` |
| Full mocks sat | `subject.readiness.mock_count` counts completed full mocks only. `GET /subjects/{id}/mocks` lists them with `taken_at` and score. | `services/readiness.py:332`, `schemas/exam.py:127` |
| Exam profile | `subject.has_exam_profile` (pass mark, question count and minutes all set). `question_count` is on the record. | `api/v1/subjects.py:105,127` |
| Evidence | `GET /evidence` (`subject_id` or `learning_domain_id`) → items with `level` (activity < completed < demonstrated < evidenced), `assessed_by`, `title`, `basis`, `href`, `at`, `kind`. The service sorts by recency only, not strength. | `schemas/evidence.py`, `services/evidence_service.py:96` |
| Learning attempts | `GET /learning/attempts` with `subject_id` or `learning_domain_id`. Each row has `started_at` and `completed_at`. | `services/api.ts:685` |
| Attempt id formats | Lab runs: `ab:` / `kb:` / `dbl:` `<ctx>:<track>:r<n>:<stage>`, parsed by `parseStageUid`, stages predict, reason, apply and retrieve. A new run starts only as run n+1. Scenarios: `s<id>:` / `d<id>:` `<pack>@<v>:<scenario>:c<i>` or `:lens:<role>`; answering a check opens and completes it in one go. Lakehouse: `lk:<id>:<pack>@<v>:<slug>`. | `adfLab/attempts.ts`, `scenarios/scenarioAttempts.ts`, `lakehouse/attempts.ts` |
| Topics | `RoadmapTopic` has `status`, `started_at` and `completed_at`. `nextRoadmapTopic(phases)` picks the topic in progress first, otherwise the next after the latest completion. `chooseRoadmap(list, scope)` picks a context's roadmap. | `services/roadmapNext.ts`, `services/roadmapChoice.ts` |
| Pins and versions | `subject.content_packs[]` and `domain.content_packs[]` carry `pack_version`, `latest_version`, `chapter_count`, `written_scenario_count`, `source` (own or domain) and `domain_version`. A certification never has an own pin (attaching a pack to one is a 400); it reads only its Domain's pins (`effective_pins`). `GET /chapter-reads?scope&pack_id&pack_version` lists reads. A scenario's checks live in the pack detail's opaque `content` (`GET /content-packs/{id}?version=`). | `schemas/content_pack.py`, `api/v1/content_packs.py:104` |
| Links | `usePrepLink()(to, prepId)`: `null` gives a plain link; a number gives `hrefForPreparation`. `prepDestinations.test.ts` exempts `DomainHome.tsx` as a whole file today. | `services/prepLinks.ts`, `prepDestinations.test.ts:31` |
| Domain settings | There is no per-Domain settings page. `/domains` (global) renames, describes, pins and moves members; its panels have no ids. | `pages/DomainsPage.tsx` |
| Tests that pin today's Domain Home | Unit: `DomainHome.test.tsx` (8 tests), and `HomePage.phase3.test.tsx` "gives a chosen Domain its own Home…" and "opens a Domain certification's mock exam…". Browser: these click the **buttons** `Open <name>` and `Mock exam, opens <name>`, and read the region `Each as itself`: `domain-nav-spike.spec.ts` tests 1 and 13; `domain-prep-links.spec.ts` `openA`; `domain-context.spec.ts`. | as listed |

### 3.2 Assumptions (to confirm in the named task)

- SQLite fires the `BEFORE DELETE` guard during the `subjects` cascade with the parent row already gone, as the spec
  recorded on 2026-12-11 in memory. *Confirmed or refuted by Task 1's file-database test.*
- A `RAISE(ABORT, …)` in a trigger reaches SQLAlchemy as `IntegrityError`. *Task 2's service maps both it and the
  unique key to 409 only after re-reading the row.*
- Three preparations' reads, about 30 requests, load Domain Home within budget on this machine. *Measured in Task 9;
  §11.*
- Playwright's `page.clock`, installed before the page loads, moves the page's `Date` and timers while the server's
  clock stays real, so a paper can run out in the browser alone. *Task 9's time tests; if it does not, those two tests
  move to the server-side clock by starting the mock earlier through a test-only path, which needs your approval first.*
- The exam-format API accepts a 1-minute time limit. *Task 9; otherwise the shortest it accepts, ledgered.*
- The Databricks backfill order (Data Platform, Associate, Professional) holds on the learner's data. *Measured on a
  file copy on 2026-12-11; re-checked in Phase 4, not here.*

### 3.3 Prototype behaviour that must not be copied

| Prototype | Why not | Phase 3 instead |
|---|---|---|
| Remove a sitting | Breaks append-only (spec call 7) | Correct this entry, creating a superseding row |
| Its own evidence rule (`right > 0` gives demonstrated; Say-it gives evidenced) and a "not proven" count | §5.8: levels come from `/evidence`, never re-derived | Filter and rank by the service's `level` |
| `localStorage` order and sittings | Not stored | The new storage |
| "Every certification here has a recorded pass" banner, and a "No active roadmap" panel | Not in §5.8; the brainstorm cuts empty panels | No banner; empty sections are omitted |
| Latest mock score on the step | Allowed (it is the preparation's own, never combined) but not required | Mocks sat and verdict only (§13 D13) |
| Gap text from a Domain-name ↔ pack-id guess | A guess | §13 D8 |

## 4. Architecture and data flow

```
Header picker (working context)  →  Domain chosen; HomePage renders <DomainHome domain tracks>
URL (page, ?prep)                →  every action link is prepLink(to, ownerId); a Domain item is prepLink(to, null)
Preparation (owner)              →  unchanged: a link only opens the Activity; the Activity records under its owner

useDomainHomeData(domain, members)        // the loader (Task 7): parallel reads, latest answer only, per-section status
   │   members = active preparations only (D3); archived ones are never read
   ├─ per member:  getScopedRoadmaps(id) → getRoadmap(rid, id) for each active one
   │               getEvidence(id), getLearningAttempts({subject_id})
   │               getUnfinishedSessions(id)          // D18, every active preparation (skills can own drills)
   │               certification only: getReviewCounts(id), getMockHistory(id), getSittings(id)
   ├─ the Domain:  getScopedRoadmaps(ref) → getRoadmap(rid, ref); getEvidence(ref); getLearningAttempts({learning_domain_id})
   ├─ per guide in effect: getChapterReads(owner, pack, version)
   └─ lazily, per (pack, version) with scenario work: getContentPack(pack, version)   // check counts
        ↓ DomainHomeInput (plain data)
buildDomainHome(input, today, now): DomainHomeModel   // pure (Tasks 5-6): steps, actions, pickUp, study, gaps, proven, recent, checklists
        ↓
components/home/domain/*  (Task 8): DomainHeader, PathSection, StepCard, SittingHistory, SittingDialog,
                                    ChangeOrderDialog, PickUpSection, StudySection, ProvenSection, RecentSection, SetupChecklist
```

The rules:
- **One model.** Every rule (ladder, You are here, no duplicates, never dropped) lives in `buildDomainHome`, which never
  fetches. Components render the model and decide nothing.
- **Fixed member order.** Members come in `domain.tracks` order, which the backend sorts by position (Task 3). Domain
  Home and the switcher show the same order.
- **Records stay with their owner.** Domain Home writes only order (`PUT .../order`) and sittings (`POST .../sittings`).
- **The clock is live (D20).** `now` comes from `useExpiryTick(sessions)` (Task 8), never from `Date.now()` inside the
  model. The hook holds one timer, armed for the earliest future deadline among the timed sessions not yet out of
  time, and moves `now` forward when it fires and whenever the window regains focus or the page becomes visible (a
  sleeping laptop delays timers). Each move rebuilds the model, so a session runs out on screen at its deadline
  without a reload.
- **Settled.** The five section regions (Your path, Pick up here, Study, Proven, Recent) are rendered from the first
  paint, each a `<section aria-labelledby=…>` whose heading names it. A section with nothing to show is removed only
  after it has settled. Each region carries `aria-busy="true"` while any read it
  depends on is loading, and `"false"` once every such read has answered or failed. Domain Home has settled when every
  section region reports `aria-busy="false"`. The performance test (Task 9) measures to that moment, and screen readers
  hear the same signal.

## 5. Database schema and migration design

### 5.1 `subjects.learning_domain_position`

- **Model:** `learning_domain_position = Column(Integer, nullable=True)`. Null exactly when `learning_domain_id` is null.
  There is no unique index (§13 D5): a reorder rewrites every position in one transaction, and readers break ties
  deterministically.
- **Existing installs:** a guarded step runs `ALTER TABLE subjects ADD COLUMN learning_domain_position INTEGER` when
  the column is absent. It sits in `apply_lightweight_migrations()` right after the `domains_plans_v1` block and before
  the order data step.
- **Data step `_domains_order_v1`:** marker `DOMAINS_ORDER_STEP = "domains_order_v1"`, appended to
  `DOMAINS_DATA_STEPS`, so `backup_before_data_steps` names the backup `pre-domains-order-v1-<time>.db` on an install
  that has run the earlier steps. Same shape as `_domains_plans_v1`:
  - one `BEGIN IMMEDIATE`;
  - within each `learning_domain_id`, set positions 1..n ordered by `created_at` (NULLs first, SQLite's own ascending
    order), then `id`;
  - set position NULL for every row with no Domain;
  - verify that every member has a position and that each Domain's positions are exactly 1..n, else
    `_StepPreconditionFailed` and a rollback;
  - write the marker with detail `{"domains": d, "positioned": n}`;
  - a fresh install writes the marker with zeros.
- **Writers** (`LearningDomainService`):
  - **Join** (`set_track_domain` with a Domain): one statement,
    `UPDATE subjects SET learning_domain_id = :d, learning_domain_position = (SELECT COALESCE(MAX(learning_domain_position), 0) + 1 FROM subjects WHERE learning_domain_id = :d) WHERE id = :id`.
    SQLite runs it under its single writer lock, so two joins never take the same number.
  - **Leave** (`_leave`) sets both columns NULL.
  - **Move:** leave, then join, **in one transaction** (D19): `_leave`'s changes are flushed, the join statement runs,
    and `set_track_domain` commits once, as it does today. If anything fails before the commit, everything rolls back:
    the preparation keeps its old Domain and position, and no enrolment is archived. The old Domain keeps a gap, which
    readers tolerate.
  - **Order** (`set_order`) rewrites 1..n.
- **Readers:** `_to_response` and `_plan` order members by `(learning_domain_position IS NULL, learning_domain_position,
  created_at, id)`. A stray NULL sorts after positioned rows by the backfill rule (spec §5.8).

### 5.2 `exam_sittings`

| Column | Type | Rule |
|---|---|---|
| `id` | INTEGER PK | |
| `subject_id` | INTEGER NOT NULL, FK `subjects.id` **ON DELETE CASCADE**, indexed | The one deliberate exception to "a preparation's rows are deleted explicitly" (spec §5.8) |
| `sat_on` | DATE NOT NULL | |
| `result` | VARCHAR(10) NOT NULL, `CHECK (result IN ('passed','failed'))` | |
| `valid_until` | DATE NULL | `CHECK (valid_until IS NULL OR (result = 'passed' AND valid_until > sat_on))` (§13 D16) |
| `supersedes_id` | INTEGER NULL | |
| `note` | VARCHAR(300) NULL | |
| `created_at` | DATETIME NOT NULL, default `utc_now_naive()` | |

Table arguments:
- `UniqueConstraint("id", "subject_id", name="uq_exam_sittings_id_subject")`, the parent key for the composite foreign
  key;
- `UniqueConstraint("supersedes_id", name="uq_exam_sittings_supersedes")`, so an entry is corrected at most once;
- `ForeignKeyConstraint(["supersedes_id", "subject_id"], ["exam_sittings.id", "exam_sittings.subject_id"],
  name="fk_exam_sittings_supersedes")`.

Triggers, in `core/context_triggers.py` as `exam_sitting_triggers() -> List[str]`, attached for `create_all` and re-run
by a migration step:

| Trigger | When | Refuses with |
|---|---|---|
| `trg_exam_sittings_no_update` | `BEFORE UPDATE ON exam_sittings` (every update) | `exam_sittings: a sitting is never changed; record a correction` |
| `trg_exam_sittings_no_delete` | `BEFORE DELETE ON exam_sittings WHEN EXISTS (SELECT 1 FROM subjects WHERE id = OLD.subject_id)` | `exam_sittings: a sitting is deleted only with its preparation` |
| `trg_exam_sittings_supersedes_existing` | `BEFORE INSERT … WHEN NEW.supersedes_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM exam_sittings WHERE id = NEW.supersedes_id AND subject_id = NEW.subject_id)` | `exam_sittings: a correction names an existing sitting of the same preparation` |
| `trg_exam_sittings_certification_only` | `BEFORE INSERT … WHEN NOT EXISTS (SELECT 1 FROM subjects WHERE id = NEW.subject_id AND kind = '<stored certification value>')` | `exam_sittings: only a certification has exam sittings` |

ORM rules:
- `Subject` gets **no** relationship to `ExamSitting`.
- `ExamSitting.subject = relationship("Subject")` (many-to-one, no backref) is allowed but not needed. The plan leaves
  it out.
- `SubjectService.delete` never deletes sittings itself; the database cascade does.

Reset: `SettingsRepository` gains `CASCADED_ON_RESET = frozenset({"exam_sittings"})`, skipped by `delete_all_rows()`;
the `subjects` delete empties the table by cascade.

Effective entries:
- An entry is effective when no row has `supersedes_id = its id`.
- Computed once, server-side, in `ExamSittingService.list`, and returned as `effective`, `superseded_by_id` and
  `corrected_on` (the date of the superseding row's `created_at`).
- The client decides only "current at today's date" from effective entries (§13 D17).

## 6. API contracts

| Method and path | Request | Response | Errors |
|---|---|---|---|
| `GET /subjects/{id}/sittings` | | `List[ExamSittingResponse]`, ordered `sat_on desc, id desc` | 404 unknown preparation. A skill gets `[]`. |
| `POST /subjects/{id}/sittings` | `ExamSittingCreate` (`extra="forbid"`): `sat_on: date`, `result: Literal["passed","failed"]`, `valid_until: Optional[date]`, `supersedes_id: Optional[int]`, `note: Optional[str]` (max 300) | `ExamSittingResponse`, 201 | 404 unknown preparation; 400 not a certification; 422 body rules (valid_until only with passed and after sat_on; sat_on no later than tomorrow, UTC); 404 `supersedes_id` unknown or another preparation's (the same answer as unknown, as elsewhere); 409 already corrected ("already corrected: correct the newer entry"), including the race |
| `PUT`, `PATCH` or `DELETE` on `/subjects/{id}/sittings[/{sid}]` | | **No such route.** A test asserts 405 or 404. | |
| `GET /subjects/{id}/sessions/unfinished` (D18) | | `List[UnfinishedSession]`: `session_id, subject_id (Optional[int], the row's own), ownership (Literal recorded\|certification\|uncertain), possible_subject_ids: List[int], title, session_kind, status (Literal in_progress\|paused), answered, total, started_at, time_allowed_seconds: Optional[int], resumable: bool, time_up: bool, seconds_remaining: Optional[int]`, newest first. Every `IN_PROGRESS` or `PAUSED` session with `source` LEARNER that this preparation may own, **with no time bound**, for a skill as for a certification. **Ownership (R7):** a row with `subject_id = id` is `recorded`, `possible_subject_ids = [id]`; a row whose `subject_id` is another preparation's is **never** listed here, whatever its certification string. A row with `subject_id` NULL is considered only when this preparation has a certification string equal to the row's; its claimants are every preparation, archived included, holding that string. It is `certification` (`[id]`) when that string is claimed by exactly one preparation and is not `GENERIC_CERTIFICATION` (`"General"`, the engine's default, now a named constant in `exam_engine.py`); otherwise `uncertain`, with `possible_subject_ids` = every claimant, ascending, and it is listed for each of them. `answered` is `answered_questions` and `started_at` is serialized exactly as `ExamSessionResponse.start_time`, so the browser's clock reads both alike. `resumable` is true when `start_time` is within `RESUMABLE_WITHIN_DAYS` (the constant `get_resumable` already uses, so the frontend never copies it). `seconds_remaining` is computed as `get_resumable` computes it (wall clock from `start_time`; null when untimed); `time_up` is `seconds_remaining == 0` **at the moment of the read**. The page keeps it current (§7.1). | 404 unknown preparation. A preparation with no sessions gets `[]`. Read-only; changes nothing. |
| `PUT /learning-domains/{id}/order` | `LearningDomainOrder` (`extra="forbid"`): `subject_ids: List[int]` | `LearningDomainResponse`, with `tracks` in the new order | 404 unknown Domain; 409 tombstone; **422** when the list is not exactly the Domain's members (missing, extra, duplicate, or empty for a Domain that has members). Raised by a new `UnprocessableException(HTTPException)` in `core/exceptions.py`. |
| `GET /subjects/{id}/delete-preview` and `DELETE /subjects/{id}` | unchanged | `SubjectDeleteCounts` gains `exam_sittings: int` (it changes the token) | unchanged |

Schema additions:
- `ExamSittingResponse`: `id, subject_id, sat_on, result, valid_until, supersedes_id, note, created_at, effective: bool,
  superseded_by_id: Optional[int], corrected_on: Optional[date]`.
- `ExamDetailResponse` (`GET /exams/{id}`, and `POST /exams/{id}/finish`, which returns it) gains
  `seconds_remaining: Optional[int]` and `time_up: bool`, computed when the response is built by
  `session_clock(session, now) -> (Optional[int], bool)` in `exam_engine.py`: null and false for an untimed paper,
  otherwise wall clock from `start_time` against `time_allowed_seconds`, `time_up` when it reaches 0. The same helper
  computes `get_resumable`'s and the unfinished read's values, so the server has one definition of "out of time" (R8).
  It is the deadline itself. `save_answer`'s 30-second grace is unchanged: the server accepts any otherwise-valid save
  that arrives until 30 s after the deadline (R10).
- `DomainTrack` gains `position: Optional[int]`.
- `SubjectResponse` gains `learning_domain_position: Optional[int]`, read-only.
- `subject_id` on a sitting is never read from the body (the path decides).
- Every response field with fixed values is `Literal`.

Rule 10 applies: an env-redirected `export_openapi.py`, `npm run types:api`, `test_openapi_contract.py` and
`typecheck`.

## 7. Domain Home: model and components

### 7.1 `buildDomainHome(input: DomainHomeInput, today: string /* YYYY-MM-DD, local */, now: number /* epoch ms */): DomainHomeModel`

File: `frontend/src/services/domainHome/model.ts`, pure; types in `services/domainHome/types.ts`.

`DomainHomeInput`:
- `domain`;
- `members: Subject[]`: the **active** preparations, in `domain.tracks` order;
- `archivedMembers: {id, name}[]`, used only for the all-archived line (D3);
- per member `MemberReads`: `roadmaps`, `details` by roadmap id, `reviewCounts`, `mocks`, `sittings`, `unfinished`
  (`UnfinishedSession[]`, D18), `attempts`, `evidence`, `chapterReads`;
- for the Domain `DomainReads`: `roadmaps`, `details`, `attempts`, `evidence`, `chapterReads`;
- `packDetails` by `pack@version`;
- `catalogue: ContentPackSummary[]`.

Each read is `T | 'failed' | undefined` (undefined while loading), so one failed read marks its own part unknown and
never invents a value (rule 2).

`DomainHomeModel` gives the header counts (D15), `steps: Step[]`, `pickUp: PickUpItem[]`, `study: StudyItem[]`,
`gaps: Gap[]`, `proven: ProvenItem[]` (top 5) with `allEvidence: {label, href}[]`, `recent: RecentItem[]` (newest 10),
`pathChecklist | null` and `studyChecklist | null`.

**Archived members (D3).** An archived preparation is in no part of the model: no step, header count, Study entry,
roadmap count, Pick up item, Proven item or Recent item. It appears only in Change order (§7.2) and in the server's
required set for `PUT .../order`. `pathChecklist` is set when `members` (active) is empty. If `archivedMembers` is not
empty, the checklist adds the line `<n> archived preparation(s) here: <names>. Restore one on My Preparations.`, with a
link to `/preparations`.

**Guides in effect (spec §5.8, item 4).** The Domain's own pins (`domain.content_packs`), then each **active skill's**
own pins (`content_packs` with `source === 'own'`), labelled with the skill's name. A certification contributes nothing
here: it has no own pins and reads only the Domain's. The header's guide count, Study and the gaps all read this one
set, built once by `guidesInEffect(input)` in `model.ts`.

**Header counts (D15).** Preparations: `members.length` (active). Guides: the number of distinct `pack_id`s in
`guidesInEffect`. Roadmaps: the number of distinct roadmap ids with an active enrolment in the Domain or any active
member.

**Steps:**
- The Domain's own roadmap is the first step when the Domain has one (spec §5.8): when
  `chooseRoadmap(domainRoadmaps, ref)` returns a roadmap with `linked: true` (started in the Domain, or linked to it
  and not started). A roadmap linked to no context, returned with `linked: false`, is never the Domain's own and gives
  no step. Kind `domain-roadmap`, rules as for a skill, links plain. *(Corrected 2026-12-18 after the final
  independent audit, I1: this line used to say "when `chooseRoadmap` returns one", which included roadmaps linked to
  no context and contradicted the spec.)*
- A skill's step, and the Domain's roadmap step, show their own progress when their roadmap is started there:
  "<completed> of <total> topics completed", from that roadmap's own summary (`progress.completed_count`,
  `progress.total_topics`: that context's enrolment, retired topics left out), never combined across preparations and
  never one context's figures used for another. "Completed", not "demonstrated": an import can mark a topic completed
  without a demonstration. A roadmap not started there has no progress line. A started roadmap with no topics reads
  `No topics yet` (never "0 of 0"), and only once its detail has been read. While the detail is loading or has
  failed, the step shows the summary's count only when the summary has topics, then `Reading its roadmap…` or
  `Couldn't read its roadmap, so its next step isn't shown.`: never a zero it lacks and never `No topics yet`.
  *(Added 2026-12-18, I2: spec §5.8 "Each step shows its own progress". Wording "topics completed" and the empty and
  unread cases decided by the learner, 2026-12-19.)*
- Then one step per member, in order: kind `skill` or `certification`, carrying `action: Action | null` and
  `actionKey: string | null`.

The keys are shared with Pick up here, so "no duplicate" can be checked:
- a topic: `topic:<owner>:<enrolment>:<topicId>`;
- a mock or drill session: `session:<id>`;
- a lab run: `run:<uid prefix>`;
- a Lakehouse challenge: `lk:<uid>`;
- a scenario: `scenario:<owner>:<pack>@<v>:<id>`.

Skill (and the Domain roadmap):

| Condition | Action label | Link |
|---|---|---|
| `nextRoadmapTopic` is in progress | `Resume: <title>` | `/roadmaps/<rid>/topics/<tid>` |
| `nextRoadmapTopic` is open but not started | `Start: <title>` | same |
| No active roadmap; a linked one exists | `Start a roadmap` | `/roadmaps/<rid>` |
| No active roadmap and none linked | `Start a roadmap` | `/roadmaps` |
| Every topic done or skipped | none, with the line `Every topic is completed or skipped.` *(was "demonstrated"; the learner's decision, 2026-12-19: an import can mark a topic completed without a demonstration)* | |
| Active roadmap with no topics, detail read | none, with the line `No topics yet` | |
| Active roadmap, detail loading or failed | none; the summary's count when it has topics, then the reading or couldn't-read line | |

Certification ladder. The first rule that applies wins; the step's roadmap never decides it:

| # | Condition | Action label | Link (with `prep`) |
|---|---|---|---|
| 0 | A current recorded pass (D17) | **none**; shows `Passed <sat_on> · valid to <valid_until>`, or `Passed <sat_on>` | |
| 1 | `question_count === 0` | `Import its question bank` | `/question-bank` |
| 2 | `!has_exam_profile` | `Add its exam format and pass mark` | `/preparations/<id>/edit` |
| 3 | The newest `unfinished` session of this member with `ownership !== 'uncertain'`, `session_kind === 'mock'` and `resumable === true` (the server's 3-day rule, as Home) | Not timed out (`timedOut(s, now)` false): `Finish your mock`. Timed out: `Submit your timed-out mock`, with the sub-line `Time ran out. Opening it asks before it submits the <answered> answers already saved on the server, and it counts as a mock.` (D20) | `/exam/<session_id>`, plus `?timeUp=ask` when timed |
| 4 | `readiness.mock_count === 0` | `Take a diagnostic mock`, with the sub-line `A baseline of what you already know, not a readiness verdict.` | `/exam-setup?kind=mock` |
| 5 | `reviewCounts.unreviewed > 0` | `Review <n> missed answers` | `/review` |
| 6 | `reviewCounts.spaced_due > 0` | `Do <n> review cards` | `/practice/spaced` |
| 7 | otherwise | `Take another mock` | `/exam-setup?kind=mock` |

- **Unknown reads:** a ladder rule whose read failed or is loading stops the ladder there. The step says what could not
  be read and offers no action, never a lower rung.
- **Expired pass:** an effective pass whose `valid_until < today` shows `Passed <sat_on> · expired <valid_until>`, and
  the ladder runs.
- **Failed sittings** show in the history only.
- **You are here** marks the first certification step with no current pass. Skills and the Domain roadmap never carry
  it, and a READY verdict never counts as a pass.

**Pick up here** is every unfinished item whose key is not any step's `actionKey`:
- **In-progress topics:** every active enrolment of every member and of the Domain. That covers a certification's, a
  skill's second roadmap and the Domain's other roadmaps.
- **Open lab runs:** the latest run per (owner, lab, track) whose `retrieve` stage is not completed (D7).
- **Open Lakehouse challenges:** an `lk:` attempt with no `completed_at`.
- **Scenarios with unanswered checks** (D6).
- **Unfinished sessions:** every entry of every active preparation's `unfinished` list, skills included, that is not
  rule 3's action. That includes drills, a skill's drills, mocks older than 3 days (`resumable === false`), a second
  unfinished mock, and every unfinished mock of a certification whose step shows a current pass (rule 0) or stops at
  an earlier rung. An older one is labelled `Started <date>`, so it isn't mistaken for one in hand.
- **Ownership (R7), by the server's `ownership`, never by member order:**
  - `recorded` or `certification`: the item's owner is that member. The server lists such a row for one preparation
    only, so it cannot appear twice.
  - `uncertain`: listed by every member that may own it, it appears **once**, keyed by `session_id`, with
    `owner: null` and the label `Ownership unclear`. Its line names every preparation in `possible_subject_ids`, in
    that order, by name from the provider's list, marking one that is archived (`(archived)`) or not in this Domain
    (`(not in this Domain)`): `This paper names no preparation. It could be <A>'s or <B>'s.` (one name: `It may be
    <A>'s.`). It is never a step's action (rule 3 skips it), even when only one possible preparation is in the Domain.

**Timed out** is one rule, `timedOut(s, now) = s.time_up || remainingSeconds(s.started_at, s.time_allowed_seconds, now) === 0`
(the runner's own function, Task 4), so Domain Home and the runner agree on the browser's clock, and a server that
already said so is never overridden.

Each item has `title`, `owner` (preparation name, the Domain's, or null with `Ownership unclear`), `since`
(`started_at`), `href` and an action:
- topics: `Resume topic`;
- a session that is not timed out, of any age: `Continue` (it can really be answered: an untimed paper has no age
  limit, and a timed one still has time);
- a timed-out session: no Continue. The line reads
  `Time ran out: opening it asks before it submits the <answered> answers already saved on the server` (plus `, and it counts as a
  mock` for a mock), and the action is `Submit saved answers` (D20);
- an uncertain session: the action is `Open…`, which opens `UncertainSessionDialog` (§7.2) instead of navigating; its
  timed-out line, when timed out, is shown as well;
- everything else: `Continue`.

`href` for a session: `prepLink('/exam/<id>', ownerId)` for an owned one, and `/exam/<id>` with no `prep` for an
uncertain one (D21). A timed session's `href` (time limit set, timed out or not) also carries `timeUp=ask` (D22). An
untimed one carries nothing extra.

Newest first.

**Never dropped:** a test enumerates the unfinished set from the input and asserts that every key appears exactly once
across `steps[].actionKey ∪ pickUp[].key`. A session's key is `session:<session_id>`, so a session several members
list is one key.

### 7.2 Components (`frontend/src/components/home/domain/`)

**Structure:**
- `DomainHome.tsx` keeps its export. Its props become `{domain, tracks, capabilities}`: `onOpenTrack` goes, because
  every action is now a link. `capabilities` stays, so the lab links keep today's `learningLabStatus` rule.
- It calls `useDomainHomeData` and `buildDomainHome` and lays out the sections.
- Every link goes through `usePrepLink()`.
- Headings: h1 is the Domain name; h2 each section; h3 each step and card.

**Header:**
- Domain name and description, or `No description yet`.
- `<n> preparations · <g> guides · <r> roadmaps in use` (the active counts of §7.1).
- `Change order`, shown when at least one preparation is active **and** the Domain has two or more members in total,
  archived included; hidden when every member is archived. It opens `ChangeOrderDialog`.
- `Domain settings`, a link to `/domains#domain-<id>`. `DomainsPage` panels gain `id="domain-<id>"` and
  `tabIndex={-1}`. Once its Domains are loaded, the page scrolls the panel named by the hash into view and moves focus
  to it, once per hash. An unknown id does nothing.

**Change order** (`ChangeOrderDialog`):
- Lists every member in order, archived ones labelled `archived` (D3).
- Each row has `Move <name> up` and `Move <name> down` buttons; there is no drag.
- Save sends one `PUT`, then `refresh()` on the provider. Cancel changes nothing.
- A 409 or 422 shows the server's message and keeps the dialog open.
- Focus returns to the Change order button.

**StepCard:**
- Name link `Open <name>` to the Preparation Home (`prepLink('/', id)`).
- A kind pill, its own progress line, and the action as a link: `variant="contained" color="ink"` on the You-are-here
  step, otherwise outlined.
- On a certification: `SittingHistory` and `Record a sitting`.
- With a single member, the step's action is on Domain Home itself.

**Sittings:**
- `SittingDialog`: date sat, result (Passed or Not passed), valid until (optional, passed only) and note. Inline 422
  errors; `Save sitting`.
- **Date maximum (D16):** the date-sat field has `max` = the learner's local today (`today`, passed into the dialog,
  never read from the clock inside it). A later date typed by hand shows `The date sat can't be after today.` and Save
  sends nothing. The API's tomorrow-UTC tolerance exists only so a learner ahead of UTC can record today; the dialog
  never offers a date after their own today.
- `SittingHistory`: each entry reads `Sat <date>: Passed|Not passed[, valid until <date>]`.
- A superseded entry is in `<del>` with the text `corrected on <date>`, so the state is not shown by colour alone.
- Each effective entry has `Correct this entry`, which opens the dialog prefilled, with `supersedes_id` set.

**Other sections:**
- `PickUpSection`, `StudySection` (each guide with `v<n>`, `<read> of <chapters> chapters marked read in v<n>`,
  scenarios and labs; `v<latest> available · preview` links to `/learn/guides/<pack>?preview=<latest>`; gap notes
  marked `Needed:` or `Optional:`), `ProvenSection` and `RecentSection` (collapsed, `Show recent activity (<n>)`).
- Every section region carries `aria-busy` as §4 defines "settled".
- `SetupChecklist` (D8).

**Session actions** (`SessionAction`, used by `PickUpSection` and by a step whose action is rule 3):
- Rendered as a link (`<a href>`, so the link check and a new tab still see the address). An untimed session's link
  simply navigates.
- **Revalidation (D20):** a plain click on a **timed** session's link is intercepted: the action shows
  `Checking the time left…` (`aria-busy`) and reads `getExamDetails(session_id)`. Then:
  - still unfinished and time left by both clocks (`!detail.time_up && remainingSeconds(start_time,
    time_allowed_seconds) > 0`; the server's `time_up` is authoritative, R8): navigate to `href`;
  - still unfinished, out of time by either clock, and the item was showing `Continue`: **no navigation.** The item turns into its
    timed-out form (from the fresh `start_time`), a polite live region says
    `Time ran out on <title>. Nothing was submitted.`, and focus moves to the item's line;
  - still unfinished, out of time, and the item was already timed out: navigate to `href` (the runner asks, §7.3);
  - already submitted (`status` neither in progress nor paused): no navigation; the live region says
    `<title> was already submitted.` and the loader reloads that owner's unfinished list;
  - the read fails: no navigation; the item says `Couldn't check the time left on this paper.` with `Try again`.
- A modified click (new tab or window) is not intercepted. The runner's guard (§7.3) is what protects it.

**`UncertainSessionDialog`** (D21), opened by `Open…` on an uncertain session:
- Title `Whose paper is this?`. Body: the item's line naming the possible preparations, then
  `PrepBench can't tell which preparation this paper belongs to. It opens as no one's, and nothing about whose it is
  changes. Readiness and the review queue already count it for each preparation named.` and, when timed out, the
  timed-out line.
- `Open it` runs the same revalidation as above, then navigates to `href` (no `prep`). `Cancel` closes it. Focus
  returns to `Open…`.
- Nothing in it writes. Assigning an owner is not offered (D21).

### 7.3 The runner's time-up guard (`?timeUp=ask`, D22)

File: `frontend/src/pages/ExamRunnerPage.tsx`, with the panel as `frontend/src/components/exam/TimeUpConfirm.tsx`.

**The server's clock decides (R8).** `GET /exams/{id}` gains `time_up` and `seconds_remaining`, computed when the
response is built by the same helper the unfinished-sessions read uses (§6). In the runner, with the marker, a paper is
out of time when the **server** says so (`time_up`) or the browser's `remainingSeconds` reaches 0, whichever comes
first. Without the marker the runner keeps reading the browser's clock only, as today.

- **When it applies** (the address carries `timeUp=ask`, the paper is timed: `!isPracticeMode && time_allowed_seconds
  != null`, and its status is in progress or paused):
  - **on load:** `fetchExam` finds it out of time by either clock, even when the browser's clock still shows time left;
  - **on a refused save:** a save the server refuses (an answer, not a lost connection) makes the runner read
    `GET /exams/{id}` again; if that read says `time_up`, the guard applies from then on, instead of `handleTimeUp`.
    If it says time is left, today's handling of a refused save runs (the pick is undone and the message shown). If the
    read fails, the pick is undone, `Couldn't check whether this paper's time ran out.` is shown, and nothing is
    finished.
  - It is decided per load and per refused save (a refresh decides again).
- **While it applies:** `ExamTimer` is unmounted, the "server is back" subscriber skips its time-up branch, kept
  answers are not sent, no question is shown, and nothing is saved or finished. The page shows `TimeUpConfirm`:
  - heading `Time ran out on this paper`;
  - `<answered_questions> answers are already saved on the server.` (the server's count from the latest read, the same
    figure Domain Home showed; it can include answers the server accepted during its grace, R10; counts are worded by
    the runner's existing `answersWord`, here and below);
  - for a mock: `Submitting it records the paper with those answers, and it counts as a mock toward readiness.`; for a
    drill: `Submitting it records the paper with those answers.`;
  - when anything is held on this device (kept answers, or the pick the server just refused):
    `<k> answers kept on this device aren't saved on the server, and this page won't send them.`;
  - `Submit saved answers` (`variant="contained" color="ink"`), which calls a new `submitSavedAnswers()`: it does
    **not** call `persistAnswer` or `sendKept`. It calls `finishExam(sid)` once, then `clearKeptAnswers(sid)` and empties
    `keptRef`, then shows the existing time-up dialog, which leads to the review. **Only answers the server already
    holds are in the submitted paper** (Local answers below);
  - `Not now`, a link to `/` (Home, the Domain's), which changes nothing: the paper stays unfinished and the kept
    answers stay on this device. This guarded flow never sends them. Another way into the paper (Home's `Continue`,
    unchanged) sends kept answers as it does today, and the server accepts any that arrive within its grace (R10).
- **Local answers (the intended Phase 3 behaviour):** once the server reports `time_up`, a marked paper stops sending
  local answers (kept answers, and a pick the server refused), before and after the learner confirms, **even though
  the backend may still accept saves during its 30-second grace.** The submitted paper holds only what the server
  already has. This is a choice for this flow, not a server rule: the grace is unchanged (R10).
- **When it does not apply:** everything is as today. That covers a paper with time left when it loads whose
  **on-screen countdown** then reaches zero while it is being answered (submitted at zero, the exam's rule, with
  today's `handleTimeUp`), the "server is back" subscriber at the browser's zero, and every address without the marker,
  including Home's own `Continue` (R6). Removing the marker from the address is not done; it is harmless once the paper
  is submitted.

The design system applies to §7.2 and §7.3: primitives, `pb.*` tokens and `pxToRem`; no hex values; `NARROW_QUERY` at
390px; no SVG text.

## 8. Tasks

Branch `feat/domain-nav-phase3` from `96a340c`, in the worktree `.claude/worktrees/domain-nav-phase3`, with its own
`npm ci` in `frontend/`. One commit per task, or more where a task says. No push. Docs under `docs/superpowers/` stay
uncommitted. Backend tests run with `backend/.venv/Scripts/python.exe -m pytest`, from the worktree's `backend/`.

**Dependencies:**
- 1 → 2 → 3 → 3b; then **Checkpoint 1**.
- 4 depends on 2, 3 and 3b.
- 5 depends on 4; then **Checkpoint 2**.
- 6 depends on 5. 7 depends on 4. 8 depends on 6 and 7.
- 9 depends on 8. 10 depends on all of them; then the **final review** and the **gate**.

### Task 1: `exam_sittings` in the database (model, constraints, triggers, reset, delete)

**Files:**
- Create: `backend/app/models/exam_sitting.py`, `backend/tests/test_exam_sittings_db.py`.
- Modify: `backend/app/models/__init__.py` (register the model), `backend/app/core/context_triggers.py`
  (`exam_sitting_triggers()`), `backend/app/core/database.py` (a guarded step that runs `exam_sitting_triggers()` when
  the table exists), `backend/app/repositories/settings_repository.py` (`CASCADED_ON_RESET`),
  `backend/app/services/subject_service.py` and `backend/app/schemas/subject.py` (`exam_sittings` count),
  `backend/tests/test_settings_reset.py`.

**Interfaces:**
- Produces: `ExamSitting` (columns as in §5.2); `exam_sitting_triggers() -> List[str]`;
  `SubjectDeleteCounts.exam_sittings: int`.

- [ ] **Step 1: write the failing tests** in `test_exam_sittings_db.py`. They run against a temporary **file** database
  with `foreign_keys=ON`, built by `prepare_database()` with the env redirected, and use raw SQL through a connection:
  - `test_the_stored_certification_kind_is_what_the_trigger_reads`: reads `SELECT kind FROM subjects` for a
    certification and asserts the value the trigger compares.
  - `test_an_update_of_any_sitting_is_refused`
  - `test_deleting_one_sitting_is_refused_while_its_preparation_exists`
  - `test_a_sitting_naming_itself_is_refused`
  - `test_a_two_row_mutual_correction_in_one_statement_is_refused`
  - `test_a_chain_a_b_c_inserted_in_one_statement_is_accepted`
  - `test_a_correction_naming_another_preparations_sitting_fails_in_the_database`
  - `test_a_second_correction_of_one_entry_fails_on_the_unique_key`
  - `test_a_skills_sitting_is_refused`
  - `test_a_failed_sitting_cannot_have_valid_until` and `test_valid_until_must_be_after_sat_on`
  - `test_deleting_the_preparation_removes_its_chain_with_sittings_unloaded`: through `SubjectService.delete`, with the
    preview token; asserts 0 rows and `result.exam_sittings == 3`.
  - `test_deleting_the_preparation_removes_its_chain_with_sittings_loaded_in_the_session`: queries all three
    `ExamSitting` rows into the same session first, then deletes.
  - `test_the_delete_preview_counts_sittings_and_a_new_one_changes_the_token`
  - `test_the_upgrade_creates_the_triggers_on_an_existing_install`: builds an old install without the table, runs
    `prepare_database()`, and asserts the four trigger names are in `sqlite_master`.
  - In `test_settings_reset.py`: `test_reset_empties_exam_sittings_through_the_preparation_cascade`.
- [ ] **Step 2: run them.** `pytest -q tests/test_exam_sittings_db.py tests/test_settings_reset.py`. Expected: FAIL
  (no model, no table).
- [ ] **Step 3: implement §5.2.** Model, table arguments, triggers attached with `attach_statements`, the migration
  step, `CASCADED_ON_RESET` and the count. `SubjectService.delete` adds no deletion of its own.
- [ ] **Step 4: run them again.** Expected: PASS. Then run the full backend suite: `pytest -q`. Expected: everything
  passes except tests that assert `SubjectDeleteCounts`' fields, which are updated to include `exam_sittings`. Fix those
  only by adding the field.
- [ ] **Step 5: commit.** `git commit -m "Exam sittings: append-only in the database"`

### Task 2: the sittings service and API

**Files:**
- Create: `backend/app/schemas/exam_sitting.py`, `backend/app/services/exam_sitting_service.py`,
  `backend/app/api/v1/exam_sittings.py`, `backend/tests/test_exam_sittings_api.py`.
- Modify: `backend/app/api/v1/__init__.py` (or wherever routers are included), `backend/app/core/exceptions.py`
  (`UnprocessableException`, used in Task 3), `docs/api/openapi.json`, `frontend/src/types/generated/api.ts`.

**Interfaces:**
- Produces: `ExamSittingService(db).list(subject_id) -> List[ExamSittingResponse]` and
  `.record(subject_id, req: ExamSittingCreate) -> ExamSittingResponse`; `ExamSittingCreate` and
  `ExamSittingResponse` (§6).

- [ ] **Step 1: write the failing tests** in `test_exam_sittings_api.py`, through the `client` fixture:
  - `test_a_certification_records_and_lists_its_sittings_newest_first`
  - `test_a_skill_cannot_record_a_sitting_and_lists_none` (400 and `[]`)
  - `test_an_unknown_preparation_is_a_404_on_both_routes`
  - `test_no_route_changes_or_deletes_a_sitting`: PUT, PATCH and DELETE on the collection and on `/{sid}` are each 404
    or 405, and the row is unchanged.
  - `test_a_correction_supersedes_and_the_original_stays_as_corrected`: `effective`, `superseded_by_id` and
    `corrected_on`.
  - `test_a_chain_a_b_c_leaves_only_c_effective`
  - `test_correcting_a_again_after_b_is_a_409_and_changes_nothing`
  - `test_a_correction_naming_another_preparations_sitting_is_a_404`
  - `test_two_simultaneous_corrections_end_as_one_row_and_one_409`: patch the service's "already corrected?" lookup to
    see none once (as in `test_two_first_saves_of_one_answer_end_as_one_row_not_a_failure`), so the second insert hits
    the unique key. Expected: the 409 message and exactly one superseding row.
  - `test_the_body_rules_are_422s`: valid_until with a failed sitting, valid_until not after sat_on, sat_on after
    tomorrow, an unknown field, a note over 300 characters.
  - `test_sat_on_is_accepted_up_to_tomorrow_utc_and_refused_the_day_after` (D16): the server's UTC date is frozen.
    Tomorrow is 201; the day after is 422.
  - `test_a_sitting_changes_neither_readiness_nor_evidence`: `GET /subjects/{id}` readiness and `GET /evidence` are
    equal before and after recording a passed sitting.
- [ ] **Step 2: run them.** `pytest -q tests/test_exam_sittings_api.py`. Expected: FAIL (404s, no routes).
- [ ] **Step 3: implement the routes and the service.**
  - `record`: 404 unknown preparation; 400 when it is not a certification. With `supersedes_id`: 404 unless the row
    exists for this `subject_id`; 409 when a row already supersedes it.
  - Then insert and commit. On `IntegrityError`: roll back, re-read; if the target is now superseded, 409; else
    re-raise.
  - `list`: compute `effective`, `superseded_by_id` and `corrected_on` in one pass.
- [ ] **Step 4: run them again.** Expected: PASS. Then regenerate (rule 10), with the env redirected to the
  scratchpad:
  - `SQLALCHEMY_DATABASE_URI=sqlite:///<scratch>/openapi.db PREPBENCH_RECORDINGS_DIR=<scratch>/rec PREPBENCH_SECRETS_DIR=<scratch>/sec .venv/Scripts/python.exe scripts/export_openapi.py`
  - `npm --prefix ../frontend run types:api`
  - `pytest -q tests/test_openapi_contract.py`
  - `npm --prefix ../frontend run typecheck`

  Expected: all pass.
- [ ] **Step 5: commit.** `git commit -m "Exam sittings: record, correct and list"`

### Task 3: preparation order (column, data step, membership, `PUT .../order`)

**Files:**
- Modify: `backend/app/models/subject.py`, `backend/app/core/database.py`, `backend/app/services/learning_domain_service.py`,
  `backend/app/schemas/learning_domain.py`, `backend/app/api/v1/learning_domains.py`, `backend/app/api/v1/subjects.py`
  (`SubjectResponse.learning_domain_position`), `backend/tests/test_domains_migration.py` (the fresh-install markers
  test), `docs/api/openapi.json`, `frontend/src/types/generated/api.ts`.
- Create: `backend/tests/test_domain_order.py`.

**Interfaces:**
- Produces: `DOMAINS_ORDER_STEP = "domains_order_v1"`; `LearningDomainService.set_order(domain_id, subject_ids:
  List[int]) -> LearningDomainResponse`; `DomainTrack.position`; `LearningDomainResponse.tracks` in position order.

- [ ] **Step 1: write the failing tests** in `test_domain_order.py`. Data-step tests use the `_build_old_install`
  pattern from `test_domains_migration.py`, on a temporary file:
  - `test_the_step_numbers_each_domain_by_created_at_then_id`: three members created in the order Data Platform,
    Associate, Professional, plus a tie broken by id. Expected positions 1, 2, 3 and `tracks` in that order.
  - `test_the_step_backs_up_first_and_names_the_backup_after_itself`: an install whose markers have pins, m3 and plans
    but not order; asserts `backups/pre-domains-order-v1-*.db` exists.
  - `test_running_the_step_twice_changes_nothing`
  - `test_a_standalone_preparation_has_no_position_after_the_step`
  - `test_a_step_that_cannot_verify_rolls_back`: monkeypatch the verification to fail; positions stay NULL and no
    marker is written.
  - `test_joining_appends_after_the_last_position`
  - `test_leaving_clears_the_position`
  - `test_moving_leaves_a_gap_behind_and_appends_in_the_new_domain`
  - `test_a_move_that_fails_before_commit_leaves_the_preparation_where_it_was` (D19): a preparation in Domain A at
    position 2, with an enrolment it has only through A. Monkeypatch the join statement to raise after `_leave` has
    run. Expected: the call raises; then, in a fresh session, `learning_domain_id == A`, the position is still 2, the
    enrolment's `archived_at` is still NULL, and B's members are unchanged.
  - `test_deleting_a_domain_clears_its_members_positions`: tombstone and hard delete.
  - `test_put_order_saves_the_learners_order`
  - `test_put_order_with_a_wrong_set_is_a_422`: missing, extra, duplicate, another Domain's preparation, and empty.
  - `test_put_order_on_a_tombstone_is_a_409`
  - `test_a_member_with_no_position_sorts_after_the_positioned_ones`: set one position NULL by raw SQL.
  - `test_two_joins_at_once_take_different_positions`: two sessions on one file database, each joining a different
    preparation in its own thread. Expected: positions n+1 and n+2.
- [ ] **Step 2: run them.** `pytest -q tests/test_domain_order.py tests/test_domains_migration.py`. Expected: FAIL.
- [ ] **Step 3: implement §5.1** and the route; the fresh-install test expects the new marker with zero counts.
- [ ] **Step 4: run them again.** Expected: PASS. Then `pytest -q` (full), and regenerate as in Task 2 Step 4.
  Expected: all pass.
- [ ] **Step 5: commit.** `git commit -m "Domains: the learner's order of preparations"`

### Task 3b: every unfinished session of a preparation (D18; only if approved)

**Files:**
- Modify: `backend/app/services/home_service.py` (`list_unfinished(subject)`, sharing the query and the
  `RESUMABLE_WITHIN_DAYS` constant with `get_resumable`), `backend/app/services/exam_engine.py` (`GENERIC_CERTIFICATION =
  "General"`, used where `"General"` is written today; the stored value is unchanged),
  `backend/app/repositories/subject_repository.py` (`certification_claimants(certification: str) -> List[int]`, every
  preparation holding the string, archived included, ascending), `backend/app/schemas/exam.py` (`UnfinishedSession`;
  `ExamDetailResponse.seconds_remaining` and `time_up`), `backend/app/services/exam_engine.py` again (`session_clock`,
  filled in `get_exam_details`),
  `backend/app/api/v1/subjects.py` (the route, declared before `/{subject_id}` like `/mocks`), `docs/api/openapi.json`,
  `frontend/src/types/generated/api.ts`.
- Create: `backend/tests/test_unfinished_sessions.py`, `backend/tests/test_exam_detail_clock.py`.

**Interfaces:**
- Produces: `GET /subjects/{id}/sessions/unfinished -> List[UnfinishedSession]` (§6); `ExamDetailResponse.time_up`
  and `seconds_remaining`; `session_clock(session, now)`;
  `HomeService.list_unfinished(subject: Subject) -> List[dict]`; `GENERIC_CERTIFICATION`;
  `SubjectRepository.certification_claimants(certification) -> List[int]`.

- [ ] **Step 1: write the failing tests** in `test_unfinished_sessions.py`:
  - `test_lists_every_unfinished_learner_session_newest_first_with_no_time_bound`: a mock started 10 days ago, a drill
    started today and a paused mock started yesterday. All three are listed, newest first.
  - `test_resumable_is_true_only_within_the_three_day_rule`: the 10-day-old mock is `false`, the others `true`; the
    flag agrees with `get_resumable` for the newest one.
  - `test_completed_test_source_and_other_preparations_sessions_are_not_listed`
  - `test_a_skill_can_own_an_unfinished_drill_and_it_is_listed`: through the API, create a question with the skill's
    `subject_id`, start a drill with `subject_id = skill`, and leave it unfinished. Expected: the skill's list holds it,
    as `recorded`.
    This pins the audit's finding that skills can own sessions, so a later kind check would show up here as a
    deliberate change.
  - `test_an_unknown_preparation_is_a_404_and_one_with_no_sessions_lists_none`
  - `test_time_up_is_true_only_for_a_timed_paper_whose_clock_has_run_out`: an untimed drill started 10 days ago is
    `time_up: false, seconds_remaining: null`. A timed mock with time left is `false`. A timed mock past its time is
    `true, seconds_remaining: 0`. The values agree with `get_resumable`'s `seconds_remaining` for the same row.
  - **Ownership (R7).** Duplicate strings can't be made through the API any more, so these tests insert the
    preparations' rows directly in the test database, as older data holds them.
    - `test_a_real_subject_id_decides_alone`: A and B both hold certification `X`; a session with `subject_id = A` and
      certification `X` is in A's list as `recorded`, `possible_subject_ids: [A]`, and is **not** in B's list.
    - `test_a_null_subject_id_with_one_claimant_is_attributed_by_certification`: only A holds `Y`; a session with
      `subject_id` NULL and certification `Y` (made through a certification-only `POST /exams`) is in A's list as
      `certification`, `subject_id: null`, `possible_subject_ids: [A]`.
    - `test_a_null_subject_id_with_duplicate_claimants_is_uncertain_for_each`: A and B (B archived) both hold `X`; a
      NULL-`subject_id` session with `X` is in both lists as `uncertain`, `possible_subject_ids: [A, B]`.
    - `test_a_general_session_is_uncertain_even_with_one_claimant`: only A holds `General`; a NULL-`subject_id` session
      stored as `General` is in A's list as `uncertain`, `possible_subject_ids: [A]`.
    - `test_a_null_subject_id_session_is_not_listed_for_a_preparation_with_another_string`: C holds `Z`; neither
      session above is in C's list, and a skill (no string) lists none of them.
    - `test_session_belongs_to_is_unchanged`: a **completed** mock with `subject_id` NULL and string `X` still counts in
      both A's and B's `readiness.mock_count` (the existing rule, R7, untouched by this task).
  - `test_time_allowed_seconds_and_started_at_match_the_exam_detail`: for a timed mock, the row's
    `time_allowed_seconds`, `started_at` and `answered` equal `GET /exams/{id}`'s `time_allowed_seconds`, `start_time`
    and `answered_questions`, byte for byte in the JSON.
  - `test_home_resumable_is_unchanged`: `GET /home`'s `per_subject[].resumable` gives the same answer before and after
    (the shared query must not change Home).
  - In `test_exam_detail_clock.py` (time moved by setting the row's `start_time` back, as `test_mock_exam.py` does;
    `deadline` below means `start_time + time_allowed_seconds`):
    - `test_detail_reports_time_left_then_time_up_by_the_servers_clock`: a timed mock whose deadline is a few
      seconds away is `time_up: false` with `seconds_remaining` between 1 and that many; one past its deadline is
      `true, 0`;
    - `test_detail_time_up_agrees_with_the_unfinished_read_and_home`: at one moment, the three values agree;
    - `test_an_untimed_paper_is_never_time_up`: `null, false` at any age;
    - `test_finish_returns_the_clock_too`: `POST /exams/{id}/finish` carries the fields;
    - `test_the_save_grace_is_unchanged`: a save sent 10 s after the deadline is accepted (whenever it left) and one
      31 s after is refused, while the detail already says `time_up` at the deadline. This pins today's grace as it
      behaves; R10 describes it the same way.
- [ ] **Step 2: run them.** `pytest -q tests/test_unfinished_sessions.py tests/test_exam_detail_clock.py`. Expected: FAIL
  (404, no route; no field).
- [ ] **Step 3: implement.** One query helper used by both `get_resumable` (bounded, first row, still filtered by
  `session_belongs_to`, so Home is unchanged) and `list_unfinished` (unbounded, all rows, `resumable` from the same
  cutoff). `list_unfinished` selects `subject_id = id`, plus, when the preparation has a string, rows with `subject_id`
  NULL and that string, then classifies each as §6 says.
- [ ] **Step 4: run them again,** then `pytest -q` (full), then regenerate as in Task 2 Step 4. Expected: all pass.
- [ ] **Step 5: commit.** `git commit -m "Every unfinished session of a preparation"`

**Checkpoint 1: database review** (an independent reviewer on the most capable model, `96a340c..HEAD`). Focus:
- each of the 10 sitting rules in the brief, at the database and not only the API;
- the ORM loaded and unloaded deletion;
- the reset;
- the order step's backup, verification and idempotency;
- the join race, and the move's single transaction;
- the unfinished-sessions read: the three ownership outcomes, `General`, the shared 3-day rule, Home unchanged;
- `session_clock` as the one server definition of out of time, and the grace untouched;
- §13 R1, R2 and R4.

Critical or Important findings are fixed test-first before Task 4. Minors go to the ledger.

### Task 4: frontend types, API helpers and the sitting rule

**Files:**
- Create: `frontend/src/services/sittings.ts`, `frontend/src/services/sittings.test.ts`,
  `frontend/src/services/domainHome/clock.ts`, `frontend/src/services/domainHome/clock.test.ts`,
  `frontend/src/services/examClock.test.ts` (none exists today).
- Modify: `frontend/src/types/subject.ts` (`ExamSitting`, `ExamSittingCreate`, `DomainTrack.position`,
  `Subject.learning_domain_position`, `UnfinishedSession` with every §6 field), `frontend/src/types/exam.ts`
  (`ExamDetail.time_up: boolean`, `ExamDetail.seconds_remaining: number | null`, so `apiContract.check.ts` matches the
  regenerated contract), `frontend/src/services/examClock.ts`
  (`remainingSeconds(startISO?, allowedSecs?, nowMs: number = Date.now())`: the optional third argument is new, and
  every existing caller is unchanged), `frontend/src/services/api.ts` (`getSittings(subjectId)`,
  `recordSitting(subjectId, body)`, `setLearningDomainOrder(domainId, subjectIds)`,
  `getUnfinishedSessions(subjectId)`),
  `frontend/src/services/subjectDelete.ts` and its test (`exam_sittings` listed as
  `<n> exam sitting(s) you recorded`).

**Interfaces:**
- Produces:
  - `currentPass(sittings: ExamSitting[], today: string): ExamSitting | null`, the newest effective pass with
    `valid_until` null or `>= today`;
  - `expiredPass(sittings, today): ExamSitting | null`, the newest effective pass with `valid_until < today`, when there
    is no current one;
  - `sittingHistory(sittings): ExamSitting[]`, all entries, newest first;
  - `timedOut(s: UnfinishedSession, now: number): boolean` in `services/domainHome/clock.ts`:
    `s.time_up || remainingSeconds(s.started_at, s.time_allowed_seconds, now) === 0`;
  - `nextDeadline(sessions: UnfinishedSession[], now: number): number | null`, the earliest future deadline (epoch ms)
    among timed sessions not yet timed out, for `useExpiryTick`.

- [ ] **Step 1: write the failing tests** in `sittings.test.ts`:
  - `a superseded pass never counts`
  - `a pass valid until today still counts, and the day after it is expired`
  - `a failed sitting is never a pass`
  - `with an expired and a newer current pass, the current one wins`
  - `no sittings: no pass`
  - In `subjectDelete.test.ts`: `lists the exam sittings the delete removes`.
  - In `examClock.test.ts`: `remainingSeconds reads the time it is given, and without one reads the clock as before`.
  - In `domainHome/clock.test.ts`: `a session the server called timed out stays timed out whatever the browser's clock says`;
    `a timed session runs out at its deadline by the given now` (one second before: false; at the deadline: true);
    `an untimed session never runs out`; `nextDeadline is the earliest future deadline, and null when none is left`.
- [ ] **Step 2: run them.** `npm test -- --run src/services/sittings.test.ts src/services/subjectDelete.test.ts
  src/services/examClock.test.ts src/services/domainHome/clock.test.ts`.
  Expected: FAIL.
- [ ] **Step 3: implement.** Dates are compared as `YYYY-MM-DD` strings, with `today` in the learner's local date.
- [ ] **Step 4: run them again.** Expected: PASS. Then `npm run typecheck`. Expected: exit 0.
- [ ] **Step 5: commit.** `git commit -m "Sittings and order: frontend types and rules"`

### Task 5: the Domain Home model: steps, ladder, You are here, Pick up here

**Files:**
- Create: `frontend/src/services/domainHome/types.ts`, `frontend/src/services/domainHome/model.ts`,
  `frontend/src/services/domainHome/model.test.ts`, `frontend/src/services/domainHome/fixtures.ts` (test builders
  only).

**Interfaces:**
- Consumes: Task 4's `currentPass`, `expiredPass` and `timedOut`; `nextRoadmapTopic`, `chooseRoadmap`, `parseStageUid` and the
  lab ids.
- Produces: `buildDomainHome(input: DomainHomeInput, today: string, now: number): DomainHomeModel`, with `steps` and `pickUp` filled.
  Task 6 fills the rest.

- [ ] **Step 1: write the failing tests** in `model.test.ts`. Each builds an input with `fixtures.ts`.
  - **Skill:** `a skill's in-progress topic is its action, "Resume: …", and is not under Pick up here` (ADF);
    `a skill with no topic in progress says "Start: <next>"`;
    `a skill with no active roadmap says "Start a roadmap"`.
  - **Ladder:** one test per rung, 1 to 7, each turning off the rungs above it:
    - `no questions → Import its question bank`
    - `no exam profile → Add its exam format and pass mark`
    - `a resumable mock → Finish your mock, linking /exam/<id>`
    - `no full mock → Take a diagnostic mock, with the baseline line, never a verdict`
    - `unreviewed misses → Review <n> missed answers`
    - `cards due → Do <n> review cards`
    - `otherwise → Take another mock`
  - **Precedence:** `a certification's in-progress topic never replaces its ladder; it is under Pick up here with "Resume topic"`
    (CCDAK: no mock, "Event Streaming Fundamentals" in progress).
  - **Passes:** `a current recorded pass: no action, "Passed <date> · valid to <date>"`;
    `an expired pass: "Passed <date> · expired <date>" and the ladder runs`;
    `a failed sitting changes nothing on the ladder`.
  - **You are here:** `You are here is the first certification without a current pass; skills never carry it` (order
    skill, cert A passed, cert P: marker on P); `a READY verdict is not a pass`.
  - **Single member:** `a single-preparation Domain's one step has its action`.
  - **Unfinished sessions (R4, D18):**
    - `a mock older than three days is not Finish your mock: the ladder continues and the mock is under Pick up here with "Started <date>"`;
    - `with a current recorded pass, every unfinished mock, old or recent, is under Pick up here and the step has no action`;
    - `a drill and a mock both unfinished: the mock is the action and the drill is under Pick up here`;
    - `two resumable mocks: the newest is the action and the other is under Pick up here`;
    - `a ladder stopped at an earlier rung (no exam profile) leaves its unfinished mock under Pick up here`;
    - `a skill's unfinished drill is under Pick up here, and the skill's step keeps its roadmap action`;
    - `an untimed session older than three days offers Continue, with no timeUp marker`;
    - `a timed-out session never offers Continue: it says opening it asks before submitting the saved answers, and offers Submit saved answers`
      (a drill; a mock also says it counts as a mock);
    - `a resumable mock whose time is up is the ladder's "Submit your timed-out mock", with the same warning`;
    - `the same input built at a later now turns Continue into Submit saved answers, and Finish your mock into Submit your timed-out mock`
      (one second before the deadline and at it; `time_up` false in both inputs, so only `now` changed);
    - `every timed session's link carries timeUp=ask, and an untimed one's does not`.
  - **Ownership (R7):**
    - `a session with a real subject_id is under its owner only` (`recorded`);
    - `a session attributed by its certification is under that preparation` (`certification`, `subject_id` null);
    - `an uncertain session two members list appears once as Ownership unclear, naming both, and is under neither`
      (duplicate strings: `owner` is null, never the first member in order);
    - `a General session is Ownership unclear even with one possible preparation, and is never that step's action`
      (a resumable unfinished mock: rule 3 skips it, so the ladder goes on to its next rung);
    - `an uncertain session names a possible preparation outside the Domain, and an archived one, as such`;
    - `an uncertain session's link names no preparation`.
  - **Pick up here:** `a drill in progress is under Pick up here`; `an open lab run, an open Lakehouse challenge and a scenario with an unanswered check are under Pick up here, each with its owner and since`;
    `the Domain's own items are labelled with the Domain`.
  - **The invariant:** `nothing unfinished is dropped and nothing appears twice`. Build one input with every kind of
    unfinished work across three members and the Domain; assert the multiset of
    `steps.actionKey ∪ pickUp.key` equals the unfinished set, with each key once.
    The input includes one member with three in-progress topics on two roadmaps, one certification with a resumable
    mock, a 10-day-old mock, a timed-out drill and a drill, a skill with an unfinished drill, an uncertain session
    listed by two members, and a `General` session listed by one.
  - **Archived and retired:** `an archived member has no step`;
    `a retired in-progress topic is neither an action nor under Pick up here`.
  - **Failed reads:** `a failed review-count read stops the ladder with no action and says so`.
  - **Separation:** `no figure is computed across preparations`. The model's output has no field that sums or averages
    across members (asserted over the model's keys).
- [ ] **Step 2: run them.** `npm test -- --run src/services/domainHome/model.test.ts`. Expected: FAIL (no module).
- [ ] **Step 3: implement §7.1's steps and Pick up here.** D6 and D7 define "open".
- [ ] **Step 4: run them again.** Expected: PASS. Then `npm test -- --run` (full). Expected: all pass.
- [ ] **Step 5: commit.** `git commit -m "Domain Home: one next action per preparation, nothing dropped or repeated"`

**Checkpoint 2: next-action review** (an independent reviewer, `HEAD` of Task 5 against Checkpoint 1's commit). Focus:
- every rung and its precedence;
- You are here with expired, failed and superseded sittings;
- the no-duplicate and never-dropped invariant, against inputs the tests do not build;
- uncertain sessions never attributed, and `now` the only input that turns a session timed out;
- loading and failed reads never producing a lower rung.

Critical or Important findings are fixed test-first before Task 6.

### Task 6: the Domain Home model: header, Study, gaps, Proven, Recent, checklists

**Files:**
- Modify: `frontend/src/services/domainHome/model.ts`, `frontend/src/services/domainHome/model.test.ts`.

**Interfaces:**
- Produces: the rest of `DomainHomeModel` (§7.1).

- [ ] **Step 1: write the failing tests.**
  - **Header:** `header counts: active preparations, distinct guides in effect, distinct roadmaps with an active enrolment in the Domain or an active member`.
  - **Study:**
    - `Study lists the Domain's pins first, then each skill's own pins, labelled with the skill`;
    - `a certification adds no guide of its own to Study or to the guide count`;
    - `a pack pinned by the Domain and by a skill is counted once`;
    - `chapters read count only marks in the pinned version`;
    - `a newer version offers "v<n> available · preview"`.
  - **Gaps** (D8): `a certification reading no guide while a skill here pins one: Optional, pin that guide to the Domain`;
    `a skill with no guide and no roadmap: Needed`.
  - **Archived (D3):**
    - `an archived member counts nowhere`: an archived skill with its own pin, an active enrolment, demonstrated
      evidence and a finished mock. None of it reaches the header, Study, the roadmap count, Proven or Recent;
    - `a Domain whose members are all archived shows the set-up checklist and names them`: the header says
      `0 preparations`, and the checklist has the `Restore one on My Preparations` line linking to `/preparations`.
  - **Proven:**
    - `Proven keeps only demonstrated and evidenced items, as the service labels them, strongest then newest, five at most`;
    - `each proven item names its owner, its date, who assessed it, and links through the owner`;
    - `"All evidence" links one per owner`.
  - **Recent:**
    - `Recent lists mocks sat, topics started and completed, checks, Say-it answers, finished lab runs and recorded sittings, newest first, ten at most`;
    - `Recent never lists an import`: the input includes a `roadmap_imported`-like activity row, which is absent from
      the output.
  - **Checklists:** `with no preparations the path is a set-up checklist`;
    `with no guide and no roadmap anywhere Study is a checklist that lists PrepBench's guides and says when none is about the Domain`.
- [ ] **Step 2: run them.** Expected: FAIL.
- [ ] **Step 3: implement.**
- [ ] **Step 4: run them again.** Expected: PASS. Then the full unit suite. Expected: all pass.
- [ ] **Step 5: commit.** `git commit -m "Domain Home: study, proven, recent and set-up checklists"`

### Task 7: the loader

**Files:**
- Create: `frontend/src/hooks/useDomainHomeData.ts`, `frontend/src/hooks/useDomainHomeData.test.tsx`.

**Interfaces:**
- Consumes: Task 4's API helpers and the existing ones (§4).
- Produces: `useDomainHomeData(domain: LearningDomain, members: Subject[], archived: Subject[]): { input: DomainHomeInput; reload: () => void }`.
  `members` are the active preparations; `archived` are passed through by name only and never read.

- [ ] **Step 1: write the failing tests** (API mocked):
  - `fires the reads each member and the Domain need, and certification reads only for certifications` (asserts the
    exact calls, including `getUnfinishedSessions` for every active preparation, skills included, and no
    `getHomeSummary`);
  - `an archived member is never read`;
  - `a failed read marks only its part failed`;
  - `switching to another Domain applies only the newest answers`: release the first Domain's reads after the
    second's, and assert the input names only the second Domain's members (CLAUDE.md check 5);
  - `loads a pack's detail only when that pack has scenario work`;
  - `a member that disappears mid-load marks its part failed` (its reads answer 404);
  - `reload re-fetches`.
- [ ] **Step 2: run them.** Expected: FAIL.
- [ ] **Step 3: implement.** Parallel `Promise.allSettled` per part, plus a generation counter keyed on
  `domain.id` and the member ids.
- [ ] **Step 4: run them again.** Expected: PASS. Then the full unit suite.
- [ ] **Step 5: commit.** `git commit -m "Domain Home: compose the existing reads"`

### Task 8: the Domain Home page

**Files:**
- Create: `frontend/src/components/home/domain/{DomainHeader,PathSection,StepCard,SittingHistory,SittingDialog,ChangeOrderDialog,PickUpSection,SessionAction,UncertainSessionDialog,StudySection,ProvenSection,RecentSection,SetupChecklist}.tsx`,
  `frontend/src/hooks/useExpiryTick.ts`, with tests `frontend/src/components/home/domain/DomainHome.page.test.tsx`,
  `SittingDialog.test.tsx`, `ChangeOrderDialog.test.tsx`, `SessionAction.test.tsx`, `UncertainSessionDialog.test.tsx` and
  `frontend/src/hooks/useExpiryTick.test.tsx`.
- Modify:
  - `frontend/src/components/home/DomainHome.tsx` (rewritten);
  - `frontend/src/components/home/DomainHome.test.tsx` (replaced);
  - `frontend/src/pages/HomePage.tsx` (passes the active `tracks` in `domain.tracks` order, and the archived ones);
  - `frontend/src/pages/HomePage.phase3.test.tsx`: the two Domain Home tests, changed because the structure changed.
    Their claims (the Domain's own Home; a certification's mock opens as that certification) are kept, against the new
    links.
  - `frontend/src/pages/DomainsPage.tsx` (panel ids, scroll and focus on hash) and its test;
  - `frontend/src/services/prepDestinations.test.ts`: `DomainHome.tsx` leaves EXEMPT, so every new link is checked.
    One entry joins `PLAIN`: the uncertain session's `/exam/<id>` in `PickUpSection` / `UncertainSessionDialog`, with
    the reason "ownership unclear: opens as no one's (D21)".

- [ ] **Step 1: write the failing tests.**
  - In `DomainHome.page.test.tsx`, with the provider mocked through `withActive()` and the API mocked:
    - `renders Your path, Pick up here, Study, Proven and Recent, with Recent collapsed`;
    - `every action is a link that carries the preparation; the Domain's own items carry none`;
    - `Open <name> opens the Preparation Home`;
    - `the You-are-here step's action is the page's one ink button`;
    - `a sitting saved from the dialog appears in the history, and a corrected one is struck through with "corrected on"`;
    - `Domain settings links to the Domain's panel on the Domains screen`;
    - `a Domain with no preparations shows the set-up checklist and no path`;
    - `a Domain whose only members are archived shows the checklist and names them, with no path and no Change order`
      (two archived members, none active);
    - `the five section regions are there from the first paint, each named by its heading, with aria-busy true`;
    - `every section region reports aria-busy false once settled, and an empty one is removed only then`;
    - `Change order is shown with one active and one archived member, and hidden when every member is archived`;
    - `a timed-out session's action reads Submit saved answers and the item states that opening it asks before submitting, with the saved-answer count`;
    - **Expiry while Domain Home is open** (fake timers, `time_up: false`, 30 s left): `a timed session that runs out while Domain Home is open turns into Submit saved answers at its deadline, with no reload and no request`
      (advance 29 s: still Continue; advance 1 s more: the timed-out line with `<answered>` and, for a mock, `counts as
      a mock`; the API mocks were not called again);
    - `a resumable mock that runs out while Domain Home is open changes the ladder's action to Submit your timed-out mock`;
    - `returning to the page re-checks the clock` (move the mocked system time past the deadline without firing the
      timer, dispatch `visibilitychange`: the item is timed out).
    - `no percentage, readiness or mock score across preparations appears` (text scan for `%` outside a member's own
      mock line, and for "Domain readiness").
  - In `useExpiryTick.test.tsx`: `arms one timer for the earliest deadline and moves now when it fires`;
    `re-arms for the next deadline`; `arms nothing when no timed session has time left`; `clears its timer on unmount`.
  - In `SessionAction.test.tsx` (`getExamDetails` mocked, `navigate` spied):
    - `an untimed session's Continue navigates with no read`;
    - `a timed session with time left is read first, then opened with timeUp=ask`;
    - `a session the server says is out of time is not opened as Continue even though the browser's clock shows time left`
      (`getExamDetails` answers `time_up: true` with a `start_time` the browser reads as 50 minutes left: no navigation,
      the item turns timed out, announced; R8);
    - `a session that ran out between showing Continue and the click stays on Domain Home, turns timed out, announces it and submits nothing`
      (the item shows Continue; `getExamDetails` answers a `start_time` whose time has run out: no navigation, the live
      region says `Time ran out on <title>. Nothing was submitted.`, focus is on the item's line, `finishExam` was not
      called);
    - `a timed-out item's Submit saved answers is read first, then opens the runner with timeUp=ask`;
    - `a paper already submitted elsewhere is said so, removed on reload, and not opened`;
    - `a failed read opens nothing and offers Try again`;
    - `a modified click is not intercepted` (ctrl-click: no read, the default is not prevented).
  - In `UncertainSessionDialog.test.tsx`: `names every possible preparation and says it opens as no one's`;
    `Open it revalidates, then opens /exam/<id> with no prep`; `Cancel opens nothing and returns focus to Open…`;
    `nothing is written` (no POST, PUT or PATCH is called).
  - In `ChangeOrderDialog.test.tsx`: `moves a member and saves the full list once, then refreshes`;
    `a 422 keeps the dialog open with the message`; `focus returns to Change order`;
    `Change order lists an archived member, labelled`;
    `with one active and one archived member, both can be moved and the PUT sends both in the new order` (move the
    archived member above the active one; expected `setLearningDomainOrder(domainId, [archivedId, activeId])`, called
    once).
  - In `SittingDialog.test.tsx`: `valid until is only offered for a pass`; `the 422 message shows inline`;
    `the date field's max is the learner's local today`;
    `a date after today is refused in the dialog and nothing is sent` (with `today = '2026-12-17'`: `2026-12-18` shows
    the message and `recordSitting` is not called; `2026-12-17` is sent).
  - In `DomainsPage.test.tsx`: `opening /domains#domain-<id> scrolls to and focuses that Domain's panel` (with two
    Domains: `scrollIntoView` is called on the second panel only, and `document.activeElement` is that panel);
    `an unknown hash focuses nothing`.
- [ ] **Step 2: run them.** Expected: FAIL.
- [ ] **Step 3: implement §7.2.** No hex colours, every size `pxToRem`, and headings h1 → h2 → h3.
- [ ] **Step 4: run them again.** Expected: PASS. Then `npm test -- --run`, `npm run typecheck` and `npm run lint`.
  Expected: all pass, 0 lint errors.
- [ ] **Step 5: commit.** `git commit -m "Domain Home: the page"`

### Task 8b: the runner's time-up guard (D22)

**Files:**
- Create: `frontend/src/components/exam/TimeUpConfirm.tsx`.
- Modify: `frontend/src/pages/ExamRunnerPage.tsx` (reads `timeUp=ask`; decides the guard in `fetchExam` and after a
  refused save; gates `ExamTimer`, the "server is back" time-up branch and `sendKept` on it; adds
  `submitSavedAnswers()`), `frontend/src/pages/ExamRunnerPage.test.tsx`.

**Interfaces:**
- Consumes: `remainingSeconds` (Task 4); `ExamDetail.time_up` and `seconds_remaining` (Task 3b, generated in Task 4);
  the existing `handleTimeUp`, `clearKeptAnswers`, `readKeptAnswers`.
- Produces: the address contract `/exam/<id>?timeUp=ask` that Task 8's links write (§7.3).

- [ ] **Step 1: write the failing tests** in a new `describe('ExamRunnerPage opened from Domain Home after its time ran out')`
  of `ExamRunnerPage.test.tsx`, with `getExamDetails`, `saveExamAnswer` and `finishExam` mocked and fake timers:
  - `asks before submitting, and submits nothing until the learner confirms`: a timed mock whose `start_time` is past
    its time, `time_up: true`, `answered_questions: 3`, opened at `/exam/7?timeUp=ask`. The panel says
    `3 answers are already saved on the server.` and `it counts as a mock toward readiness`; advance 10 s: `finishExam` and
    `saveExamAnswer` were not called and no question is on screen.
  - **Server expiry with the browser's time left:** `asks when the server has called time even though the browser's clock shows time left`:
    `start_time` 30 s ago with a 60-minute limit (the browser sees about 59 minutes) but `time_up: true`; with the
    marker: the panel shows, no `ExamTimer` is rendered, advance 10 s: nothing saved or finished.
  - **Refused save:** `a save the server refuses as late asks instead of submitting`: the paper loads with time left on
    both clocks; the learner picks an option; `saveExamAnswer` rejects with a 400; the re-read of `GET /exams/7` says
    `time_up: true, answered_questions: 2`. Expected: the panel shows `2 answers are already saved on the server.` and
    `1 answer kept on this device`; `finishExam` was not called. Without the marker, the same rejection with the
    browser's time left undoes the pick and shows the message, as today, and calls neither `getExamDetails` again nor
    `finishExam`.
  - `a refused save whose re-read says time is left is handled as today` (pick undone, message shown, no panel).
  - `a refused save whose re-read fails finishes nothing and says it couldn't check`.
  - **Local answers:** `after Submit saved answers, kept answers and the refused pick are never sent`: two kept answers
    in storage and the refused pick from the refused-save case. Click `Submit saved answers`: `finishExam(7)` is called
    once, `saveExamAnswer` gets **no** call after the click (and, in the load case, none at all), the kept answers are
    gone from storage, and the existing `Time is up` dialog appears.
  - `Not now leaves the paper unfinished`: click it; the location is `/`, nothing was saved or finished, and the kept
    answers are still in storage.
  - `a drill's panel has no readiness line`.
  - `a paper whose on-screen countdown reaches zero after it loaded is submitted at zero, as before, even with the marker`:
    `start_time` with 5 s left on both clocks, opened with the marker; advance 6 s: `finishExam` is called with no
    panel shown.
  - `without the marker, an out-of-time paper is submitted on open, as before` (pins R6: Home's path is unchanged),
    and `without the marker, a server time_up with the browser's time left changes nothing` (the paper opens and the
    countdown runs, as today).
  - `an untimed practice paper with the marker opens as usual`.
  - **No preparation (D21):** `a paper opened in a Domain with no prep can be answered and finished`: the provider
    mock gives a Domain header and no active preparation (`withActive` with `selected: null`); answer one question
    and finish. `saveExamAnswer` and `finishExam` were called with no preparation or Domain in their arguments, and the
    finish navigates to `/exam-review/7` with no `prep`.
- In `frontend/src/components/common/PrepGate.test.tsx`:
  `an exam paper in a Domain with no preparation open is shown, with no "Which preparation?"` (path `/exam/7`, Domain
  context, `prepState: 'none'`: the child renders and `WhichPreparation` does not).
- In `frontend/src/services/routeContext.test.ts`: `the exam runner and the mock review need no preparation`
  (`routeFor('/exam/7').need === 'global'` and `routeFor('/exam-review/7').need === 'owned'`), so a later
  reclassification that would gate an unowned paper fails here.
- In `frontend/src/components/common/PrepBar.test.tsx`: `in a Domain with no preparation open, the focus bar names no preparation`.
- [ ] **Step 2: run them.** `npm test -- --run src/pages/ExamRunnerPage.test.tsx src/components/common/PrepGate.test.tsx
  src/services/routeContext.test.ts src/components/common/PrepBar.test.tsx`. Expected: the new runner tests FAIL; the
  gate, route and bar tests **pass on first run**, because they pin behaviour that already exists (§3.1); each is
  first written against the wrong outcome (the gate showing `WhichPreparation`, the route `preparation`, the bar
  naming a preparation) and watched to fail, then corrected.
- [ ] **Step 3: implement §7.3.** One state, `timeUpGuard: 'unknown' | 'ask' | 'no'`, set on load and after a refused
  save; the three time-up callers and `sendKept` check it; `submitSavedAnswers()` is the only finish while it is `'ask'`.
- [ ] **Step 4: run them again.** Expected: PASS. Then `npm test -- --run`, `npm run typecheck`, `npm run lint`.
- [ ] **Step 5: commit.** `git commit -m "Exam runner: ask before submitting a paper whose time the server has called"`

### Task 9: browser tests and the performance measurement

**Files:**
- Create: `frontend/e2e/domain-home.spec.ts`.
- Modify:
  - `frontend/e2e/domain-nav-spike.spec.ts` (tests 1 and 13), `frontend/e2e/domain-prep-links.spec.ts` (`openA`) and
    `frontend/e2e/domain-context.spec.ts`: the button became a link and the section was renamed. The claims are
    unchanged.
  - `frontend/e2e/accessibility.spec.ts`: Domain Home in a Domain, light and dark.
  - `frontend/e2e/responsive.spec.ts`: Domain Home at 390px.
  - `frontend/e2e/performance.spec.ts`: a Domain Home budget.
  - The time and ownership tests build their own Domains (below); `e2e/db.ts` is read-only, so everything is made
    through the API.

Every Domain is built through the API with synthetic names:
- a Databricks-like Domain with a skill and two certifications;
- a Kafka-like one that pins the `kafka` pack, with one certification and a topic in progress;
- an empty Agile-like one;
- an Azure-like one with one skill that has the `adf` pack as its own pin.

These tests come after Task 8, so they are expected to pass when first run. Each ownership assertion is first written
against the wrong owner (the Domain's scope for a preparation's record, and the other way round) and watched to fail,
then corrected. That proves it can catch a record filed under the wrong owner.

- [ ] **Step 1: write the failing tests** in `domain-home.spec.ts`:
  - `the path is in the learner's order, and Change order persists across a reload`;
  - `a certification's diagnostic mock opened from Domain Home is recorded under it` (asserts the session's
    `subject_id` through the API);
  - `the in-progress topic of a certification is under Pick up here, and Resume topic opens it under that certification`
    (asserts the topic's progress through the API, scoped to that preparation);
  - `a preparation's lab run started from Domain Home is recorded under that preparation`: Azure-like Domain. Follow
    the skill's ADF Behaviour Lab link in Study, open the first experiment and commit its Predict stage. Then
    `GET /learning/attempts?subject_id=<skill>` holds an `ab:<skill>:` attempt, and
    `GET /learning/attempts?learning_domain_id=<domain>` holds none;
  - `the Domain's own lab run started from Domain Home is recorded under the Domain`: Kafka-like Domain. Follow the
    Domain's Kafka Lab link (plain, no `prep`) and commit the first experiment's Predict stage. Then
    `GET /learning/attempts?learning_domain_id=<domain>` holds a `kb:d<domain>:` attempt, and the certification's
    `subject_id` scope holds none;
  - `a single-preparation Domain offers that preparation's next action on Domain Home`;
  - `Domain settings opens the Domains screen scrolled to and focused on this Domain's panel`: with three Domains, the
    third's panel is `toBeFocused()` and `toBeInViewport()`, and the address ends `#domain-<id>`;
  - `recording a pass moves You are here to the next certification; correcting it puts the marker back` (asserts
    `GET .../sittings` effective flags);
  - `Back and Forward walk Domain Home → step action → back, and refresh keeps Domain Home`;
  - `an empty Domain shows the set-up checklist`;
  - **Time running out (D20, D22).** A Domain with one certification whose exam format has the shortest time the API
    accepts (1 minute; if the API refuses it, the shortest it accepts, ruled in the ledger), questions imported, and a
    mock started through the API. `page.clock.install()` runs before `page.goto('/')`, so the page's clock can be moved
    while the server's is real:
    - `a mock that runs out while Domain Home is open asks before it is submitted`: `Finish your mock` is shown;
      `page.clock.fastForward` past the limit turns it into `Submit your timed-out mock` with the saved-answer line,
      with no reload; following it opens the runner's panel; `GET /exams/<id>` still says in progress; `Submit saved
      answers` ends with `GET /exams/<id>` completed.
    - `a paper whose time runs out between the click and the runner's load is not submitted without asking`: hold the
      runner's own `GET /exams/<id>` with `page.route` (the revalidation read, the first, passes), click
      `Finish your mock`, fast-forward past the limit, release it. The panel shows; `Not now` returns to Domain Home,
      which now shows `Submit your timed-out mock`; `GET /exams/<id>` still says in progress.
    - `a paper the server has called time on asks first even when the browser's clock shows time left` (`test.slow()`):
      `page.clock.install({ time })` with the browser **ten minutes behind** the real time; start the 1-minute mock,
      then wait, by polling `GET /subjects/{id}/sessions/unfinished`, until the server says `time_up` (about a real
      minute). Domain Home shows `Submit your timed-out mock` (from the server's flag; the browser's clock alone says
      time is left); following it opens the runner's panel, not the questions; `GET /exams/<id>` still says in
      progress; `Submit saved answers` completes it.
  - **Ownership unclear (R7, D21):** `a paper that names no preparation opens as no one's and stays no one's`. A
    certification whose string is `General`, in a Domain, with questions; a drill started by a certification-only
    `POST /exams` (`subject_id` NULL, as older callers did). Domain Home shows it once under `Ownership unclear`,
    naming that certification; `Open…`, then `Open it`, lands on `/exam/<id>` with no `prep`. On the runner: no
    `Which preparation?` and no prompt, and the focus bar names no preparation. Answer one question (the save succeeds)
    and finish: the review opens with `This practice review belongs to no preparation.` and no `prep`.
    `GET /exams/<id>` still has `subject_id: null`, and its answer is stored. **The header is unchanged:** the stored
    `prepbench.selectedContext` is still `d:<domain>` before, during and after, and Home (`/`) still shows that
    Domain's Home.
  - `Proven names each item's owner, and its link opens under that owner`.
- [ ] **Step 2: run them,** from PowerShell with ports checked first:
  `npx playwright test e2e/domain-home.spec.ts --project=chromium`. Expected: PASS, with each ownership assertion seen
  to fail against the wrong owner first. Then run the modified specs.
- [ ] **Step 3: measure.** Add `performance.spec.ts` "Domain Home with three preparations settles within budget":
  - **Fixture:** the Databricks-like Domain, with content for every section, built through the API: a topic in
    progress, a pinned guide, a scenario check answered correctly (demonstrated evidence) and a finished drill
    (Recent). No section is empty, so none is removed.
  - **Regions first:** after `page.goto('/')`, assert that exactly the five regions exist, by role and name
    (`getByRole('region', { name })` for Your path, Pick up here, Study, Proven, Recent). A missing region fails the
    test there, so the wait can never pass on nothing.
  - **Clock:** from `page.goto('/')` until each of those five regions reports `aria-busy="false"` (§4, "Settled"), read
    through `page.waitForFunction` over the five located regions.
  - Count the `/api/v1` requests made in that window.
  - Run it alone twice (`--project=performance --no-deps`) and record both counts and times in the ledger.
  - **Hard ceiling: 2000 ms.** If either run takes longer, stop: no budget is set, and §13 D11 comes back to the
    learner.
  - Otherwise the budget is `min(2 × the slower run, 2000 ms)`, so the test can never pass above 2 s.
- [ ] **Step 4: run the updated browser files and the axe and responsive entries.** Expected: PASS.
- [ ] **Step 5: commit.** `git commit -m "Domain Home: browser tests and a performance budget"`

### Task 10: docs, then the final review and the gate

**Files:**
- Modify: `CLAUDE.md` (the Domain navigation section: "phases 0-3"; order; sittings; the `CASCADED_ON_RESET` rule;
  the unfinished-sessions read, its shared 3-day rule and its ownership outcomes; the runner's `timeUp=ask` guard and
  that every other way into the runner is unchanged; Domain Home's model, loader, archived-member rule, live clock and
  "settled" signal; the test names), `docs/wiki/Domains.md` (Domain Home, order, sittings, and the
  recovery wording, §13 R2), `docs/releases/domains.md` (recovery step).

- [ ] **Step 1: write the docs.**
- [ ] **Step 2: run `npm test -- --run`, `pytest -q` and `npm run typecheck`.** Expected: unchanged results.
- [ ] **Step 3: commit.** `git commit -m "Docs: Domain Home, order and sittings"`
- [ ] **Step 4: final review.** An independent reviewer on the most capable model, `96a340c..HEAD`, with §1-§13 and
  the ledger's rulings. Critical or Important findings get one fix pass, each fix test-first, and the gate restarts.
- [ ] **Step 5: the gate,** on one unchanged final commit:
  - unit (`npm test -- --run`), typecheck, lint (0 errors) and backend (`pytest -q`);
  - the final review clean;
  - **one** full Playwright run from PowerShell with `PREPBENCH_E2E_WORKERS=2` and performance included, reading
    Playwright's own exit code: nothing failed or skipped.

  Any code change restarts the whole gate. Write the report to
  `docs/superpowers/reports/2026-12-17-domain-navigation-phase3.md`, uncommitted.

## 9. Files expected to change (summary)

Backend:
- **New:** `models/exam_sitting.py`, `schemas/exam_sitting.py`, `services/exam_sitting_service.py`,
  `api/v1/exam_sittings.py`.
- **Modified:** `models/__init__.py`, `models/subject.py`, `core/context_triggers.py`, `core/database.py`,
  `core/exceptions.py`, `repositories/settings_repository.py`, `services/subject_service.py`,
  `services/learning_domain_service.py`, `services/home_service.py`, `services/exam_engine.py` and
  `repositories/subject_repository.py` (Task 3b), `schemas/subject.py`,
  `schemas/learning_domain.py`, `schemas/exam.py` (Task 3b), `api/v1/learning_domains.py`, `api/v1/subjects.py`, the
  router registration.
- **Tests:** `test_exam_sittings_db.py`, `test_exam_sittings_api.py`, `test_domain_order.py`,
  `test_unfinished_sessions.py` and `test_exam_detail_clock.py` are new;
  `test_settings_reset.py` and `test_domains_migration.py` are modified, plus any test asserting the delete counts.

Frontend:
- **New:** `services/sittings.ts`, `services/domainHome/{types,model,fixtures,clock}.ts`, `hooks/useDomainHomeData.ts`,
  `hooks/useExpiryTick.ts`, `components/home/domain/*.tsx`, `components/exam/TimeUpConfirm.tsx`, and their tests,
  plus `services/examClock.test.ts`.
- **Modified:** `types/subject.ts`, `types/generated/api.ts`, `services/api.ts` (including
  `getUnfinishedSessions(subjectId)`), `services/examClock.ts` (an optional `nowMs`), `pages/ExamRunnerPage.tsx` (and
  its test; Task 8b), `PrepGate.test.tsx`, `routeContext.test.ts` and `PrepBar.test.tsx` (tests only), `services/subjectDelete.ts`, `components/home/DomainHome.tsx` (and its test),
  `pages/HomePage.tsx` (and `HomePage.phase3.test.tsx`), `pages/DomainsPage.tsx` (and `DomainsPage.test.tsx`),
  `services/prepDestinations.test.ts`.
- **Browser tests:** `domain-home.spec.ts` is new; `domain-nav-spike.spec.ts`, `domain-prep-links.spec.ts`,
  `domain-context.spec.ts`, `accessibility.spec.ts`, `responsive.spec.ts` and `performance.spec.ts` are modified.

Docs: `docs/api/openapi.json`, `CLAUDE.md`, `docs/wiki/Domains.md` and `docs/releases/domains.md`.

## 10. Validation, by layer

| Layer | What proves it |
|---|---|
| Database | Task 1, raw SQL on a file database: the 10 rules, ORM loaded and unloaded, reset, upgrade triggers |
| Backend service and API | Tasks 2, 3 and 3b: routes, 409 race, 422 sets, the sat_on boundary, no update or delete route, readiness and evidence untouched, the move rollback, every unfinished session listed with Home unchanged; ownership recorded, by certification and uncertain, `General` included, with `session_belongs_to` unchanged; `time_up` on the exam detail from the one server clock, the save grace unchanged |
| Migration | Task 3: backup name, verify-or-rollback, idempotency, fresh-install marker, created_at then id order |
| Unit (model) | Tasks 5-6: every rung, You are here, older and second unfinished sessions, the no-duplicate and never-dropped invariant, skill-only Study, archived members, Proven filter and rank, no cross-preparation figure |
| Unit (clock) | Task 4: `remainingSeconds` with a given now, `timedOut`, `nextDeadline` |
| Unit (loader, page) | Tasks 7-8: the exact reads (archived never read), latest answer only, links with the owner, dialogs, the dialog's date maximum, Domain settings focus, `aria-busy`, expiry while open, revalidation on click, the uncertain-session dialog |
| Unit (runner, gate) | Task 8b: the guard asks and submits nothing until confirmed, by the server's `time_up` even with the browser's time left, and after a refused save; confirming sends no kept answer; `Not now`; countdown expiry and every unmarked path unchanged; `/exam/:id` shown in a Domain with no preparation and answered and finished there |
| Browser | Task 9: mock, topic and lab ownership (a preparation's and the Domain's) read back through the API; a mock running out while Domain Home is open and between the click and the runner's load, never submitted without asking, including when only the server has called time; a paper with no preparation opened as no one's, answered and finished with no gate and the header unchanged; order across a reload; sittings; Domain settings focus; Back, Forward and refresh; single and empty Domains; axe light and dark; 390px |
| Performance | Task 9: request count and settle time, with a 2000 ms hard ceiling and budget `min(2 × slower, 2000 ms)` |
| Gate | Task 10 |

## 11. Migration, deletion, reset and rollback testing

- **Upgrade path:**
  - an old install without the column or the table takes `pre-domains-order-v1-*.db` first;
  - the step numbers members, writes its marker and is idempotent;
  - a failure rolls back and a retry backs up again (Task 3);
  - the triggers appear on an existing install (Task 1).
- **Deletion:** preparation delete with the sittings unloaded and loaded; the preview token changes with a new
  sitting; a direct delete is refused (Task 1).
- **Moves:** a move that fails before commit leaves the preparation in its old Domain at its old position, with no
  enrolment archived (Task 3).
- **Reset:** `exam_sittings` is empty after a reset; the markers are kept (Task 1, `test_settings_reset.py`).
- **Rollback:**
  - the recovery procedure is documented (Task 10, §13 R2): stop PrepBench, restore the backup this upgrade took
    (`pre-domains-order-v1-<time>.db`), start the previous release;
  - the previous release ignores the extra column and table, since SQLite tolerates unknown columns and tables. This
    is asserted in Phase 4's rehearsal, not here.

## 12. Review checkpoints

1. After Task 3b: the database design, the sitting constraints, the order migration and the unfinished-sessions read,
   ownership included.
2. After Task 5: next-action and no-duplicate rules, uncertain ownership and the `now` rule.

Task 8b has no checkpoint of its own; the final review (3) is told to read it against §7.3 and R6 first.
3. After Task 10, step 4: the full branch.

Each checkpoint uses an independent reviewer on the most capable model. Critical and Important findings get fixed
test-first before work continues; Minors are ledgered.

## 13. Decisions and risks for the learner's approval

**Risks found by the audit:**
- **R1 Reset.** `delete_all_rows()` would hit the delete guard and fail. Fix: `CASCADED_ON_RESET` (§5.2), as the spec
  intended, with a test.
- **R2 Recovery wording.** The wiki and release note say to restore the **oldest** `pre-domains-*.db`. After Phase 3,
  that would roll back an existing install to before Domains. Fix: the docs say to restore the backup the failed
  upgrade took, by the step it names. Phase 4 rehearses it on a file copy.
- **R3 Tests that change.** Tests that click the Domain Home **buttons** `Open <name>` and `Mock exam, opens <name>`
  change to **links**, because §5.8 makes every action a link. Their claims stay; only the role and wording change.
- **R4 Unfinished sessions (revised).** `/home`'s `resumable` ignores sessions older than 3 days **and** gives only
  the newest per preparation. Built on it, Pick up here would silently drop an older mock, a second mock, and a drill
  left beside a mock, which breaks "never dropped". Revision 2 keeps the ladder exactly as Home behaves (only a
  resumable mock is "Finish your mock") and lists every other unfinished session under Pick up here. That needs the
  read in D18.
- **R5 Skills can own sessions (revision 3).** Nothing stops a question naming a skill, or a drill starting for a skill
  that holds questions. So the read runs for every active preparation (one more request per skill), and Task 3b pins
  the behaviour with a test. Whether a skill *should* be able to hold questions is a separate product question, not
  changed here.
- **R6 Opening a timed-out paper submits it (revised in revision 4).** The runner submits a paper whose clock has run
  out within a second of opening it, and a submitted mock counts toward readiness with whatever was saved. Domain Home
  never relies on its first read for this: the clock is live (§4), a timed session is read again before it opens, and
  the runner asks first when the paper arrives already out of time (§7.3). **Not changed, and a follow-up candidate:**
  Home's own `Continue` on a resumable mock whose time is up still submits on open, because it carries no marker. Phase
  3 leaves Home alone, and a test in Task 8b pins that.
- **R7 One session, two owners (revised in revision 4).** `session_belongs_to` counts a session for a preparation by
  its `subject_id` **or** by an exact certification-string match, so it can count one session for two preparations,
  even one whose `subject_id` names a third. The new read does not use it as is: a real `subject_id` decides alone; a
  NULL one is attributed by its string only when exactly one preparation claims it and it isn't `General`; anything
  else is shown once as `Ownership unclear`, naming the possible preparations (§6, §7.1). `session_belongs_to` itself,
  and so readiness, the review queue and Home's resumable mock, are unchanged: they feed figures beyond Phase 3, and a
  test pins that they still count the shared session for both. Tightening them is a follow-up candidate, not this
  phase.
- **R8 Two clocks (revised in revision 5).** The server's clock is authoritative: `time_up` comes from `session_clock`
  on every read (`GET /exams/{id}`, the unfinished read, Home). Domain Home calls a paper timed out when either the
  server or the browser says so; revalidation never opens as `Continue` a paper the server has called; and the
  runner, with the marker, asks instead of submitting when the server has called time, on load or on a refused save,
  however much time the browser shows. **Still on the browser's clock:** the on-screen countdown reaching zero while
  the learner answers (submitted at zero, the exam's rule) and every unmarked path, as today. If the browser runs
  ahead of the server, a paper can show as timed out a little early on Domain Home; the runner then asks rather than
  submits, and `Not now` keeps the local answers on the device.
- **R9 Ownership is computed, not stored (new in revision 4).** It is decided on each read from today's preparations.
  Deleting or re-stringing one claimant can turn an uncertain session into an attributed one, or the reverse. Nothing
  is written, so nothing goes stale; the page shows the current answer. New duplicates can't arise through the API
  (`SubjectService` refuses them); older data may already hold them, and only `General` sessions arise today.
- **R10 The server's 30-second grace (corrected in revision 6).** `save_answer` accepts any otherwise-valid save that
  **arrives** until 30 s after the deadline; it checks the arrival time only, not when the save left the browser. (The
  constant's comment says it is meant for a save that left as the clock reached zero, but nothing enforces that.)
  `time_up` is true from the deadline itself. **Phase 3's choice:** a marked Domain Home paper stops sending local
  answers once the server reports `time_up`, though the server might still accept them for those 30 s; its panel
  therefore counts what is already on the server, never "saved in time". Unmarked paths may still land a save in
  those 30 s, as today. The grace is unchanged.
- **R11 A paper with no owner on a Domain's pages (new in revision 5).** Opened as no one's, the runner's focus bar
  names nothing (not even the Domain), and the practice runner's `Save and exit` goes to `/practice` with no `prep`,
  where a Domain asks "Which preparation?". Both are honest (nothing claims an owner), and both are today's behaviour
  for any page opened in a Domain with no preparation; neither is changed.
- **R12 `GET /exams/{id}` changes shape (new in revision 5).** Two fields are added to a response the runner, the
  review and the finish call all read. They are additive and generated (rule 10), and nothing existing reads them, so
  only the contract and the generated types move. A test that compares the whole response would need its expected
  keys updated; Task 3b runs the full backend suite and `apiContract.check.ts` through `typecheck`.

**Decisions I made (approve or change):**
- **D3 Archived members (revised; your recommendation).** The header counts active preparations. Archived ones stay in
  Change order (labelled) and in the server's required set. Your path and its empty-state checklist are based on
  active preparations. Archived ones contribute nothing to Study, roadmap counts, Pick up here, Proven or Recent, and
  are never read. A Domain whose members are all archived shows the set-up checklist plus a line naming them, with a
  link to restore one on My Preparations. **Change order (revised in revision 3)** appears when at least one
  preparation is active and the Domain has two or more members in total, archived included. It is hidden when every
  member is archived. In it, archived members can be moved like active ones.
- **D4 Where sittings are recorded.** Only on a certification's step on Domain Home in Phase 3. A standalone
  certification has no screen to record one yet.
- **D5 No unique index on position.** Writers keep 1..n; readers sort deterministically.
- **D6 Open scenarios.** A scenario is unfinished when at least one check is answered in that context and fewer than
  all its checks are answered. The check count comes from the pack's own scenario content. An open attempt row with no
  `completed_at` also counts.
- **D7 Open lab runs and challenges.** A lab run is unfinished when it is the latest run of its track and its
  `retrieve` stage is not completed. A Lakehouse challenge is unfinished while its attempt has no `completed_at`.
- **D8 Gaps and the empty-Study checklist:**
  - **Optional:** a certification reading no guide (the Domain pins none) while a skill here has its own pin: "pin
    that guide to the Domain".
  - **Needed:** a skill with no guide and no roadmap.
  - Both read the same guides-in-effect set as Study and the header: the Domain's pins, then skills' own pins
    (revised; spec §5.8 item 4).
  - **The checklist:** lists PrepBench's built-in guides and says "If none of these is about <Domain>, PrepBench has
    no guide for it yet." This replaces guessing from the Domain's name.
- **D9 Domain settings** is a link to the Domain's panel on `/domains`. There is no new settings page.
- **D10 What Proven shows (kept; your recommendation).** Only items the service labels demonstrated or evidenced,
  ranked by that level, then date. One combined list of five from the Domain and its active preparations, each item
  labelled with its owner, with "All evidence" links scoped per owner.
- **D11 Read model and the ceiling (revised).** No Domain-level backend read model. **2000 ms is the hard ceiling** on
  the measured settle time (every section region `aria-busy="false"`). If either measured run is over it, I stop and
  bring a read-model proposal back to you. The regression budget is `min(2 × slower run, 2000 ms)`.
- **D13 What a step shows.** A certification step shows its questions, mocks sat and its own verdict. No mock score is
  shown on Domain Home.
- **D15 Header counts (revised).** Preparations: the active ones. Guides: the distinct packs in the guides-in-effect
  set (the Domain's pins and active skills' own pins). Roadmaps: the distinct roadmaps with an active enrolment in the
  Domain or an active member.
- **D16 Sitting dates (revised).** The dialog's date-sat field has `max` = the learner's local today, and refuses a
  later date without sending anything. The API accepts `sat_on` up to tomorrow (UTC), only so a learner ahead of UTC
  can record their own today, and refuses the day after. Boundary tests on both sides. Other rules: `valid_until` only
  with a pass and after `sat_on`; note at most 300 characters; a skill gets 400.
- **D17 Where the rules run.** "Effective" is computed by the server. "Current at today's date" is decided by the
  learner's local date in the browser.
- **D18 A read of every unfinished session (new; needs your approval).** `GET /subjects/{id}/sessions/unfinished`:
  read-only, the sessions one preparation may own (a real `subject_id`, or a NULL one by its certification string,
  each marked `recorded`, `certification` or `uncertain`, R7), skills included, no time bound, each flagged `resumable`
  by the same 3-day constant Home uses, and `time_up` by the same wall clock, with `time_allowed_seconds` so the page
  can keep it current (Task 3b). It is not a Domain read model; it lists one preparation's rows, as
  `/subjects/{id}/mocks` does. **If you decline it,** the only honest alternative is to change the acceptance
  criterion to "nothing unfinished in the last 3 days is dropped, and at most one session per preparation", which you
  asked me not to do silently.
- **D19 Moves are atomic.** A move between Domains (leave, then join, with the position) stays in one transaction, as
  `set_track_domain` already commits once. A failure leaves the preparation in its old Domain, at its old position,
  with nothing archived. Rollback test in Task 3.
- **D20 Sessions that can't be continued (revised in revision 4).** "Continue" is shown only for a session that can
  still be answered, decided at the current moment, not at the read: untimed at any age, or timed with time left by
  both clocks (R8). The page moves its own `now` at each deadline and when it regains focus, so a session runs out on
  screen. A timed-out session reads "Time ran out: opening it asks before it submits the <n> answers already saved on the server"
  (plus ", and it counts as a mock" for a mock), with the action **Submit saved answers**. Following any timed
  session's action reads the paper again first; one that ran out meanwhile stays on Domain Home, turns timed out and
  says so; one submitted elsewhere is said so. The ladder's rule 3 says "Submit your timed-out mock" with the same
  line. Domain Home offers no Discard: it writes only order and sittings, and Discard stays on the exam setup screen.
  **Alternative, if you prefer:** list the timed-out session with the same line and no action at all.
- **D21 Unclear ownership is shown, never resolved by order (new in revision 4; audited in revision 5).** No route
  exception is needed: `/exam/:id` is a `global` page, so no gate asks for a preparation and the header is untouched;
  tests now pin that (Task 8b, Task 9). An uncertain session appears once,
  as `Ownership unclear`, naming every possible preparation, and is never a step's action. `Open…` asks first and then
  opens it as no one's: no `prep` in the address, so nothing on the page names an owner, and nothing about the session
  is written (the runner and its review record against the session itself; the review of a session with no
  `subject_id` is shown to anyone, `RecordOwnerCheck`). **Not offered in Phase 3:** choosing an owner. Writing a
  `subject_id` would change readiness and the review queue for the other preparations named, so it is a data repair,
  and such repairs are learner actions with a preview (Phase 7's rule). **Alternative, if you want it now:** an
  "It's <A>'s" action per possible preparation, with a preview of what moves, as its own endpoint and task.
- **D22 The runner's guard is opt-in by address (revised in revision 5).** Only an address carrying `timeUp=ask`
  (written by Domain Home for every timed session) gets the guard: for a paper out of time when it loads, by the
  server's clock or the browser's, and for a save the server refuses once the server has called time. Confirming
  submits only what the server holds; kept answers are never sent. A paper whose on-screen countdown reaches zero while
  it is being answered is submitted at zero, as the exam always has. Every other way into the
  runner is unchanged, as you asked, Home's `Continue` included (R6). An address keeps working when copied or opened
  in a new tab, which a router state would not. **Alternative:** the guard for every way into the runner, which changes
  Home's behaviour and so is outside this phase.
- **Wording.** A failed sitting reads "Not passed". The step's action labels are as in §7.1.

Recommended execution: **native** (as in Phases 1 and 2), with the three checkpoints above. The tasks are tightly
ordered, so the database tasks and the model tasks must each be right before the next starts. Reviews at those points
buy more than one reviewer per task.

## 14. Acceptance criteria

The brief's §§3-5 and the spec's §5.10 (Sittings, Order and Domain Home), each with a test in the tasks above:
- [ ] **Header:** name, description or "No description yet", the three counts (active preparations; guides in
  effect; roadmaps in use), Change order and Domain settings. Following Domain settings scrolls to and focuses that
  Domain's panel.
- [ ] **Archived members:** count nowhere and are never read; they stay in Change order and in the order API's set; an
  all-archived Domain shows the set-up checklist and names them. Change order is shown with at least one active member
  and two or more in total, and hidden when all are archived; archived members can be moved.
- [ ] **Your path:** the Domain roadmap first, then members in the learner's order; one action per step.
- [ ] **Skill actions:** Resume, Start, or Start a roadmap.
- [ ] **The certification ladder,** with the pass rung on top; it takes precedence over the certification's roadmap.
- [ ] **You are here:** on the first certification without a current pass only; never on a skill, never from READY;
  an expired pass returns the step to the path; a failed sitting changes nothing.
- [ ] **Single-preparation Domains** show the action on Domain Home.
- [ ] **Pick up here:** no duplicate with Your path and nothing dropped, including unfinished mocks older than 3 days,
  a second unfinished session, every unfinished mock of a certification with a current pass, and a skill's unfinished
  sessions; a session two members share appears once; every item names its owner and since when; a topic offers
  "Resume topic"; Continue appears only on a session that can still be answered **now** (a session that runs out
  while the page is open turns timed out at its deadline, with no reload); a timed-out one says that opening it asks
  before it submits, with its saved-answer count and, for a mock, that it counts as a mock.
- [ ] **Opening a timed session:** it is read again first; one that ran out meanwhile is not opened and the page says
  so. The runner, opened from Domain Home on a paper already out of time, submits nothing until the learner chooses
  `Submit saved answers`, and `Not now` leaves it unfinished. The server's `time_up` decides, even when the browser's
  clock shows time left, and a save the server refuses as late asks rather than submits. Confirming sends no kept
  answer: only answers the server holds are in the submitted paper. Every other way into the runner behaves as today.
- [ ] **Session ownership:** a real `subject_id` decides alone; a NULL one is attributed by its certification string
  only with exactly one claimant and never for `General`; otherwise it appears once as `Ownership unclear`, naming
  every possible preparation, never as a step's action or under the first member in order, and it opens as no one's
  only after the learner confirms: no `prep`, no "Which preparation?", the header unchanged, and the learner can answer
  and finish while its `subject_id` stays NULL. Readiness, the review queue and Home are unchanged.
- [ ] **Study:** guides in effect (the Domain's pins, then each skill's own pins), chapter reads in the pinned
  version, scenarios, labs, newer version previews, and gaps marked Needed or Optional.
- [ ] **Proven:** the service's levels only, strongest first then newest, owner, date, assessor and link; top five,
  then "All evidence".
- [ ] **Recent:** collapsed; learning events only, never imports.
- [ ] **Thin Domains:** checklists in place of Your path and of Study, saying plainly when PrepBench has no guide.
- [ ] **No combined figure:** no percentage, readiness or mock score across preparations.
- [ ] **Order:** the backfill under `domains_order_v1` after `domains_plans_v1`, with its backup, created_at then id;
  idempotent; join appends; leave clears; a move keeps both Domains ordered and is atomic (a failed move changes
  nothing); `PUT .../order` with a wrong set is 422; the reader fallback.
- [ ] **Sittings:** append-only. No update or delete route; the update and delete triggers; the composite key; the
  unique `supersedes_id`; the insert trigger against self-references and cycles; A → B → C leaves C effective;
  correcting A again is a 409; two simultaneous corrections give one row and one 409; certifications only; the dialog
  never sends a date after the learner's local today, and the API refuses one after tomorrow (UTC).
- [ ] **Deletion:** preparation delete removes the sittings, loaded or unloaded, and the preview counts them; the reset
  empties them; readiness and evidence are untouched.
- [ ] **Ownership:** a mock, topic or lab opened from Domain Home records under its preparation, and the Domain's own
  lab under the Domain, each read back through the API in a browser test; `?prep` and standalone addresses unchanged.
- [ ] **Navigation:** Back, Forward and refresh work; axe is clean in light and dark; no overflow at 390px.
- [ ] **Performance:** with all five section regions first asserted present, Domain Home with three preparations
  settles (each region `aria-busy="false"`) within 2000 ms, the hard ceiling; the regression budget never exceeds it.
- [ ] **The gate:** unit, typecheck, lint, backend, a clean final review and one clean full browser run, performance
  included, all on one unchanged final commit.
