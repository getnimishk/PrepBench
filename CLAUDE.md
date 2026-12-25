# CLAUDE.md — PrepBench

Local-first exam, interview, and system-design prep app. React 19 + TypeScript frontend,
FastAPI + SQLAlchemy + SQLite backend. No account, no telemetry; a network call happens
only if the user configures a cloud AI provider.

## Status

The UI has been rebuilt to match `PrepBench_Unified_Prototype.html` (kept outside the
repo — ask the user for it if you need it) across every screen, verified by rendering the
prototype and the app side by side, not by a registry field or a past claim. A full
accessibility pass (axe, light and dark) and a full 390px layout pass have been run across
every screen and are clean. This work is merged into `main` (PRs #25, #26, #27).

The unified-prototype integration (Phases 1-4, the Phase 4 hardening, the 2026-10-07
stabilization and the Phase 5 contract) is on `feat/prepbench-phase1-4-production-integration`
and is **merged into `main` as PR #75** (merge commit a399f29, 2026-10-07; includes the review fix
f77eabc). Phase 5 (ADF Behaviour Lab) and the learning-attempt scope hardening are merged (PRs #76,
#77; `main` @ 19c335d). Phase 6 (Workspace + Evidence) is merged (PR #78, `main` @ f972878).
Phase 7 (Curriculum & Knowledge Layer) is merged (PR #79, `main` @ 40e9319). Phase 8 (production
readiness and full-system validation) is merged (PR #80, `main` @ f7426d2). The original
foundation roadmap (Phases 1-8) is complete; further work is normal product evolution.

**After Phase 8 (2026-10-09 to 2026-10-10), all merged:** #81 archived-roadmap restore and the
"no guide sections" wording; #82 interview questions scoped to the asking preparation (id routes
take `subject_id`; another preparation's question is a 404, like an unknown id); #83 capabilities
matched by slug, the Interview hub's tracks linked by live slug, and interview-session reads scoped
(a session holding a preparation's question is reachable only as that preparation; shared-only
sessions read anywhere; others get the unknown-session 404, on read, report, finish and take upload);
#84 and #87 `docs/implementation/lakehouse-p1-handoff.md` (briefs, safeguards, a "Common mistakes"
list from real reviews); #85 Station D (Reconciliation Detective, P1-2); #86 interview questions from
lab results (P1-1); #88 AI feedback on acceptance criteria (P1-6, new `LLMTask`, advice only, never
`correct`, nothing stored); #89 Station I (identity and governance, P1-5). **Lakehouse Lab Phase 4 is
complete** (P1-4 was delivered by the role diagnostic). Station I's facts come only from
`docs/research/lakehouse-p1-5-identity-governance-research.md` (revision 2: every fact checked against
an official page on 2026-10-10), held to it by `identityModel.test.ts`; a new fact goes through the
research file first.

**Usage phase (from 2026-10-10).** The prototype is complete; the learner is now using PrepBench.
Fix what real use exposes; new features wait unless asked for (Windows and iOS apps come later). The
learner is learning these subjects through the app, so never ask them to fact-check technical content:
verify claims against official sources, enforce sourcing with tests, leave out what can't be confirmed.
Open, not urgent: the recordings list is unscoped (any preparation lists every take, and a take's title
holds the start of its question's text: a product decision). (Station D's Evidence wording and the
Certification hub's id links were fixed in #90.) Full Playwright runs here use
`PREPBENCH_E2E_WORKERS=3`; close the learner's app first, and run one suite at a time.

**Closed by Domains (phase D part 1, 2026-12-09): a certification had no study guide.** Packs attached only to skills
(D1), so a certification (the Databricks Associate and Professional, CCDAK) had no guide, scenarios or lab: those lived on
a skill. The learner parked six options on 2026-11-02 and then asked for Domains, whose decision 6 replaces D1: a
certification reads the guides its Domain pins (the learner puts it in a Domain on the Domains screen). Nothing is moved
from code.

**Domains (Learning Areas), approved 2026-12-08; phases A to E built (E is the release check).** The learner asked for Domains, a grouping of Tracks
(today's preparations) that is a learning context of its own. `docs/product/learning-areas-scope-and-roadmaps.md` §0 is the frozen
decision register (decisions 1-22). `docs/product/domains-architecture-spec-v1.md` is the approved specification (Gates 2
and 3): schema, migration and recovery, API, tests and phases A-E, one PR each. **Its decision 6 replaces D1:** a guide
(content pack) is pinned by a skill or a Domain; a certification reads only its Domain's pins
(`content_pack_service.effective_pins`, phase C). Each phase started on the learner's go-ahead, and the CLAUDE.md entries
the spec lists (§11) changed in the PR that changed the behaviour. Code uses
`learning_domains` / `learning_domain_id`, because "domain" already means an exam domain.
**Phase A (2026-12-08)** is the schema and the rules, with no screen or API change:
- tables `learning_domains`, `context_pack_pins` (replaces `subject_content_packs`, kept unread for one release) and
  `schema_migrations`;
- `learning_domain_id` on `subjects`, `learning_attempts` and `interview_questions`, with triggers that refuse a row
  holding both a Track and a Domain;
- `app/services/context_resolver.py`: every "no preparation" query means no Track **and** no Domain, through `owned_by`,
  never a hand-written `subject_id IS NULL`.

Startup is `prepare_database()`: an existing install with a data step still to run is backed up to `backups/` next to
the database in use, before `create_all` (no longer at import time) and every migration. Then the pins are copied once,
under the marker `domains_pins_v1`, then the roadmaps under `domains_m3_v1` (after the pins), then the plan sheets under
`domains_plans_v1`. A reset
(`POST /settings/reset-app`) keeps `schema_migrations`, or the next startup would redo the steps and refuse to start.
**Phase B part 1 (2026-12-08, PR #127): a roadmap is one definition, and progress is each preparation's own** (spec §12.1):
- `roadmap_associations` say where a roadmap is available. `roadmap_enrolments` hold a context's progress and schedule;
  an enrolment with `archived_at` set is stopped, and Restore brings it back. `topic_progress` holds one row per
  (enrolment, topic), and `section_reads` one per (enrolment, section).
- The old progress, schedule, owner and archive columns on `roadmaps`, `roadmap_topics` and `topic_guide_sections` are
  kept for one release and never read or written. A test or check that reads them reads stale data.
- A learner section can be private to one enrolment (`enrolment_id`) until shared. Demonstrations belong to an
  enrolment and keep the criterion they were graded against (`criterion_text`, `criterion_revision`).
- Progress routes are `/roadmaps/{id}/enrolments/{eid}/...`, always with the asking preparation (`subject_id`).
  Another preparation's enrolment is a 404. Update payloads refuse unknown fields, so progress sent to the old
  topic route is a 422.
- Every frontend call that touches progress takes `subjectId: number | null` as a required argument. A roadmap the
  picked preparation hasn't started is read-only, with `RoadmapOwnerNotice` offering Start here, Restore, or Link and start.
- Importing in a preparation starts the roadmap there. Importing in none creates a definition, and a workbook with
  progress or a schedule is then a 422.
- Deleting a preparation reads `GET /subjects/{id}/delete-preview` (counts, `preview_token`). The confirmation lists
  them and offers Archive instead. `DELETE` sends the token back; if anything changed since, it is a 409 and nothing is
  deleted.

**Phase B part 2 (2026-12-09): shared edits, retire and restore, plan sheets** (spec §12.2):
- Every shared edit (roadmap, plan, phase, topic, shared section) sends the `revision` it was based on; a stale one is a
  409 that changes nothing, and the screen offers to reload. Each is logged in `curriculum_changes` with its context
  (`services/curriculum_log.py`). With two or more preparations in `used_by`, the plan and section editors ask first,
  naming them (`SharedEditConfirm`).
- Retire (`retired_at`) keeps everything and makes a roadmap or topic read-only (409 on writes). Retired topics leave
  progress, schedules, Home, notifications, planned hours and `roadmapNext`; the client takes them out of every roadmap
  it reads (`withRetiredApart`), never a per-screen filter. Restore brings everything back.
- Deleting a roadmap, phase or topic reads its `delete-preview` (each preparation's losses). With work anywhere, the
  `DELETE` needs `confirm_name`, the exact name, or it is a 409; the dialog offers Retire instead.
- A plan sheet belongs to one enrolment (`roadmap_resources.enrolment_id`, enforced by triggers) and only its
  preparation sees it. Imported with no preparation, plan sheets become reference sheets.

**Phase C (2026-12-09): packs per context, chapter marks, version preview** (spec §12.3). The code follows decision 6
now; from phase D part 1 a learner can put a preparation in a Domain and pin its guides there.
- One rule gives the packs a context reads: `content_pack_service.effective_pins` (a skill's own pin, else its Domain's;
  a certification only its Domain's; no context none). A preparation's `content_packs` are its effective packs, each with
  `source`, `origin`, `domain_name` and `domain_version`, so capabilities, guides, scenarios, labs and the roadmap's
  chapter links all read them. Never read `context_pack_pins` by hand for "what does this preparation read".
- Domains pin packs (`/learning-domains/{id}/content-packs`); `GET /contexts/pack-followers` lists who moves with a
  Domain's upgrade and who keeps an own pin. A certification attaching a pack is a 400.
- Every pack upgrade asks first (`PackVersionDialog`), with a read-only preview (`?preview=<n>` on a guide or chapter:
  nothing recorded, no mark, no practice links).
- "Mark read here" on a chapter writes `chapter_reads`, per preparation and pack version: activity, never evidence,
  never a topic's status. Deleting a preparation lists and deletes its marks.

**Phase D part 1 (2026-12-09): the Domains screen** (spec §12.4). `/domains` (from My Preparations) creates, renames and
deletes Domains, puts preparations in them and pins their guides, through `/learning-domains` and
`PUT /subjects/{id}/learning-domain` (`learning_domain_service.py`). A Domain's name is never a live Domain's or a
preparation's. Leaving a Domain archives the roadmaps the preparation had only through it (Start here restores the same
enrolment). Deleting reads `delete-preview`: with history of its own (enrolment, attempt, Say-it answer, chapter mark,
change-log row) it becomes a read-only tombstone under "Deleted Domains", otherwise it is removed; its preparations
become standalone with their history either way.

**Phase D part 2 (2026-12-10): a Domain is a context of its own** (spec §12.5). The header picker lists Domains and
the standalone preparations (since Domain navigation phase 1, below, never a preparation inside a Domain); the choice
is stored as `prepbench.selectedContext` (`t:<id>` / `d:<id>`).
- `usePreparation()`: `selected` / `selectedId` are the **active preparation** -- the header's standalone one, or the
  one the address opens inside the header's Domain (`?prep=<id>`) -- and null when none is open. A screen that works in
  either context reads `active` (name, kind, guides) and `scope` (a Track's id, `{kind: 'domain', id}`, or null) and
  sends it through `services/scope.ts` (`scopeParams`: `subject_id` or `learning_domain_id`, never both). Never read
  `selected` for "the context" on such a screen.
- A Domain's work is its own rows (`learning_domain_id`): scenario attempts `d<id>:...` (a Track's `s<id>:...`), lab runs
  `ab:d<id>:` / `kb:d<id>:` / `dbl:d<id>:`, Say-it answers, chapter marks. Id patterns are `(d?\d+)` anchored on their own
  prefix, so `dbl:` is never a Domain. A Domain never sees its Tracks' rows, nor they its; a tombstone's rows are
  readable and every write to it is a 409.
- A roadmap is a Domain's own by `status_here` (`associated_subject_ids` lists Tracks only): `roadmapOwner`,
  `chooseRoadmap`. A Track counts one its Domain gives it (`inherited`) as its own. `POST /roadmaps` and the import
  take `learning_domain_id`.
- Domain Home (`components/home/DomainHome.tsx`; laid out again in Domain navigation phase 3, below): its roadmaps, guides, practice, and each preparation as itself. No
  percentage and no readiness across preparations, ever. Domain capabilities (`getDomainCapabilities`) never include a
  certification. `/say-it` lists the Domain's saved answers; Insights and Agile Metrics are disabled in a Domain.
  Joining a Domain moves nothing (decisions 2, 6, 12; the learner confirmed this on 2026-12-10). Instead a certification's card
  on Domain Home shows its question and mock counts and its own practice: Question bank, Mock exam (only with questions
  loaded and an exam profile) and Agile Metrics, each by the sidebar's `isNavKeySupported` rule for that certification. Each button opens
  the screen for that certification inside the Domain (`?prep=<id>`; the header stays the Domain, since Domain navigation
  phase 1); none of it becomes the Domain's.
- Workspace and Evidence show a Domain only its own rows, with a read-only Deleted Domains group.
- Tests mocking `usePreparation` wrap the mock in `withActive()` (`src/test/activeContext.ts`), which derives `active`,
  `scope` and capabilities from `selected`.

**Phase E (2026-12-10): the release check** (spec §12.6). No feature and no schema change.
- `test_phase8_isolation_matrix.py` has the full Domain dimension through the API: the two ADF Tracks, Domain A (live),
  a certification inside it, Domain B (a tombstone) and no context, over attempts, interview questions, Workspace,
  Evidence, roadmaps, guides, section and chapter reads and pins. Roadmap titles and shared sections carry a
  definition marker (a Domain's roadmap is meant to be available to its Tracks); work never crosses.
- `scripts/upgrade_check.py` also calls the Domains list and every preparation's roadmaps, Workspace and Evidence on the
  upgraded copy. Rehearse on a **file copy** of the `.db` and `-wal`, never the learner's file: the script takes the
  copy's path as its argument, and refuses to run with no path or with one inside a git checkout; its checks are in
  `upgrade_check_rules.py` (tested in `test_upgrade_check_script.py`), the app's log is counted, never printed (it can
  name a preparation), a failure is printed by its kind alone (`failure_line`), and its temporary folder is removed even on failure. Since Domain navigation
  phase 4 it also prints each Domain's order before and after the upgrade (numbered, no names), checks that every
  record's owner is unchanged, and moves and deletes Domains on the copy. `scripts/rehearsal/` makes the file copy
  (`snapshot.py`), the baseline (`baseline.py`) and the recovery rehearsal (`recovery.py`, real starts through
  `start_once.py`); none writes to, or opens with SQLite, a path inside a git checkout (the snapshot reads the
  learner's files as bytes only).
- The backup taken before the data steps is `backups/pre-<first pending step>-<time>.db`: an install upgrading from before
  Domains gets `pre-domains-pins-v1-...`, one upgrading to Domain navigation phase 3 gets `pre-domains-order-v1-...`.
  Recovery restores the **first** backup **the upgrade being undone took** (named by its first step) in the current
  attempt, never a later retry's (a failed step is logged and the remaining steps still run before startup refuses,
  so a retry's backup can hold that start's changes, as can an interrupted start's) and never another step's (an older one undoes every upgrade since); with the first one unclear,
  stop rather than guess. Then it starts the previous release (`docs/wiki/Domains.md`, `docs/releases/domains.md`;
  the learner's decision, 2026-12-18).
- The legacy columns and `subject_content_packs` stay, unread, until a later clean-up release (spec §4.1, principle 5).

**Domain navigation (phases 0-4, 2026-12-11 to 19).** Spec: `docs/superpowers/specs/2026-12-11-domain-navigation-and-home-design.md`.
**Phases 0-4 are merged into `main` as PR #135** (merge commit f7b88a0, 2026-12-20; one PR, at the learner's choice).
Phase 1 was signed off on 2026-12-16. Phase 2 (2026-12-16; decisions D1-D8, recorded in its plan, which was never committed: the repo holds only the
phase 3 plan, `docs/superpowers/plans/2026-12-17-domain-navigation-phase3.md`) adds the `owned` pages, one link rule for every page, Search's owner and the focus bar.
The header is where the learner works (a Domain or a standalone preparation); the address is the page, and inside a
Domain it names the open preparation as `?prep=<id>`. One resolver (`context/resolvePreparation.ts`) decides both
together, so a refresh, Back, a copied link or a new tab opens the same page for the same preparation.
- A header pick opens the picked context's Home and drops `?prep`. Back returns to the old address, where a page for a
  preparation elsewhere asks before reopening it ("This page is for A, in D"); Back never changes the header.
- Every route is classified in `services/routeContext.ts` (`preparation | unowned | domain | owned | global`, and whether
  the preparation switcher may keep it); its test fails on any `App.tsx` route left out, and on a page that reads the
  active preparation while classified as needing none. Classify every new route there.
- An `owned` page shows one preparation's record (the overview `/subjects/:id`, a mock review `/exam-review/:id`; phase 2).
  An address naming another preparation asks, as anywhere; then `components/common/RecordOwnerCheck.tsx` compares the
  record's owner with the active preparation and shows the record only to its owner. Otherwise it names the owner, with
  "Open it there" (`openPreparation`). A mock review mounts nothing (and marks nothing reviewed) until the check passes.
  The Question Bank uses the same check, `inline`, for a linked question (`?question=<id>`) of another preparation.
- One gate (`components/common/PrepGate.tsx`, in both layouts) decides what a page shows while the address is checked,
  for an unknown or elsewhere preparation, and for a page that needs a preparation with none open ("Which
  preparation?" in a Domain, in the learner's order; the focus-area list otherwise). An address naming an archived
  preparation says it is archived (`archivedPrep`, from a read that includes archived ones; `PrepStateNotice` adds a
  link to My Preparations), never "unknown". Pages don't render their own pickers for this. A `global`
  page is shown even when the address's preparation is unknown or elsewhere, so archiving it there never swaps the page out.
- "All contexts at a glance" is a choice, stored as `none`: an address naming a preparation then asks. Only a profile
  where nothing was ever chosen, or whose choice no longer exists, takes its header from an address.
- One rule writes a link that names a preparation: `hrefForPreparation(header, to, id)` (`services/prepLinks.ts`). The
  standalone header's own preparation keeps a plain address; any other carries `?prep=<id>`. `openPreparation`,
  `usePrepLink()(to, id)` and the provider's `?subject=` rewrite all use it. Links from a preparation's pages go through
  `usePrepLink()` (adds `?prep` inside a Domain, nothing for a standalone preparation). A link about another named
  preparation passes its id: a notification's `subject_id`, a Search question result's `subject_id`, the overview's own
  id, a daily goal's. `null` is for a Domain's own. **Every internal link uses it**, for every route need (the
  learner's rule, 2026-12-12, extended to every page in phase 2). The exceptions are "Home" (`/`) and the test's
  `EXEMPT` files: the Domain's own pages, where no preparation is open, and a role page, which is about none. Without `?prep`, a `domain` or `global`
  page opens as the Domain's and the next page's work is recorded under it, and a `preparation` page asks "Which
  preparation?". `services/prepDestinations.test.ts` checks this from the route table. It reads a link's whole target
  over lines, every ternary arm, a `const` it names in the same file and the overview's `open(…)`; its `PLAIN` list holds
  the plain-on-purpose ones (just created or deleted the open preparation). It can't see targets built in `.ts` helpers
  or held in data: `e2e/domain-prep-links.spec.ts` and `domain-prep-flows.spec.ts` follow the rendered links and check
  through the API whose record the work becomes; `preparation-home-walk.spec.ts` follows every link and button on
  Preparation Home and checks only where each lands (`?prep` kept, nothing asks which preparation).
- No internal link writes `?subject=` (`services/noSubjectLinks.test.ts`). The provider still reads it from an old
  bookmark and rewrites it to `?prep=` (decision D4, until a later release).
- Search's question results carry `subject_id`: ownership only, so the link can name the preparation. Which questions
  are found is unchanged (phase 2, D8; `test_a_question_result_names_its_own_preparation`).
  `openPreparation(id, path)` is the one way to open a preparation, and never changes the header (spec decision 9: a
  cross-Domain Switch to takes two clicks, the second on the prompt); `selectContext` is called only by the header picker
  and the focus-area list (`selectContextCallers.test.ts`).
- A focus page (`FocusLayout`, not `bare`: the exam runner, the system design answer, a recording) shows `<PrepBar plain />`:
  Domain, preparation and page as text, with nothing to click.
- The picker and the focus-area list pass `domainsRead ? domains : null` to `headerEntries`, as the resolver does, so
  with the Domains unread a preparation inside one is never offered alone.
- The sidebar follows the active preparation; in a Domain with none open, a page one preparation has opens it, several
  ask, none disables it. While the address is checked it names no preparation.
- E2E: `pickContext(page, name)` picks and asserts the landing on Home; `openIn(page, name, path)` picks, then opens
  `path` (with `?prep=` written in for a preparation inside a Domain). Never a helper that restores the previous page. Both
  return once the page has its data (`waitForApiIdle`, which every test's `page` can use): a click aimed at a page that is
  still loading can land on nothing when the content moves.

**Domain navigation phase 3 (2026-12-17 to 18): Domain Home, the order of a Domain's preparations, exam sittings.** Plan
`docs/superpowers/plans/2026-12-17-domain-navigation-phase3.md` (revision 6); merged with phase 4 in PR #135.
- **Order.** `subjects.learning_domain_position` (1..n, null exactly without a Domain) is the learner's order; joining
  puts a preparation last, leaving clears it, and `PUT /learning-domains/{id}/order` takes every member once (archived
  included) or is a 422; a membership change between the screen's read and the save is a 409 (`ORDER_CHANGED`), and the
  membership is checked again inside the write. Readers sort by position (ties, and any member without one, by `created_at`, then id). The data
  step `domains_order_v1` numbers existing members by `created_at`, then id, after `domains_plans_v1`.
- **Exam sittings** (`exam_sittings`, `/subjects/{id}/sittings`, list and record only): a certification's real exam,
  passed or not, with `valid_until` only on a pass. Append-only in the database: never updated, never deleted while
  its preparation exists (the only delete is the preparation's own `ON DELETE CASCADE`), a mistake is fixed by a
  correction naming the entry (`supersedes_id`, once per entry, same preparation; a second is a 409). `sat_on` may not
  be after tomorrow UTC (the dialog's `max` is the learner's own today). A trigger keeps sittings on certifications: a
  preparation holding sittings can't stop being one. Sittings never feed readiness or evidence.
  `Subject` has no relationship to them on purpose. A reset empties them through `CASCADED_ON_RESET`
  (`settings_repository.py`): a table its own delete trigger guards is emptied by its parent's cascade, never by a row
  delete; add any such table there.
- **Unfinished sessions:** `GET /subjects/{id}/sessions/unfinished` lists every unfinished paper a preparation may own,
  with no age limit, so Pick up here drops none. Home's `resumable` keeps the shared `RESUMABLE_WITHIN_DAYS = 3` rule
  and its newest-only choice; the read marks the rows inside that window (`resumable`). Ownership: `recorded` (the row's own
  `subject_id`), `certification` (no `subject_id`, and exactly one preparation, archived included, claims its string,
  which isn't `General`), else `uncertain`, listed for each claimant. `session_belongs_to` (readiness, review, Home) is
  unchanged. A session with no recorded start is listed (`started_at` null), never resumable and never timed out.
  `session_clock` in `exam_engine.py` is the one server clock: `time_up` on the exam detail, the read and
  Home all come from it; the save grace is unchanged.
- **The runner's time-up guard:** a link from Domain Home, and Home's own Continue on a timed paper (`resumeTo` in
  `services/recommendation.ts`), carry `?timeUp=ask`. With it, a timed paper that is out
  of time when it loads, or whose refused save the server confirms is out of time, shows `TimeUpConfirm` (no question,
  no countdown, nothing kept on this device sent until the learner submits) and finishes only by **Submit saved answers**. A pick
  the server refused is named as unsaved, never counted among answers kept on this device. Every other way into the runner is unchanged. The runner
  needs no preparation (`/exam/:id` is `global`): a paper naming none opens as no one's, the header unchanged.
- **Answers only this device holds (2026-12-22, redesigned 2026-12-23; `services/examOutbox.ts`):** there is one waiting entry per
  question, and it is the newest pick. It is written to the device when the pick is made, before it is sent (`holdAnswer`), and
  leaves only when the server has taken or refused it, the paper goes in without it, or the learner removes it (asked first). One
  exception: if the server refuses a pick with time left, the older one a save had failed on goes back as the entry (`olderRef`).
  - **Every send reads the entry when its turn comes** (`heldAnswer` inside `inTurn`), never a copy taken earlier. If the entry has gone,
    nothing is sent; a failed save whose entry has gone doesn't come back. Apart from `olderRef`, never keep a second copy of the waiting
    answers in the page. Storage is changed one question at a time, because another tab may be on the same paper. Where the browser
    refuses storage, the tab's memory holds the entry and the page says so.
  - **One send queue per paper in each tab** (`inTurn`, at module level): a visit that was left and the one opened after it share it, so
    neither overtakes the other. A page that was left never submits the paper or starts a retry (`watchVisit`, checked right before
    `finishExam`); its saves may still run, sending only the newest entries.
  - **A submit** sends everything on the device first, another tab's and picks made meanwhile too, and never closes the paper while the
    server hasn't answered for one (`unsent > 0`), except under the 36-second rule. The question on screen is saved by itself only if its
    pick is untried or was refused here (`needsSaving`), so an idle tab can't blank another tab's answer. The clock and its retries fire
    once and give way to a submit under way, so a learner's submit that doesn't go through hands back to `handleTimeUp` if the time is
    up (`stopFinishing`).
  - **The 36-second rule:** a 5xx is no verdict, so the answer keeps waiting. Only when a try begun `GIVE_UP_AFTER_MS` (35 s) or more
    after the deadline, past the server's 30 s grace, still fails does the paper go in without it: in practice about 36 s after time ran
    out (later when the errors are slow, and on the time-up panel only when the learner submits), and that answer isn't scored but is
    listed. It is a time, never a count of tries: clicks make tries. The time limit and its 30 s grace are the server's and unchanged. A
    stopped server reaches the page as the proxy's bare 502, which `isUnreachable` counts as no answer, so the paper waits; a test that
    only aborts requests in the browser doesn't cover that.
  - **"Answers not in the score"** (`exam:<id>:unrecorded`, shown on the time-up dialog, the review and a submitted paper) holds refused
    and given-up picks. A listed pick goes only when the learner picks another answer (clearing it doesn't count), the server takes that
    very pick later, or the learner removes it; an older one never replaces it. What is missing is read from the server's own copy
    (`unrecordedIn`), never from the refusal alone.
  - **Known limitation, one paper in two tabs:** the tabs share the entries, but each has its own queue, and moving between questions
    saves what that tab shows. The last save wins.
  - **After any change to how answers are saved,** run the random sittings over a wider range than the default 1-60, for example
    `EXAM_RANDOM_SEEDS=1000-1600` with `ExamRunnerPage.random.test.tsx`: seed 1006 found a real fault that 1-200 had missed.
- **Domain Home** (`components/home/domain/`): `buildDomainHome(input, today, now)` in `services/domainHome/model.ts`
  is pure; `hooks/useDomainHomeData.ts` composes the reads that already exist, each part `undefined` while loading
  and `'failed'` on failure, so one failure marks only its own part unknown; an archived member is named, never read.
  Sections: Your path (one step per member in order; a certification's ladder, first rule wins; **You are here** on
  the first certification without a current pass), Pick up here (everything else unfinished: every key is a step's
  action or here, never both, never dropped), Study (guides in effect; a skill's own pin links its lab as that skill),
  Proven (from `GET /evidence`, never re-derived) and Recent (collapsed). Still no percentage or readiness across
  preparations. The clock is live (`useExpiryTick`): a timed paper turns timed out at its deadline with no reload, and a
  click on a timed session's link reads the paper again first (`SessionAction`). Each section region carries
  `aria-busy` until its reads settle ("settled", §4); `e2e/performance.spec.ts` holds that to 1750 ms.
- **Phase 4 (2026-12-19; merged in PR #135), the release check:** rehearsed on a file copy of the learner's database
  (`docs/superpowers/reports/2026-12-19-domain-migration-rehearsal.md`): no Domain's order changes, no record's owner
  changes, and the documented recovery restores the pre-upgrade database (an identical SQL dump).
- Tests: `test_exam_sittings_db.py`, `test_exam_sittings_api.py`, `test_domain_order.py`, `test_unfinished_sessions.py`,
  `test_exam_detail_clock.py`; `services/domainHome/*.test.ts`, `components/home/domain/*.test.tsx`,
  `ExamRunnerPage.test.tsx` (the guard); `e2e/domain-home.spec.ts` checks every record a click makes under its owner
  through the API. The mock kit for Domain Home's reads is `src/test/domainHomeApi.ts`.

**The learning journey (roadmap → topic → guide → practice → demonstration), 2026-10-28.** One rule names
the next topic everywhere -- Home (skill tracks), the roadmap panel and phase rows, a finished topic's
"Next:", the Study Library and the chapter's topic strip: `services/roadmapNext.ts` (in progress first,
else the first open topic after the most recent completion, wrapping; never a copy of the rule). A skill
track's Home is led by its roadmap, never by mocks (rule 12). Finished practice (scenario checks, lab
stages; evidence items carry `correct`) changes a topic's recommended next step and names each miss, but
never its status: only a demonstration completes a topic. A finished ADF lab run's explanation is
read-only. Topic prerequisites are not recorded anywhere, so none are shown -- adding them is a data decision.

**The Apache Kafka study guide (pack `kafka`, v1, 2026-10-28).** 21 chapters covering all 45 topics of the
learner's Apache Kafka Mastery Roadmap (every topic Full), with hands-on steps for the learner's own Kafka 4.3 KRaft
install on Windows, written against the 4.3 docs. Every fact traces to `docs/research/kafka-documentation-notes.md`
(Apache Kafka 4.3 and named Confluent pages, plus the 4.3 source where the docs are silent); §20 there records where the
learner's ChatGPT-era notes and images disagree with the docs, and the guide follows the docs. Chapters are written
as Markdown in `backend/app/content/packs/kafka/src/` and built into the newest `v<N>.json` by
`backend/scripts/build_content_pack.py`; edit the sources and rebuild, never the JSON (`tests/test_kafka_pack.py` fails if they differ, a table isn't last in
its section, a section is cited that the notes lack, or a 4.3-deprecated tool option appears). The guide was written
for a **separate "Kafka" skill**, when packs attached only to skills (D1); CCDAK stays the certification. Since Domains
(decision 6), CCDAK can read it too, by sharing a Domain that pins the pack: that grouping is the learner's action.
Moving the Kafka roadmap from CCDAK to that skill is a learner action (Roadmaps: unlink, then
assign), never done from code. **v2 (2026-10-28) adds 18 written scenarios** in four levels, in ADF's format (check,
case, debrief, a lens and a Say-it question per role), one JSON file each under `src/scenarios/`; chapters' practice
links are built from the scenarios, and scenario facts trace to the same notes. **v1 (the guide alone, PR #109) is
published and never changes** (pinned by fingerprint); the learner upgrades to v2 in the app.
**v3 (2026-12-10) is the learner's own topic-by-topic draft**, copied word for word from their prototype
(`prototypes/domains-v2/scripts/kafka_v3_guide.py`, and chapter 8 from `kafka_ch8_override.py`) at their request; they
are writing it themselves. It is 7 topic chapters with new ids (event streaming fundamentals to hot partitions), then
chapter 8, their rewrite of v2's `delivery` chapter (same id, 26 sections), 9 figures (5 new SVGs and a JPG), no Roadmap alignment
blocks apart from chapter 8's, 3 **planned** scenarios (listed, not openable: the drafts have only checks; two written Phase 1 ones were added on 2026-12-25) and the 2 diagnostic questions whose
topics it covers. `src/` now holds v3's sources (v2's are in git history); **v2 is published and never changes**
(pinned by fingerprint, as v1), and `test_kafka_pack.py` keeps v2's roadmap, scenario and cross-reference checks on
the v2 file. A preparation on v3 loses v2's other chapters' links (the Kafka Lab's, and the roadmap's for every topic but 12
and 15, which chapter 8's alignment names), written scenarios and
the Say-it interview questions they give; upgrading is the learner's action in the app, nothing is attached from code.
v3's text was not checked against the Kafka notes in that PR. Two changes to it: chapter 8's `--consumer-property`
became `--command-property` (the learner's choice; deprecated in 4.3, notes §21), and chapter 5's console-producer
example double-quotes its input so PowerShell sends real tabs, dropping two broken separator arguments (both default
to a tab, notes §21; a review finding on #134). Chapter 5's console examples still use
`--property`, which the notes (§21) also record as deprecated in 4.3; the pack test doesn't list it. From 2026-12-25 the learner revises v3 chapter by chapter with review: chapters 1-6 are done, and changed facts are checked
against the 4.3 docs or the notes, and v3 is edited in place while it is their draft. Chapter 5, `first-cluster` (Local Install & First Cluster), was added the same day, so `delivery` is chapter 9 now and the chapter numbers above are from before it. `chapter_groups` in `src/pack.json` holds their phases (Phase 1 ·
Introduction, chapters 1-5; Phase 2 · Core Foundations, 6-8); the guide page and the Study Library show them through
`services/chapterGroups.ts`, a chapter in no group comes under "More chapters", and a pack with no groups is one list. Both draw them with `components/guide/GuidePhases.tsx`, each phase in its own panel. **The guide is for reading and practice lives in the Learning Lab** (the learner's rule, 2026-12-25): the guide page and Study Library list no practice; only a chapter links to its own. Scenarios are on `/scenarios`; experiments and the hands-on labs (`src/labs/*.md`, pack field `labs`, page `/lab/kafka/hands-on/:labId`; the learner runs them, nothing is recorded; a section headed `Answers` or `…: What you should see` stays closed until opened) are on `/lab/kafka`, each with its phase and chapter. Pack field `experiments` says which chapter of a version is enough for an experiment; `services/guidePractice.ts` is the one rule, and never links an experiment to a chapter the version lacks. The Kafka Lab's facts and quotes were written from v2 (`KAFKA_LAB.writtenFrom`): a fact's label is shown with its chapter number in the version being read, or as "version 2, chapter N" when that version doesn't teach it (`factLabel`). **Learning Lab entries belong to a subject** (2026-12-25): the rail (`subjectLab` in `navigation.ts`) and `/lab` show only the labs of the chosen context, all of them with nothing chosen; Agile Metrics is PSM I's alone (slug `psm-i`), so having another lab no longer opens it. Phase 1's practice uses only chapters 1-5 (tested): labs Predict the Lag and Share the Work (expected results not yet checked on a real cluster), the Groups experiment, and scenarios 1 and 2 (written; 3-5 are planned). The chapter page now draws `###` subheadings, `>` quotes, *italic*
(guide chapters only, `Explanation guide`) and bold and code in table cells, which v3 is written with.
**3D figures in guides (2026-12-25)**, `docs/implementation/STUDY-GUIDE-3D-SCENES.md`: a ```scene fence (JSON) in a chapter's
Markdown holds every word and fact of an interactive figure, checked by `app/content/scenes.py` when the pack is built; a
layout in `components/guide/scene/layouts/` only draws it, with **no visible text and no facts of its own**. Three.js (0.170.0,
pinned) loads only when a figure is shown in 3D; a phone, or a browser without 3D, gets the flat image. Kafka v3's chapter 2 has one (the main parts), and chapter 4 opens the same cluster up (metadata log, ISR, heartbeats, offsets, a failover); add no more to either. The chapter shows only a card; the figure has its own page (`GuideFigurePage`), never inside the chapter text.
**The CCDAK question bank (2026-10-29)** is `backend/app/content/question_banks/ccdak/`: a JSON file the learner imports on
the Question Bank screen (`certification: "CCDAK"`, matched exactly), built from one source file per exam section by
`backend/scripts/build_question_bank.py`; edit the sources and rebuild, never the JSON. It follows Confluent's April 2025
exam guide: six sections by weight, 300 choice questions (69 / 84 / 36 / 45 / 24 / 42), plus 12 matching and ordering (below): Fundamentals and Application Development
in #113, Streams, Connect, Testing and Observability in the second PR, with `ccdak_question_bank_sections-3-6.json` (a
`parts` entry in `src/bank.json`) for a learner who imported the first 153, since the import warns about duplicates but
adds them. Every question cites `docs/research/ccdak-exam-research.md` (sections 9-16, Streams to metrics, were read from the
4.3 docs' own source files in apache/kafka, after a page summary got a default wrong) or the Kafka notes, and
`tests/test_ccdak_question_bank.py` holds it to the import validator (no errors or warnings), four or more options, its
sources, the section counts, the part files, an even spread of right-answer positions, the right answer the longest option
in at most 30% overall and 40% of any section, and no out-of-scope topic (ksqlDB, RBAC, CFK, ZooKeeper). Confluent
publishes no question count or pass mark; the bank never claims one. Importing it is the learner's action; nothing is loaded from code.
**Matching and build-list questions (2026-10-30):** the exam guide names four item formats, and PrepBench now has all four.
`QuestionType` gains `ordering` (build list) and `matching`, and `question_options` gains `match_target`, a matching
item's pair (an idempotent ALTER step). An answer is still `selected_option_ids`:
- **ordering:** every option id, in the learner's order; right in the stored order (`order_index`).
- **matching:** one entry per option in the stored order, each the id of the option whose target was paired with it, 0
  while unpaired.

One rule grades both, `services/answer_grading.py`, used by the exam engine and the review check (and mirrored in
`frontend/src/services/questionFormats.ts`). An incomplete answer is ungraded, never wrong. The screen shuffles the
items and targets the same way every time, and never into the answer; moving is by buttons, not dragging, so a keyboard
can do everything (`components/exam/StructuredAnswer.tsx`, in the exam runner, practice reveal, exam review, the
Review check, the Question Bank's detail and editor). The bank builder takes `"type": "ordering"` with `items` or
`"type": "matching"` with `pairs`.

The CCDAK bank adds one matching and one ordering question per section: 312 in all (71 / 86 / 38 / 47 / 26 / 44), with
`ccdak_question_bank_formats.json` (a `{"types": [...]}` part) for a learner who imported the 300. Section parts hold
only the choice questions, so they stay as published. The Databricks exams are multiple-choice only (notes §1.2, §1.3).
**The Kafka Lab (2026-10-28)** is `docs/implementation/KAFKA-LAB-CONTRACT.md`: six beginner experiments at `/lab/kafka`
(log, keys, groups, commits, replication, failures with modes poison and retries) on the ADF lab's runner, made
lab-neutral by a `LabSpec` (`services/adfLab/lab.ts`; Kafka's in `services/kafkaLab/lab.ts`). Its attempts are `kb:` /
`kafka.lab.` / `kafka-lab=`; **the ADF lab's ids, routes and titles are unchanged** (pinned in `kafkaLab/lab.test.ts`).
Any preparation with the `kafka` pack gets `learningLab` from the registry's status. Models are pure, graded only from
their own runs, and draw a picture of the cluster (`LabPicture`); every `fact` coupling names its guide chapter and every
Retrieve quote is checked word for word against the pack. Evidence and Workspace show its runs as lab runs with
`ref.lab = "kafka"`; ADF items are unchanged. Scope is six; changing it is a product decision.

**Databricks (2026-10-29).** `docs/research/databricks-documentation-notes.md` is the source of fact for
all Databricks material, as the Kafka notes are for Kafka: docs.databricks.com, Azure Databricks on Microsoft Learn, the
Delta protocol and Apache Spark 4.2 pages, read as page text (not summaries), plus both exam guides read in full (Data
Engineer Associate, guide of 6 Aug 2026; Professional, guide of 9 Oct 2026). Neither exam publishes a pass mark; never
state one. §19 there lists what the docs don't confirm (no `DENY` statement in Unity Catalog SQL despite the Associate
guide; "standard connectors"; the Professional page/guide mismatch); a new fact goes into the notes first. §22 covers
Apache Parquet from the parquet.apache.org specification pages, for the plan's Parquet chapter (chapter 2); §2.7 Delta
internals; §23 production operations and §24 an error catalogue from the official error-conditions reference (exact
condition names and SQLSTATEs). The draft roadmap is `docs/research/Databricks_Data_Engineering_Mastery_Roadmap.xlsx`
(108 topics, 13 phases, plus an Error Catalogue sheet); `docs/implementation/DATABRICKS-ROADMAP-COMPARISON.md` compares it
with the learner's two earlier Databricks roadmaps. Importer limit worth knowing: an extra reference sheet must have 2-4
columns or the import drops it.
`docs/implementation/DATABRICKS-GAP-REPORT.md` is the plan (roadmap, guide, scenarios, a 300-question Associate bank, six
lab experiments, interview material); the learner approved the roadmap and asked for the guide next. **The study guide is
pack `databricks` v1** (24 chapters, 4 figures in `frontend/public/assets/content/packs/databricks/`):
written as Markdown in `backend/app/content/packs/databricks/src/` and built into `v1.json` by `build_content_pack.py`
(edit the sources, never the JSON). Each chapter opens with its roadmap alignment (every one of the 108 topics, with the
roadmap's own success criterion as learning evidence), cites notes sections, has Free Edition hands-on steps where Free
Edition can run them ("read, not run" otherwise) and ends with a design trade-off and an interview takeaway.
`tests/test_databricks_pack.py` reads the topic list from the workbook and fails on a missing or misnamed topic, an
uncited section, a former product name taught as current, a `DENY` taught as Unity Catalog SQL, or a stated pass mark.
The guide is for the existing Databricks skill; since Domains (decision 6), the two Databricks certifications can read it
through a Domain that pins it. Attaching or pinning it is the learner's action.
**The Databricks Data Engineer Associate question bank (2026-10-29/30)** is
`backend/app/content/question_banks/dbdea/` (`certification: "Databricks Certified Data Engineer Associate"`, matched
exactly on import), built from one source file per exam section by `build_question_bank.py`: **300 questions** sized by
the August 2026 guide's weights: Platform 18, Ingestion and Loading 63, Transformation and Modeling 66, Lakeflow Jobs 48,
CI/CD 30, Troubleshooting, Monitoring and Optimization 30, Governance and Security 45. Part 1 (sections 2, 3, 7; 174) was
PR #117; part 2 adds the other four, with `dbdea_question_bank_sections-1-4-5-6.json` (a `parts` entry) for a learner who
imported part 1, since the import warns about duplicates but adds them. `tests/test_dbdea_question_bank.py`
holds it to the import validator, four or more options, its notes citations, the section counts, the part file, answer positions (18-32%
each), the right answer the longest option in at most 30% overall and 40% per section, no `DENY` taught as Unity Catalog
SQL and no stated pass mark. **Pass mark (decided 2026-10-30):** creating a certification preparation requires a pass mark,
and Databricks publishes none, so the learner chose **85% as their own target** for the preparation they create (45
questions, 90 minutes, the exam's format). It is the learner's target, not Databricks': the bank, guide and any text
written from code never present 85% (or any number) as the exam's pass mark, and nothing sets it from code; the learner
enters it when creating the preparation.
**The Databricks Data Engineer Professional question bank (2026-10-30)** is `backend/app/content/question_banks/dbdep/`
(`certification: "Databricks Certified Data Engineer Professional"`), built the same way. It has **182 questions**, about
three times the exam's 60, sized by the 9 October 2026 guide's nine sections (41 / 22 / 22 / 18 / 27 / 14 / 10 / 18 / 10,
at least ten per section). The exam page still shows the older ten-section outline (notes §1.3, §19). The topics the
Associate doesn't cover come from notes **§25**, read from 23 official pages on 2026-10-30:
- UDFs and Unity Catalog functions;
- window functions, VARIANT and AI functions;
- Kafka, Lakeflow Connect SQL Server, Lakehouse Federation and Iceberg;
- OpenSharing and Clean Rooms;
- job parameters, dynamic values and serverless jobs;
- tags, GDPR deletion and the SDK;
- metric views.

`tests/test_dbdep_question_bank.py` holds it to the same rules as the Associate bank. No pass mark is stated and none
is set from code; creating the preparation and importing the bank are the learner's actions.
**The scenarios are pack `databricks` v2 (2026-10-30)**: 18 written
scenarios in four levels (Getting data in; Tables you can trust; Governing and running; Platform at scale), in the
Kafka/ADF format, one JSON file each under `src/scenarios/`, every fact traced to the notes sections the scenario
cites; chapters' practice links are built from them. **v1 (the guide alone, PR #116) is published and never changes**
(pinned by fingerprint); attaching or upgrading to v2 is the learner's action. `tests/test_databricks_pack.py` also
holds the scenarios to the page's shape, real notes sections and chapters, answer positions (none over half), the right
answer the longest option in at most 40% of checks, current product names, no `DENY` taught as Unity Catalog SQL and no
pass mark. A seeded preparation (the Databricks skill) now also gets `interview` from an attached pack with written
scenarios, as a derived one does, so their Say-it questions have an Interview hub.
Every lab on the shared runner (ADF, Kafka, Databricks) offers a finished run as a Technical interview question,
talking points only from what the run recorded (`components/adfLab/LabRunInterviewQuestion.tsx`; source
`lab/<pack>/experiment/<track>`, one per experiment and mode). Home and the Lakehouse Lab link to the Databricks Lab.
**The Databricks Lab (2026-10-30)** is `docs/implementation/DATABRICKS-LAB-CONTRACT.md`. It has six beginner experiments at
`/lab/databricks`: retention, auto-loader, datasets, jobs, skew, and governance with modes `grants` and `drop`. They run on the
shared runner like the Kafka Lab and cover the exam topics the Lakehouse Lab's stations don't. The Lakehouse Lab
(`/databricks-sandbox`) is a separate sandbox and is unchanged. Its attempts are `dbl:` / `databricks.lab.` /
`databricks-lab=`; Evidence and Workspace show them with `ref.lab = "databricks"`. Any preparation with the `databricks`
pack gets `learningLab` from the registry's status; the seeded Databricks skill already has the Lakehouse Lab, so its
flags don't change. Models are pure, graded only from their own runs, and draw a picture. Every `fact` coupling names its
guide chapter, and every Retrieve quote is checked word for word against the pack (`databricksLab/lab.test.ts`). The
retry default is never stated, because the notes record a conflict (§19). Scope is six; changing it is a product decision.

**Settled decisions, don't reopen these:**
- The header Settings button stays, even though it isn't in the prototype — kept for
  quick access, at the user's request.
- Profile's roadmap-hours figure is labelled "planned hours completed" (it sums the
  roadmap's *estimated* hours for completed topics, not time actually spent).
- Chart text (SVG labels on Home's score chart) scales with the Large-text setting via
  `textScale = theme.typography.fontSize / 14`. Apply the same pattern to any new SVG
  text.
- **Subject Capability Truth & Invariant Scoping (Phase 1)**: Capabilities reflect genuine
  production data, not `subject.kind` or aspirational plans. Centralized in
  `frontend/src/types/capabilities.ts` and `frontend/src/services/capabilities.ts`, and
  exposed through `usePreparation().capabilities`. Missing subject context (`subjectId = null`)
  strictly evaluates to `UNASSIGNED_CAPABILITIES` (all capability flags false, safe unassigned
  scratchpad defaults `workspace: true`, `evidence: true`), and **never** defaults to ADF or
  PSM I. ADF is strictly a Skill (no certification mocks); Kafka CCDAK is registered as a
  Certification but currently has 0 questions loaded in database (`questionAvailability: false`,
  mock assembly disabled). PSM I (1) and System Design (3) each have a roadmap row linked
  (`roadmap: true`) -- but see the data note under Phase 4 stabilization: both are the same
  off-topic "Storage FileSystems" roadmap.
  - **Capabilities come from the live record, not only the static table (stabilization,
    2026-10-07; slug-only since PR #83, 2026-10-09)**: `getSubjectCapabilities(subject)` applies the
    six-subject table when the record's slug matches an entry **exactly** -- never by id, so a recreated
    System Design at id 33 keeps its rounds and another preparation holding id 3 gets nothing of System
    Design's (a bare numeric id still reads the table: avoid passing one); a derived profile gets
    `interview` from the ADF pack or any attached pack with written scenarios (their Say-it questions; Kafka v2, 2026-10-28; a seeded one too since Databricks v2, 2026-10-30) or from `lab_interview_question_count > 0`
    (P1-1, PR #86 -- never a hand-set flag); question counts always come from the record (so Kafka
    unlocks the moment a bank is really imported); a preparation the table does not describe (every
    learner-created one) gets a profile derived from its own `kind`, `question_count` and
    `content_packs` -- never `UNASSIGNED`, which used to disable Practice/Exam/Question Bank for a
    learner's own certification. Always pass the Subject record, not `subject.id`.
- **Shell, Branding & Dynamic Navigation (Phase 2)**:
  - Official commercial brand is **PrepBench** with official tagline **"Technical Capability, Proven."**
  - Authoritative 3D isometric faceted mark (`BrandMarkIcon` with 7 precision facets and monochrome mode) and full wordmark implemented in `frontend/src/components/common/BrandLogo.tsx`.
  - PWA and document metadata updated in `frontend/index.html` (title: "PrepBench — Technical Capability, Proven.", favicon, Apple touch icon, manifest in `frontend/public/assets/brand/`).
  - Focus layout header (`FocusLayout` / `Navbar minimal`) renders `<BrandLogo variant="full" size={28} />` without navigation links (`to`) to protect in-progress exam attempts and recording sessions from accidental navigation loss.
  - Sidebar rail is capability-aware: items unsupported by the active subject render as non-clickable disabled buttons (`disabled`, `aria-disabled="true"`, `opacity: 0.35`, `cursor: not-allowed`, tooltip explaining `${item.label} (Not configured for ${subjectName})` or `Integration pending`) via `isNavKeySupported()`.
  - Responsive navigation: 238px desktop rail, 76px icon rail below 1080px with centered icons and tooltip labels. Active subject context card rendered at sidebar footer.
  - Large-text accessibility compliance: all typography adheres strictly to `(theme) => theme.typography.pxToRem(...)` as guarded by `src/theme/fontSizes.test.ts`.
- **Unified Home & Learning Lab Availability Invariant (Phase 3)**:
  - Grounded in the Five Connected Capabilities and the 5 decisive architectural questions:
    1. What am I preparing for?
    2. Am I ready? (Formal verification verdict from production readiness API separated from coaching interpretation)
    3. What should I learn next?
    4. What can I practice?
    5. What can I experiment with? (Learning Lab understanding engine)
  - **Target Architecture vs Current Production Availability**: Capability profiles support `learningLabStatus: 'AVAILABLE' | 'INTEGRATION_PENDING' | 'UNAVAILABLE'`.
    - Databricks Lakehouse Lab: `AVAILABLE` (live in current production).
    - ADF Behaviour Lab: `AVAILABLE` since Phase 5 (2026-10-07) -- derived, not hand-set: `adfLabStatus()` in `services/adfLab/experiments.ts` gives `INTEGRATION_PENDING` the moment any of the five experiments is marked not built, and Home falls back to its pending cards (`Pill tone="warning"`, disabled `Behaviour Lab (Integration Pending)`), still covered by tests that hold the pending profile explicitly.
    - Forward-compatible auto-enablement: Transitioning `learningLabStatus` to `'AVAILABLE'` in Phase 5 immediately activates all CTAs and experiment links without redesigning Home.
- **Certification & Interview Integration (Phase 4)**:
  - **Terminology Discipline**: Databricks Data Platform is exclusively termed **"Lakehouse Lab" / "Open Lakehouse Lab"** (never "Behaviour Lab"). ADF retains "Behaviour Lab (Integration Pending — Phase 5)".
  - **Single Source of Truth**: Reused the production certification engine (`/exams`, `ExamRunner`, `ExamReview`, `ExamSetupPage`, `getMockHistory`, `getReviewCounts`), interview engine (`getSystemDesignPrompts`, `getDesignReviews`, `getInterviewQuestions`, `getRecordings`), and readiness engine. Did NOT create second certification, interview, or readiness calculators.
  - **Capability-Aware Certification Hub (`/certification`)**: Answers the 5 core certification questions: (1) Target credential profile, (2) Authoritative production readiness verdict (`READY`, `NOT READY`, `NOT MEASURED YET`, `DATA NOT AVAILABLE`) read from `readiness.state` exactly as Home reads it -- the hub must never compute its own verdict (it used to, from streak + recency alone, ignoring domain floors), (3) Qualifying evidence (streak, recency, domain breakdown, all driven by `readiness.rules`), (4) Practice recommendations (targeted drills, spaced repetition queue, question bank), (5) Direct mock start with active sittings or honest disabled lock (`0 Questions Loaded` for Kafka). Non-certification tracks (ADF, Databricks, System Design) render `CapabilityUnavailablePage` without silent switching.
  - **Capability-Aware Interview Hub (`/interview`)**: Answers the 5 core interview questions: (1) Rehearsal formats (System Design Prompts, Design Reviews, Verbal Rounds, AI Rubric), (2) Technical competency evaluated (Distributed Architecture vs Pipeline Reliability), (3) Live production modes, (4) Historical recording & studio attempt ledger, (5) Next unattempted challenge recommendation. Non-interview tracks (PSM I) render `CapabilityUnavailablePage` without silent switching.
  - **No Silent Fallbacks**: Direct navigation to `/certification` or `/interview` without subject context shows the navigation gate's focus-area list (Domain navigation phase 1; the hubs' own track pickers are gone) rather than defaulting to PSM I or System Design. Direct navigation on unsupported subjects renders `CapabilityUnavailablePage` explaining the credential/skill distinction and offering one-click transitions to capable tracks.
  - **Question-Count Invariants**: `ExamSetupPage` and `HubPages` (`PracticeHubPage`) block mock exam assembly and drill launching when `question_count === 0` (e.g. Kafka CCDAK) with explicit warnings, preventing runtime failures while preserving question bank inspection.
- **Subject Isolation Hardening (Phase 4 hardening — do not reopen)**:
  - Subject scope is enforced exclusively via `Question.subject_id` (FK, indexed). Certification-string token matching was removed; it was the mechanism by which PSM I questions could leak into a Kafka session.
  - `ExamEngine._select()` resolves a subject from `req.subject_id` (direct FK lookup) or, for legacy `certification`-string-only callers, via `SubjectRepository.get_by_certification(cert.strip())` — never via token/ILIKE domain matching. The "no questions" refusal checks `QuestionRepository.count_for_subject(subject.id)` **before** the global `count() == 0` check, so Kafka (0 questions) returns a correct refusal even when PSM I questions exist globally.
  - `ReviewService.pick_check_question()` → inner `candidates()` filters by `Question.subject_id == missed.subject_id` (or `Question.certification == missed.certification` as a legacy fallback). A check question can never cross subject boundaries.
  - `?subject=` is a compatibility input, read once by the provider on every page and rewritten in place to `?prep=` (or dropped, for the standalone header's own preparation), once the preparations are read; on `/certification` and `/interview` a slug wins over an id. Pages (Question Bank, Exam setup, the hubs) read only the resolved active preparation, never the address (Domain navigation phase 1, replacing the earlier `effectiveSubjectId` and exam-setup precedence rules).
  - Regression suites: `backend/tests/test_subject_isolation_hardening.py` (8 tests — Kafka refuses with 0 questions, no PSM→Kafka token overlap, Kafka mock/drill refused with 400, review queue subject boundary, PSM I positive control, certification-string-only refusal for Kafka, Kafka spaced-review deck/count/drill empty while PSM I cards are due) and `backend/tests/test_preparation_isolation.py` (17 tests). Both must pass green at all times. Frontend: `CertificationHubPage.test.tsx` subject-switch isolation test and `QuestionBankPage.test.tsx`'s 'takes its preparation from the resolver, not the address' test also pin these invariants.
- **Phase 4 stabilization (2026-10-07 -- do not reopen)**:
  - **No silent PSM I default.** `PreparationProvider` resolves a missing, invalid or deleted
    stored choice to `null` (and clears the stale id); it never selects `list[0]`. ExamSetup,
    Practice, Insights and the Preparations "current" card no longer infer a subject either: with
    nothing chosen they say so. An explicit `?subject=` / `?prep=` in the address is resolved
    like any other (see Domain navigation). E2E specs must `pickContext()` or `openIn()` before
    anything preparation-scoped -- nothing is chosen for them.
  - **No fabricated figures.** The Interview hub holds each source as read-or-null and shows
    "… unavailable" on failure (it used to show "10 Tradeoff Reviews" whenever that list failed).
    No `?? 85` / `?? 80` / `?? 60` / `?? 75` stand-ins for a missing exam profile anywhere: say
    "No pass mark set" / "No exam format set". A certification with questions but no exam profile
    is told to add one, not "0 questions".
  - **ADF interview stays `true`, on evidence**: the pack ships a Say-it question for each of 4
    roles in all 18 scenarios (72), and ScenarioPage saves the learner's answer under the ADF
    preparation (`PUT /interview-questions/by-source`, unique on source_ref + subject_id). The
    shared, subject-less interview library (36 questions) is never presented as ADF's own; the ADF
    hub counts ADF's saved questions and leads to its scenarios. `capabilities.test.ts` ties the
    flag to the pack content.
  - **Headings**: in the Phase 1-4 screens a `Typography` with a heading variant
    (`h1`-`h6`, `subtitle1`, `subtitle2` -- MUI maps the subtitles to `<h6>` and the theme does
    not override it) must set `component`: a real heading at the right level, or `"p"`. Card
    backgrounds use `'pb.surface2'`, never `'action.hover'` (failed dark-mode contrast).
  - **Known data issues, not fixed (data/content task, Phase 7 or a dedicated remediation):**
    roadmaps 3 (PSM I) and 4 (System Design) are the identical "Storage FileSystems to Cloud
    Mastery Roadmap" (13 phases, 63 topics, 188h) -- off-topic for PSM I; all 36
    `interview_questions` have `subject_id` NULL; the real DB still holds old test rows from
    2026-08-10 (questions 501-503 `UnitTestCert-*`, exam sessions 8-10 with `source='test'`).
    Never "fix" these by editing the learner's database from code or tests.
  - **Learning attempts are scoped to a preparation (pre-Phase-6 hardening, 2026-10-08 -- do not
    reopen)**: every request that reaches one attempt by uid -- `GET`/`PATCH
    /learning/attempts/{uid}?subject_id=`, a retried `POST`, the Lakehouse op gate -- answers only
    for the attempt's own preparation. Another preparation's attempt gets the same 404 as an unknown
    uid; a `POST` of a uid another preparation holds is a 409 with none of its data; omitted
    `subject_id` means "no preparation" (the Chart Sandbox's attempts), never "any"; an attempt
    cannot be moved between preparations (PATCH `subject_id` change is a 400).
    `patchLearningAttempt(uid, body, subjectId | null)` makes the scope a required argument. SQLite
    reuses a deleted preparation's id and its attempts stay (subject NULL) under uids naming it, so
    every writer steps past a 409: Scenarios and the Lakehouse lab by uid generation (`~n`), the ADF
    lab to the next run (`openPredict`); Lakehouse finds its attempt with `findLabAttempt`, never by
    recomputing the uid. Pinned by `backend/tests/test_learning_attempt_isolation.py`. The list
    endpoint with no `subject_id` returns only attempts with no preparation (Phase 8; the Chart
    Sandbox, its only unscoped caller, keeps only its own anyway).
  - **Phase 6 -- Workspace and Evidence (2026-10-08, branch `feat/phase-6-workspace-evidence`, base
    `main` @ 19c335d) -- do not reopen**: `docs/implementation/PHASE-6-CONTRACT.md` is the record.
    Two **read models** over rows the features already keep -- no table, no browser store, nothing
    seeded, nothing written: `GET /workspace` and `GET /evidence` (`app/services/workspace_service.py`,
    `evidence_service.py`, shared `portfolio_sources.py`), pages `/workspace` and `/evidence`, one
    nav entry each (under the existing Workspace and Evidence groups). Scope is the learning-attempt
    rule: `subject_id` = that preparation's own rows only; omitted = work that belongs to no
    preparation, shown as its own labelled panel, never merged. Ownership: attempts by
    `subject_id`, roadmap work by `roadmaps.subject_id`, recordings by their question's
    `subject_id`, mocks by `session_belongs_to`; system design / design reviews have no owner, so
    they appear only with no preparation. Evidence levels: activity < completed < demonstrated
    (graded correct by model / answer key / mock pass mark) < evidenced (demonstrated + transfer or
    the learner's explanation). Self- and AI-assessed never above completed; mocks never above
    demonstrated and judged by the preparation's `pass_mark` (as readiness is); drills are not
    evidence; Evidence never states readiness. Lab work is titled from the frontend registries
    (`services/portfolio.ts`). Known gap: system design attempts have no `subject_id` (schema change
    deferred).
  - **Phase 7 -- Curriculum & Knowledge Layer (2026-10-08, branch `feat/phase-7-curriculum`) -- do not
    reopen**: `docs/implementation/PHASE-7-CONTRACT.md` section 10 is the record; D1-D6 settled there.
    Every curriculum data repair is a **learner action with a preview**, never automatic: ADF title repair
    (`/roadmaps/{id}/title-repair/preview|apply`, renames bare-number titles only, by phase + number, through
    the topic write path, rolls back if any other field moves), course-lesson relabel
    (`/roadmaps/{id}/guide/course-lessons/preview|apply`, exact six-field matches only), Roadmaps Unlink (with
    a confirmation), ADLS attach. `topic_guide_sections.source` is `learner | ai | course`; an edit keeps the
    source. Capabilities read the record: `roadmap` from `roadmap_count` (active enrolments, since Domains phase B), `studyGuide` /
    `scenarios` from the attached packs' `chapter_count` / `written_scenario_count`, `lakehouseLab` from the
    `databricks` slug. Roadmap -> pack link only through a pack attached to the roadmap's own preparation, at
    the pinned `linked_pack_version`; a topic maps to chapters by title or the number its title states,
    **never by position**. Topic links (chapters -> written scenarios -> ADF experiments) and topic Evidence
    are derived in `services/curriculumLinks.ts` / `hooks/useLinkedTopics.ts`, read-only; completion is still
    demonstration-only (D4). `GET /roadmaps?unassigned=true`; `getScopedRoadmaps(subjectId)` = own +
    unassigned (one request, each roadmap with its `status_here`), or unassigned only with no preparation. Nav: Roadmaps always reachable; Agile Metrics is PSM I's alone (2026-12-25), and so are its "Chart Sandbox" links on Practice and the topic guide page;
    Study Library when guide, roadmap, scenarios or certification.
  - **Phase 8 -- production readiness (2026-10-09, merged as PR #80) -- do not reopen**: `docs/implementation/PHASE-8-REPORT.md` is the record. Missing `subject_id` never means
    "all" on a preparation's screen: `GET /learning/attempts` and `GET /interview-questions` with none
    answer for no preparation (attempts with none; the shared library); Sidebar's review badge and
    `/review` make no request without a preparation; the interview library/practice show shared +
    the chosen preparation's own (`services/interviewLibrary.ts`). Kept unscoped by design, every caller
    scoped: `/review/*`, `/home/activity`, `/analytics/*`, `/questions` (catalogue), `/roadmaps`
    (catalogue), `/home` (all-preparations overview). `systemDesignStudio` capability (the
    `system-design` slug, as the backend's `_owns_system_design`) replaces `id === 3`; Home waits for a
    loading provider (`PreparationContextValue.provided`) instead of guessing PSM I. Cross-surface
    isolation matrix: `backend/tests/test_phase8_isolation_matrix.py`. The learner's own data had not
    been through the Phase 7 actions as of 2026-10-09 (PSM I still owns roadmap 3, ADF titles still
    bare numbers): only the learner runs them.
  - **Phase 5 -- the ADF Behaviour Lab -- is implemented and merged** (2026-10-07; PRs #76, #77): `docs/implementation/PHASE-5-CONTRACT.md` section 8 is the record. Five
    experiments at `/lab/adf/:slug` (watermark, triggers, concurrency, copy-perf, fault-tolerance with
    `?mode=dependency|bad-rows`), hub `/lab/adf`, one `ExperimentRunner` for the eight stages
    (Understand → Predict → Manipulate → Observe → Reason → Apply → Explain → Retrieve), definitions
    in `services/adfLab/`. Watermark and Triggers run the Lakehouse ADF model (`runPipeline`) over
    semiconductor-v1; Concurrency, Copy Performance and Fault Tolerance have their own pure models
    with typed coupling ledgers (kind `fact` = "From the ADF guide"). Persistence is learning_attempts
    only: a run is four rows (predict, reason, apply, retrieve) sharing
    `ab:<subject>:<track>:r<run>:` and one fingerprint; a finished run is never edited, "start
    again" is run n+1. Eligibility is the `adf` content pack on the chosen preparation, never id 6.
    Every screen says it is a teaching simulation, never Azure running. **Scope stays frozen at
    five**: Fault Tolerance is one experiment with two modes; retry is a lever; timeout, backfill
    and SM-2 scheduling are never simulated or claimed. Changing any of this is a product decision.

**Browser tests run in parallel, one app per worker** (`PREPBENCH_E2E_WORKERS`, default
2 -- 4 saturated this machine and kept surfacing new timing races): `e2e/fixtures.ts` gives worker *n* its own backend on 8100+*n* (its own
`e2e_exam_simulator_w<workerIndex>-<n>.db`, recordings and secrets, copied from a template
`e2e/global-setup.ts` builds once a run, **and started again on a new copy for every spec file**, or every test with
`test.use({ freshDatabase: 'test' })`: one database for the whole run grew past a hundred preparations and slowed every page) and its own frontend on 5273+*n*; the template
backend briefly takes 8100+workers. Every spec imports `test`/`expect` from
`./fixtures`, never `@playwright/test`, and `db.ts` reads the calling worker's database.
The `chromium` project (every spec but the navigation crawl) runs against the production
build (`vite preview`, built once in global setup); `chromium-dev` runs only
`navigation.spec.ts` against the dev server, so React's development-only warnings
(missing keys, `validateDOMNesting`, StrictMode double effects) still reach its console
check. Run Playwright from PowerShell, not this session's Git Bash: its PATH has had
System32 in an unusable `/cygdrive/c/...` form, and without `taskkill` Playwright's
teardown hung for hours. `performance.spec.ts` runs in its own `performance`
project, after the other two finish, with the machine to itself; its budgets were measured
that way (2× the slower of two full-suite runs) — re-measure that way if you change them.
A failure elsewhere skips it; `--project=performance --no-deps` runs it alone. The navigation
crawl runs in three parts and opens a fresh tab every 3 screens: a dev-server tab taking more (~60, later 10) exhausted
this machine's commit memory and Chrome failed a module load (`ERR_INSUFFICIENT_RESOURCES`).

**Backlog -- low priority, pick up when there's free time** (assessed 2026-10-02: none is
urgent; the risky gaps were closed in #52-#57):
1. ~~Delete `seed_data.py`~~ -- done in #90.
2. ~~Literal response fields; contract check compares values~~ -- done in #90. Fourteen fields are
   Literal and `apiContract.check.ts` no longer widens unions. Two stay open on purpose (interview
   session `round_type`, AI-written key-point `status`): see the comment there. A new fixed-value
   field: make it Literal only after checking its producer and the stored data -- an out-of-set
   value in a response is a 500.
3. Unit tests for the least-covered pages: `TopicGuidePage` (46%), `TopicDemonstratePage`
   (58%), `RoadmapTopicPage` (64%), `AIProvidersSection` (66%). Best added alongside the
   next change to each page, not as a coverage exercise.
4. ~~Unmerged docs branches~~ -- deleted at the user's request (2026-10-10), locally and on GitHub,
   with `feat/phase-5-adf-learning-lab` (its work is in main). Tips, if ever needed:
   `docs/lakehouse-lab-spec` 550bd74, `docs/lakehouse-lab-spec-program-level` 68422f1.

**Known, understood, not a bug**: `frontend/e2e/navigation.spec.ts`'s per-route heading
check waits 15s (not the 5s default) because it runs against the dev server and this crawl
visits every screen exactly once, so Vite compiling a route on its first visit is the
common case here. If it's still
flaking after this, don't just raise the timeout further — check whether something else
(a leftover process from a prior run holding the test database file, e.g.) is genuinely
slowing things down first; that was the actual cause the one time this looked like it had
regressed.

## Tech stack

**Frontend** (`frontend/`): React 19, TypeScript 5.9, MUI v9, react-router-dom 7, Vite 8,
Vitest 4, Playwright 1.63, axe-core (accessibility), lucide-react (icons).

**Backend** (`backend/`): Python 3.14, FastAPI 0.141, SQLAlchemy 2.0, Pydantic 2.13,
pydantic-settings, uvicorn, pytest 9.1. SQLite, no Alembic — migrations are idempotent
`ALTER TABLE` steps in `app/core/schema_steps.py`, run by `database.py`, each wrapped so one failing step can't
crash startup.

**Environment**: `backend/.venv/Scripts/python.exe` for all Python — never a bare `python`
or `pip`. Node 22+. Git Bash / PowerShell on Windows.

## Design system — use it, don't restyle by hand

- **Tokens**: `frontend/src/theme/tokens.ts` — light/dark colour tokens. In `sx`, use
  `'pb.accent'`, `'pb.successSoft'`, `'pb.warning'`, `'pb.dangerSoft'`, etc. Outside `sx`,
  use `usePb()` from `theme/usePb.ts`. **Never hard-code a hex colour** — it breaks dark
  mode, and this has caused real review findings in this repo more than once.
- **Primitives**: `frontend/src/components/ui/primitives.tsx` — `PageHead`, `Panel`
  (`soft` variant), `PanelHead`, `Eyebrow`, `Pill` (tone), `MetricRow`/`Metric`,
  `BigFigure`, `Bar`, `Note`, `Good`, `Sub`, `Detail`, `Row`, `Grid`, `Section`, `Actions`.
  Build screens from these, not ad hoc `Paper`/`Card`/`Typography`.
- **Buttons**: `variant="contained" color="ink"` = the prototype's black primary button,
  one per page. `variant="contained"` = its blue button. `variant="outlined"` = normal.
  Sentence case labels.
- **Forms**: the theme already puts the label above each field (no floating labels,
  `notched: false`). Don't override this per-field.
- **Font sizes**: always `(t) => t.typography.pxToRem(px)` in `sx`, never a literal
  `'14px'`/`'0.875rem'`/a bare number, and the same for any SVG `fontSize`. A hard-coded
  size breaks the Large-text accessibility setting; `theme/fontSizes.test.ts` guards the
  `sx` case but not SVG attributes, so check those by eye.
- **Breakpoints**: phone is `NARROW_QUERY` (`@media (max-width:768px)`) from `tokens.ts`.
  Check every new screen at 390px and in dark mode before calling it done — see
  "Verifying a visual/accessibility change" under Testing below.
- **Empty table headers**: a header cell with nothing visible in it (an icon-only actions
  column, for instance) needs visually-hidden text inside it, not just an `aria-label` on
  the empty cell — axe's `empty-table-header` flags the latter. See the pattern in
  `QuestionTable.tsx` / `RoadmapTableView.tsx` (`VISUALLY_HIDDEN` constant).
- **Custom radio/checkbox styling**: cover the real input with
  `{ position: 'absolute', inset: 0, opacity: 0 }`, not `clip:` — the latter can't be
  clicked by Playwright's `.check()`.
- **Explanations** (question/interview text with Markdown): render with
  `components/common/Explanation.tsx`, never `dangerouslySetInnerHTML` or raw text.
- **Focus-mode screens** (`FocusLayout` in `App.tsx`, e.g. the exam runner, the interview
  studio, the system design answer page) deliberately have no sidebar — that's by design,
  not a layout bug, so a check that expects a nav landmark everywhere needs to exclude
  these routes explicitly.

## Hard rules — never violate these

1. **Never touch the learner's real data**: `backend/data/exam_simulator.db` (+ `-wal`/
   `-shm`), `backend/data/recordings/`, `backend/data/.llm_secrets.json`,
   `backend/data/.llm_secret_key`. Tests redirect to their own throwaway files —
   `backend/tests/conftest.py` does this before any `app.*` import, and
   `tests/test_real_database_isolation.py` pins the guarantee with a fingerprint check.
   The `-shm`-only failures that check used to report at the end of every run were not a
   filesystem quirk: the guard caused them itself. The real database usually has an
   un-checkpointed `-wal`, and then even a `mode=ro` connection maps the `-shm` and bumps its
   mtime. The guard now reads the schema from a temp copy of the `.db` + `-wal` and never
   opens the real file through SQLite. A failure from it now means something really did
   reach the file (a leak, or PrepBench running against it during the suite), so
   investigate; never "fix" it by checkpointing, deleting or opening the learner's files.
   On a fresh CI checkout the file doesn't exist, so this never fires there.
2. **Never fabricate a result.** No AI provider configured → the app shows "Not Graded"
   and says why, never a fake score or a silent `0%`. This applies to every AI-backed
   feature (system design grading, design review grading, recording analysis, question
   generation, the Ollama catalogue sync) and to sample/demo data — never invent example
   content, screenshots, or figures that look like the user's own.
3. **No frontend edits while Playwright is running.** Vite hot-reloads mid-run and fails
   tests for reasons that have nothing to do with the code.
4. **Don't import `app.main` outside pytest.** The one exception is
   `backend/scripts/export_openapi.py`, run with `SQLALCHEMY_DATABASE_URI`,
   `PREPBENCH_RECORDINGS_DIR`, and `PREPBENCH_SECRETS_DIR` redirected to a throwaway
   location first.
5. **Don't commit unless asked.** When committing or opening a PR, end the message with
   the attribution lines the harness gives you for that session — check the current
   system reminder for the exact model name, since it changes.
6. **Don't push directly to `main`.** Branch, push the branch, open a PR.
7. **Docs go through PRs like code.** `docs/wiki/*.md` is the source of truth for the
   GitHub wiki; `scripts/sync-wiki.sh` mirrors it. Sync only after the PR containing the
   doc change has merged to `main` — running it against unmerged content puts unreviewed
   text on the live wiki.
8. **A GitHub token without `workflow` scope can't push changes to
   `.github/workflows/*.yml`.** If a push is rejected for this, revert just that file to
   match the base branch in a follow-up commit so the rest can go through, and flag the
   workflow change for the user to push separately.
9. **After resolving a merge conflict**, run the tests for every file the conflict
   touched — not just a typecheck — before pushing. A clean textual merge can still drop
   half of what one side was doing (this happened once with `conftest.py`: the base's
   database-isolation guard and this branch's recordings/secrets redirect both had to
   survive the merge, and only running the isolation test caught that they had).
10. **Schema changes require OpenAPI and TypeScript regeneration**: Never commit changes to
    backend Pydantic schemas in `backend/app/schemas/` without exporting `docs/api/openapi.json`
    (`python scripts/export_openapi.py`) and updating frontend types (`npm --prefix frontend run types:api`).
    Always verify with `pytest tests/test_openapi_contract.py`.
11. **Do not append commits to closed or merged PR branches**: If a PR has already merged into
    `main`, pull/rebase onto latest `main` and create a fresh topic branch (`fix/...` or `feat/...`)
    before committing new work.
12. **Subject Context & Capability Truth**:
    - Never silently switch the learner to another subject when navigating.
    - Missing subject context strictly evaluates to `subjectId = null` / `UNASSIGNED_CAPABILITIES`.
      Never default to ADF (6) or PSM I (1) when subject context is absent.
    - ADF is strictly a SKILL, not a Certification. Never present ADF as a certification track or assemble certification mocks for it.
    - Kafka CCDAK is a registered Certification but currently has 0 loaded questions in the
      database (`questionAvailability: false`, `hasQuestionBank: false`); never present its mock exam as runnable until questions are genuinely loaded into the database.
    - System Design (3) has no certification mocks; it supports Technical Interview and Architecture Design Reviews.
    - Databricks (2) has no certification mocks; it supports the Lakehouse System Lab.
13. **Shell, Branding & Dynamic Navigation**:
    - Official product brand: **PrepBench** with official tagline **"Technical Capability, Proven."**
    - Authoritative `BrandLogo` component (`frontend/src/components/common/BrandLogo.tsx`) implements the 3D isometric faceted polygon 'P' mark with 7 precision facets, gradient/monochrome modes, and wordmark.
    - In focus modes (`FocusLayout` / `Navbar minimal`), the brand logo must NOT include a link (`to="/"`) that could take the learner out of an in-progress exam or recording session.
    - Another subject's lab is the exception to the next rule: it is not drawn at all (2026-12-25).
    - Sidebar and navigation rail dynamically enforce capabilities via `isNavKeySupported`: unsupported items render as disabled buttons (`disabled`, `aria-disabled="true"`, `opacity: 0.35`, cursor: `not-allowed`, tooltip explaining not configured for active subject) rather than silently disappearing or navigating.
    - Navigation rail is responsive: 238px expanded, 76px icon rail below 1080px or when collapsed. Active subject context card is rendered at the bottom of the sidebar.
14. **Unified Home & Certification Readiness Integration**:
    - The approved Home experience answers the 5 decisive architectural questions:
      1. What am I preparing for? (Subject card, Target Roles, Curriculum Baseline)
      2. Am I ready? (Formal verification verdict from production readiness API vs coaching note, `CurrentEvidence`, domain readiness breakdown with under floor indicators, `NextUsefulAction`)
      3. What should I learn next? (Production `FocusTopics` with mock counts, accuracy bars, drill links, Insights link)
      4. What can I practice? (In motion items, Question Bank, Mock Exam Simulator, Spaced Repetition Queue, Behaviour Lab, Incident Scenarios, System Design Studio, Verbal Interview Practice)
      5. What can I experiment with? (Learning Lab / Behaviour Lab / Sandboxes with informative status for subjects without labs)
    - Formal Certification verdict comes directly from the production readiness engine (`r.state`): `READY`, `NOT READY`, `NOT MEASURED YET` (when 0 mocks sat), or `DATA NOT AVAILABLE` (when 0 questions loaded).
    - Formal verdict is strictly separated from coaching interpretation (`Almost there`, `Developing`, etc.).
    - Skill tracks display `Status: SKILL COMPETENCY TRACKING` (never exam readiness verdicts).
    - When `selectedId === null` in loaded `PreparationProvider`, renders the dedicated `UnassignedHome` state (`Choose Your Focus Area`), never defaulting silently to PSM I or ADF.
    - All actions and CTAs are subject- and capability-aware.
    - Home alone still infers a subject when rendered outside a `PreparationProvider` (legacy unit tests only; every real screen is inside one). No other screen infers one -- see Phase 4 stabilization.
15. **CLAUDE.md is tracked in the repo (since 2026-10-11), and the repo is public.** Change it
    through a pull request like any other doc, never by committing to `main`. Keep it current: when
    a PR changes a rule, a status or a settled decision recorded here, update CLAUDE.md in that same
    PR. Never put secrets, API keys or tokens in it. Add new rules at the end, so the numbers other
    documents cite never move.

## Testing

```bash
# Backend — from backend/
.venv/Scripts/python.exe -m pytest -q

# Frontend — from frontend/
npm run typecheck        # tsc --noEmit && tsc --noEmit -p e2e
npm run lint              # eslint . --report-unused-disable-directives
npm test                  # vitest run
npx playwright test       # full browser suite, ~20-45 min
```

**Verifying a visual/accessibility change across every screen**: don't spot-check a
handful of routes and call it done. None of the tooling below is checked into the repo —
it's a disposable setup you build each time, never against the user's own running app or
the test suites' own ports:

1. Copy `backend/data/exam_simulator.db` to a scratch path (never open the real file
   directly). Point a second backend at it, on its own port, with recordings and secrets
   redirected to empty temp folders:
   ```
   SQLALCHEMY_DATABASE_URI=sqlite:///<scratch>/audit.db \
   PREPBENCH_RECORDINGS_DIR=<scratch>/recordings \
   PREPBENCH_SECRETS_DIR=<scratch>/secrets \
   backend/.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --port 8210
   ```
2. Point a second Vite dev server at it, on its own port:
   ```
   PREPBENCH_API_TARGET=http://127.0.0.1:8210 npm --prefix frontend run dev -- --port 5383
   ```
3. Drive it with Playwright directly (not `npx playwright test` — a standalone script):
   `PUT /api/v1/settings {theme: 'light'|'dark'}` to switch themes, `page.goto` each route
   from the accessibility/responsive/navigation specs' `ROUTES` arrays (those are the
   canonical list), run `@axe-core/playwright`'s `AxeBuilder` with tags
   `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice`, and separately check
   `document.documentElement.scrollWidth - clientWidth` at a 390×844 viewport.
4. Stop both servers when done.

**When a browser test fails**: re-run it alone before concluding anything. A test that
fails only inside a long full-suite run and passes alone is a load/timing issue, not a
bug — say so rather than guessing, and check for a leftover process (a prior run's backend
still holding the test database's file open on Windows is a real, seen cause) before
assuming the timeout itself needs raising again. Never loosen a test just to make it pass;
fix the app if the app is wrong, fix the test only if wording or structure changed.

**Before marking any feature complete**, check:
1. Does an existing test assert a count you just changed (nav links, screens, table
   rows)? Search for `toHaveLength`/`toHaveCount` across the codebase.
2. Any hard-coded colour or font size (including SVG `fontSize`) in the new code?
3. Is the new route in `responsive.spec.ts`, `accessibility.spec.ts`, and
   `navigation.spec.ts`?
4. Are heading levels correct (`h1` → `h2` sections → `h3` cards, no skips)? Run axe.
5. Could two of these arrive at once, or out of order? Every test layer here sends one
   request at a time, so overlap bugs pass them all (the exam answer-save 500, the
   Question Bank showing a late answer for the wrong preparation). Backend: a
   check-then-insert guarded by a unique constraint must handle the `IntegrityError`
   (roll back, update the row that won), with a test that makes the lookup see "no row"
   once -- see `test_two_first_saves_of_one_answer_end_as_one_row_not_a_failure`.
   Frontend: a screen that refetches when its scope changes (preparation, filters,
   search) must apply only the latest request's answer, with a test that releases an
   earlier request after a newer one -- see `QuestionBankPage.test.tsx`.
6. Run the *full* suite (`npm test -- --run`, `pytest -q`), not just the file you touched.

## Project structure

```
frontend/src/
  pages/                 one file per screen/route
  components/ui/         shared primitives — see Design system above
  components/<feature>/  feature-scoped components (exam/, interview/, question_bank/, sandbox/, roadmap/…)
  theme/                 tokens.ts, theme.ts, usePb.ts, fontSizes.test.ts
  context/               PreparationContext.tsx (provides selected preparation and capabilities), ThemeContext.tsx
  services/              API client, per-domain helpers (capabilities.ts, api/, lakehouse/, metrics/…)
  types/                 TS interfaces (capabilities.ts, subject.ts, exam.ts, lakehouse/…)
e2e/                     Playwright specs + helpers.ts + a throwaway-DB config

backend/app/
  api/v1/                one router file per resource
  models/                SQLAlchemy models
  schemas/               Pydantic request/response models
  services/              business logic; routers stay thin
  repositories/          query logic, kept separate from services where it recurs
  core/                  config, database (incl. migrations), exceptions
  llm/                   provider adapters, task routing, local-model setup, Ollama sync
backend/tests/           pytest, one file per feature/concern
backend/scripts/         perf_gate.py, export_openapi.py, upgrade_check.py, fresh_install_check.py

docs/
  wiki/                  source of truth for the GitHub wiki (see rule 7)
  implementation/        screen registry, parity report, phase/gate reports
  api/openapi.json       generated — regenerate after any schema change:
                         .venv/Scripts/python.exe scripts/export_openapi.py  (env-redirected, see rule 4)
                         npm --prefix frontend run types:api
                         .venv/Scripts/python.exe -m pytest -q tests/test_openapi_contract.py
                         npm --prefix frontend run typecheck
```

## Conventions worth knowing

- **Five Connected Capabilities Architecture & Subject Truth**:
  PrepBench is structured around Five Connected Capabilities (Certification, Interview,
  Learning Lab, Workspace, Evidence) underpinned by a Curriculum Layer (Roadmaps, Study Guides,
  Scenarios). Capabilities are heterogeneous and derive from authentic repository data:
  - *PSM I (id: 1)*: Certification (709 questions, 85% pass mark), Roadmap (id: 3: Storage FileSystems to Cloud Mastery Roadmap, 13 phases, 63 topics, 188h), Workspace, Evidence.
  - *Databricks (id: 2)*: Learning Lab (Lakehouse System Lab), Workspace, Evidence.
  - *System Design (id: 3)*: Interview (32 architecture prompts, 10 design reviews), Roadmap (id: 4: Storage FileSystems to Cloud Mastery Roadmap, 13 phases, 63 topics, 188h), Workspace, Evidence.
  - *Kafka CCDAK (id: 4)*: Certification (0 questions loaded in database, mock assembly disabled), Roadmap (id: 1), Workspace, Evidence.
  - *Agentic AI (id: 5)*: Roadmap (id: 5), Workspace, Evidence.
  - *ADF (id: 6)*: Interview (18 scenarios), Learning Lab (5 behaviour labs), Roadmap (61 topics), Study Guide (23 chapters), Scenarios (18), Workspace, Evidence. (**ADF is a Skill, not a Certification**).
  All frontend capability guards, sidebar entries, and routing MUST consume `usePreparation().capabilities` or `isCapabilityAvailable(subjectOrId, capability)` — never inspect `subject.kind === 'certification'` or hardcode per-page assumptions.
- **Readiness is computed from full mocks only.** A drill is never a readiness signal.
  Zero mocks reads "needs evaluation", never `0%`. See `docs/wiki/Readiness.md`.

- **AI task routing is per-task**, not global — `llm_task_binding` maps each of the nine
  `LLMTask`s (see `backend/app/llm/types.py` and `docs/wiki/AI-Providers.md`) to a provider
  independently.
- **Recordings/database/secrets in tests** are redirected via `PREPBENCH_RECORDINGS_DIR`,
  `PREPBENCH_SECRETS_DIR`, `SQLALCHEMY_DATABASE_URI` env vars, set in `conftest.py` before
  any app import — this is the mechanism, not a suggestion; new tests that open their own
  `SessionLocal()` bypass it and have caused real leaks before.
- **The Learning Lab** (`/lab`) is a hub for simulation sandboxes (predict → manipulate →
  observe → explain). Five are live: Agile Metrics, the ADF Behaviour Lab, the Kafka Lab, the Databricks Lab and the Lakehouse Lab
  (see `docs/wiki/Learning-Lab.md`; the learner's guide is `docs/wiki/Learning-Lab-Guide.md`).
  Adding a new one means: a card in
  `LearningLabPage.tsx`, a `NavEntry` in `navigation.ts`, a route in `App.tsx`, and the
  page itself. See `add-learning-lab-sandbox` skill if available.
- **Interview sessions and exam-taking are "focus modes"**: `FocusLayout` in `App.tsx`
  drops the sidebar/picker so nothing on screen can navigate away mid-recording or
  mid-paper. The interview studio (`bare` prop) draws its own header bar entirely.
- **Interview questions can carry a prepared answer and key talking points**; a take is
  then graded against them (plan alignment score, per-point coverage) in addition to the
  normal content/delivery scoring. Optional per question — freeform questions score as
  before.
- **The Ollama catalogue sync** (`app/llm/ollama_catalogue_sync.py`) only ever runs from
  its own `POST /api/v1/llm/local/models/refresh` endpoint — never at startup, never on a
  schedule. Keep it that way; it's the offline guarantee. It's also offline-*safe*: a
  failed network call or an empty parse returns `ok=False` with a message and changes
  nothing, never raises.
- **ADF Roadmap ↔ Study Guide governance**:
  1. The ADF Roadmap (`docs/research/ADF_Master_Roadmap_Mapped.xlsx`) is the curriculum planning source.
  2. The ADF Study Guide (`backend/app/content/packs/adf/v<N>.json`) is the learner-facing implementation.
     It is published one file per version and a skill pins the version it attached. **`v1.json` is the
     original guide and never changes** (a test pins it by fingerprint); `v2.json` is the rewritten guide
     (23 chapters, from 2026-10-21), also pinned by fingerprint now that v3 exists; `v3.json` (2026-10-28) is v2
     with each scenario check's options reordered so the correct answers are spread over positions 0-2 (v2 had
     64 of 72 in the middle; `test_correct_answers_are_spread_over_the_option_positions` keeps any position
     under half). Check answers are stored per pack version, so a learner who upgrades answers v3's checks
     afresh. Edit the newest version, and add a new version file for any change a learner could
     notice. A chapter's `Roadmap alignment` block is shown in its own tab on the chapter page.
  3. Every roadmap topic must map to one or more Study Guide sections (see `docs/research/ADF_Study_Guide_Roadmap_Crosswalk.md`).
  4. Coverage must be labelled Full or Partial honestly; do not convert Partial to Full without dedicated content.
  5. Do not create duplicate chapters simply to satisfy roadmap numbering; The guide has 23 chapters since the 2026-10-21 rewrite (the fixed 21 was lifted by the user); keep every original chapter id and title, because the Behaviour Lab pins them. The roadmap is `docs/research/ADF_Master_Roadmap.xlsx` (61 topics, numbers 1-60 unchanged).
  6. When ADF Study Guide content changes, update the roadmap mapping.
  7. When roadmap topics change, review the Study Guide crosswalk.
  8. The existing technical accuracy and research discipline still applies (grounded claim-by-claim in Microsoft Learn).
  9. Microsoft facts and course recommendations must not be confused.
  10. Changes must preserve the existing Study Guide schema (`GuideBlock` extra="forbid") and pass content-pack tests.
  11. **Live Application Linking**: Roadmaps and built-in Content Packs (`backend/app/content/packs/`) are bidirectionally connected in the application. `ContentPackService` dynamically resolves mapped curriculum chapters (`MappedGuideChapter`) for roadmap topics (`TopicGuideResponse.mapped_chapters`, `RoadmapTopicResponse.mapped_chapters`).
  12. **UI Navigation & Empty States**: When curriculum chapters exist for a topic, `RoadmapTopicPage` must provide direct navigation to read the chapter (`/learn/guides/:packId/:chapterId`), and `TopicGuidePage` renders the "Built-in Study Guide" panel with chapter summaries, relevant sections, and learning evidence deliverables. Never display "No study guide yet" when curriculum material exists; distinguish personal/AI synthesis notes from authoritative course content.
  13. **Microsoft Cloud & ADF Technical Accuracy**:
      - *Pipeline Concurrency*: Controls the maximum concurrent runs of *that specific pipeline* (configured per pipeline, no factory-wide ceiling; runs queue when reached). Clearly distinguish from service/subscription-level concurrent pipeline run limits across the factory.
      - *Connection Models*: Treat $(runs) \times (batchCount) \times (parallelCopies)$ as a potential connection pressure / upper-bound planning model, not an exact runtime law (ADF dynamically determines effective copy parallelism and connector behavior varies by source/sink).
      - *Compute/DIU Scales*: Avoid universal range claims (e.g. teaching "2 to 256" or "4 to 256" as universal rules). State that available DIUs depend on the integration runtime and scenario, with Azure IR intelligent throughput optimization configurable from 4 to 256.

## Where to look next

- `docs/wiki/Home.md` — index of the wiki, four core rules, license
- `docs/wiki/Architecture.md` — backend layering, table inventory, why no Alembic
- `docs/wiki/AI-Providers.md` — provider routing, local model setup, the catalogue sync
- `docs/wiki/Development-Guide.md` — full setup, conventions, how to add an endpoint/chart
- `docs/implementation/PARITY-REPORT.md` — prototype-parity history and known deviations
- `docs/implementation/01-screen-registry.json` — per-screen route/component mapping
  (status field is not proof of parity on its own — see Status above)
