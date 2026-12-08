# Learning Areas: what an Area can do, and the roadmap lifecycle

**Status: product decisions settled and frozen (2026-11-02). Gates 2 and 3 approved (2026-12-08);
implementation may start with phase A.** §0 is the authoritative decision register. Implementation is gated by approval of the
*Learning Areas Architecture & Implementation Specification v1.0* (§0.4). The rest of this
introduction is historical.

> **Historical introduction (kept as the record).** This document follows
> `learning-areas-architecture-comparison.md`. When it was written, the product owner had proposed
> answers to that document's first decisions and asked for two things before the architecture was
> final. Both have since been settled in §0:
>
> 1. define exactly what an Area can do;
> 2. evaluate the roadmap lifecycle more deeply.

Labels: **[Fact]** verified at `main` @ `66e82cd`; **[Decision]** recorded and settled; **[PO]** the
product owner's proposed answer, *not yet recorded as a decision*; **[Inference]**; **[Proposal]**;
**[Unknown]**.

---

## 0. Decision record (settled and frozen, 2026-11-02)

**Status:**
- **Settled and frozen:** the product decisions below. They are the baseline for the implementation
  specification. Changing one needs a new product decision.
- **Approved (2026-12-08):** the engineering specification `domains-architecture-spec-v1.md` (Gates 2
  and 3, §0.4). Implementation proceeds by its phases A-E.
- **Superseded:** §1-§7 below, which are kept as the reasoning. Where they differ, this section wins.
- **§0 is the single authoritative decision register** for Learning Areas. Every earlier proposal in
  this document, in `learning-areas-architecture-comparison.md` and in
  `learning-areas-tracks-brainstorm.md` is historical. The final review (2026-11-02) approved the
  product direction. Its resolutions are in §0.5.

**Core invariant:** one shared definition of learning content, several independent learning contexts,
and completely isolated learner progress and evidence. **Shared content ≠ shared progress.**

### 0.1 The decisions

| # | Decision | Settled choice |
|---|---|---|
| 1 | Resource architecture | **C, Hybrid grouping.** No generic resource-management platform |
| 2 | Area behaviour | **An independent working context** |
| 3 | Roadmap lifecycle | **M-3**: a shared definition, with separate progress in each context |
| 4 | Guide sections | **G-1.** Shared: title, body, example, common mistake, check question and answer, AI content, `source`, `generated_by`, `edited_at`. Per context: read date. Edited AI content stays labelled AI-written |
| 5 | Pack version | **The Area's pin is the default; a Track can override it explicitly.** A Track without an override follows the Area's current pin. A standalone Track has its own pin. Changing the Area's pin never overrides a Track's explicit override. The effective version and where it comes from are shown on every guide, scenario and alignment view. Existing pins are kept in migration |
| 6 | D1 | **Replaced** (after approval): content packs can be associated with Learning Areas and Skill Tracks. Certifications use content through their Area and never own a pack association. Questions, mocks, pass marks and readiness stay the certification's |
| 7 | Interview Preparation track | **Deferred.** The Interview hub and Roles are used instead |
| 8 | Lakehouse Lab | **Stays on the Databricks skill in v1** (slug rule, D11; its journal has no owner column) |
| 9 | Certification without a skill | **Allowed**, standalone or inside an Area |
| 10 | Area deletion | **A tombstone when the Area has history.** Its associations are removed; definitions are kept; its Tracks become standalone; its history shows under a labelled "Deleted Area" group, never in the no-preparation scope. Hard delete only when it has no history, after explicit confirmation |
| 11 | Say-it answers | **Saved in the active context** (Area, Skill or Certification). Never to the shared library automatically |
| 12 | Area capabilities | **The v1 set is frozen:** roadmaps, guides, scenarios, the ADF / Kafka / Databricks labs, Workspace, Evidence, topic demonstrations, Say-it answers. **Not in an Area:** the Interview hub, the question bank, mocks, readiness, the System Design Studio, Roles, the Lakehouse Lab. An Area never shows certification readiness or a completion percentage across its Tracks |
| 13 | Roadmap and topic deletion | Delete after confirmation when there's no evidence. **Retire** when there is. Hard delete only by typed confirmation listing each context's losses. A removed phase's topics are moved to another phase or retired. A definition with evidence is retired, not deleted |
| 14 | Success criterion history | **A snapshot of the criterion on each demonstration** |
| 15 | Editing shared content | **A warning only when two or more contexts use it**, naming them |
| 16 | Inherited roadmap | **Read-only until "Start here"**, which creates an independent progress record |
| 17 | Re-association | **Restores the original enrolment.** Unassociating when there's evidence archives it |
| 18 | Plan sheets, skipped status, schedule | **Per context, never shared** |
| 19 | A Domain's Say-it answers (added 2026-11-04, closing the gap between decisions 11 and 12) | **A read-only "Say-it answers" list in the Domain**: every answer saved there, with its scenario, role, version and date. No rounds, recordings or grading (still no Interview hub, decision 12). Changing an answer happens on its scenario, and it stays in the Domain. Answers are never copied into a Track; the list links to the Domain's Tracks that have an Interview hub |
| 20 | Reading a guide outside a context (added 2026-12-08, after reviewing the domains-v2 prototype) | **No global Study Library.** A guide is read only in a Domain or Track that has it (decisions 5 and 6). The pack version picker offers a read-only **preview of another version** before upgrading; nothing is recorded while previewing |
| 21 | Chapter read marks (added 2026-12-08) | **Per context and per pack version.** A built-in chapter can be marked "read here" in a Domain or Track; another context shows it unread. A mark is activity, never evidence, and never changes a topic's status (only a demonstration completes a topic). Upgrading the pin shows the new version's chapters unread. Marks stay with their context's history (archived or tombstoned with it, decision 10). New stored data: Gate 2 must include it; the migration moves nothing, because the app records no chapter reads today |
| 22 | Deleting a Track (added 2026-12-08, spec v1.0 §13 O1) | **Its roadmap enrolments are deleted with it**: their topic progress, demonstrations, section reads, private learner sections and plan sheets, plus its chapter reads and pins. The typed-name confirmation lists each with its count, beside the questions and mocks it already lists. Deleting stays "destroy"; **archiving the Track is the way to keep everything.** Roadmap definitions and shared sections are never deleted. Learning attempts and Say-it answers are unlinked as today (`subject_id` set NULL) |

### 0.2 Additional rules (settled)

- **Retirement is reversible and never rewrites evidence.** A restored topic keeps its demonstrations,
  criterion snapshots, timestamps, notes, spaced-recheck state and context. No evidence record is
  recreated.
- **One enrolment per (definition, context), enforced by the database**, not only the screen. Two
  concurrent requests end as one enrolment: the existing `IntegrityError` pattern (CLAUDE.md's
  testing checklist, item 5).
- **Stable ids for definitions and topics**, never titles.
- **The context reference has referential integrity.** It is either a typed reference or explicit
  nullable `area_id` / `subject_id` foreign keys, with a database constraint that exactly one is set. No
  polymorphic ownership without foreign keys.
- **Area is a separate `learning_areas` entity**, not a `SubjectKind` (comparison doc §4, route i).
- **The Phase 8 isolation matrix is extended** with Area as an explicit dimension, never replaced.
- **Delivery in phases, not one branch:**
  - A, domain model and migration;
  - B, roadmap M-3;
  - C, resource availability;
  - D, the Area experience;
  - E, isolation and release.

  **D does not start before B's data model and isolation tests are stable.**
- **The release-blocking acceptance tests** are the PO's fifteen, listed 2026-11-02: shared content
  with separate progress; complete in Azure leaves ADF unchanged; demonstrate in ADF leaves Azure
  unchanged; an edited criterion keeps old snapshots; deleting with evidence offers retirement; restore
  brings back the evidence; removing archives; re-adding restores; a shared guide edit is seen
  everywhere; reading in Azure leaves ADF unread; an Area version change leaves a Track override
  intact; deleting an Area keeps Track histories; a certification in an Area keeps independent
  readiness; Start here gives new Track progress; two concurrent enrolments make one.

### 0.3 Findings from checking the decisions against the repository

These are not reasons to reopen anything. Each needs a line in the specification.

| # | Finding | Evidence | What the spec should say |
|---|---|---|---|
| a | **There are 6 roadmaps, not 20** (ids 1, 3, 5, 6, 7, 8; 7 is archived). The 2026-11-02 migration table said 20 | Gate-1 audit (§0.4) | Use 6 |
| b | **Decision 5 and D4 meet.** D4: a newer pack version is "offered as an upgrade, never applied silently". A Track following its Area's pin changes version when the Area upgrades. Scenario attempts and check answers are keyed by pack version (uid `s<subject>:<pack>@<version>:…`, `scenarioAttempts.ts:104`), so that Track's scenario state looks reset | `subject_content_pack.py`; D4 | The Area's upgrade dialog names every following Track ("these move to v3 too"), the same as rule 15. The D1 replacement text records this as the one place a Track's version changes because of another context |
| c | **Certifications can't override a version** (decision 6: no pack association of their own). They always follow their Area. A **standalone** certification has no guide: the original problem P1 remains for it, by design | Decisions 5, 6, 9 | Say so on a standalone certification ("Add it to an Area to read a guide") |
| d | **Say-it per context (decision 11)** changes `interview_questions`' unique key (`source_ref`, `subject_id`, `interview_question.py:33`) to one per context. An Area's own rows must stay distinct from the shared library (subject NULL, 36 rows), because "no context" is not "Area" | Phase 8 `test_the_shared_interview_library_holds_no_preparations_own_questions` | Gate 3 |
| e | **Topic renames move chapter mappings.** A topic maps to pack chapters by its title or the number its title states (Phase 7; `content_pack_service.chapters_for_topic_title`), never by id. A shared rename can change the mapped chapters in every context | `roadmap_service.to_detail` | The shared-edit warning (rule 15) mentions it when a rename changes the mapping |
| f | **The learner's database is production, and migrations run at startup.** `apply_lightweight_migrations` runs on every start. On a partial failure PrepBench refuses to start and tells the learner to "restore your last backup". The steps seen so far are `ALTER` and `CREATE TABLE IF NOT EXISTS`; whether any earlier step moved data was not checked. M-3 moves data | `core/database.py` 78-98 | Gate 2 must design: a rehearsal on a copy with the existing `scripts/upgrade_check.py` (it copies with SQLite's backup API and never writes the original); an automatic backup before the M-3 step with the existing `SystemService.backup_to`; one transaction; a marker that makes it run once. Rollback = restore that backup, since the mechanism has no reverse steps |
| g | **Keep the "definition" concrete.** The 2026-11-02 sketch has a generic `RESOURCE_DEFINITION`. Packs are repo files (D3), not rows | D3; decision 1's "no generic platform" | Associations name a `pack_id` (with the pin) or a `roadmap_definition_id`. There is no generic resource table |
| h | **A tombstoned Area also blocks SQLite id reuse.** A deleted row's id can be reused, and the uid schemes step past it today (CLAUDE.md, learning attempts). A kept tombstone row avoids that for Areas | `test_a_deleted_preparations_reused_id_inherits_nothing` | Area uids (scenario, lab) need an Area form, e.g. `a<id>`, distinct from `s<id>` |

### 0.4 Implementation gates

Gate structure from the final review (2026-11-02). Implementation (Gate 5) starts only after
Gates 2-4 are approved.

| Gate | Status | Result |
|---|---|---|
| **1. Data and provenance audit** | **Done (2026-11-02, scratch copy, deleted afterwards)** | See below |
| 2. Schema and migration design that preserves every existing relationship | **Approved (2026-12-08):** `domains-architecture-spec-v1.md` §4, §9 | Must include §0.3 f and g, and §0.5's data rules (enrolment and topic-progress uniqueness, immutable criterion snapshots, read state per enrolment, pins kept) and its migration requirements |
| 3. Repository-wide impact analysis for Area-scoped activity | **Approved (2026-12-08):** `domains-architecture-spec-v1.md` §5-§8, §10, §11 | Known so far: `learning_attempts`; `interview_questions` (§0.3 d); the roadmap progress and ownership readers (about 15 backend services, about 18 frontend files, §4.2); Workspace and Evidence read models; `services/capabilities.ts` and `PreparationContext` (the selected context becomes an Area or a Subject); `hasLabPack` and the Kafka and Databricks equivalents; the scenario and lab uid schemes (`s<id>`, `ab:` / `kb:` / `dbl:` with the subject); `lab_journal_entries` (no owner; Lakehouse stays on the skill) |
| 4. Product specification | **Frozen (2026-11-02).** The product decision record (§0.1, §0.2, §0.5) is closed. Changes need a new product decision. The engineering specification v1.0 was approved under Gates 2-3 on 2026-12-08 | §0.1, §0.2, §0.5 |
| 5. Implementation | **Unblocked (2026-12-08), not started** | Gates 2-4 approved. Phases A-E of `domains-architecture-spec-v1.md` §12, one PR each |

**Gate 1 results:**

- **Guide sections:** 596 rows, **0 with `read_at`, 0 with `edited_at`**. All 596 are on one roadmap,
  5 (Agentic AI): **581 `course`, 15 `learner`**, and none `ai`. The read-date migration therefore
  moves nothing.
- **Roadmap provenance:** all six were imported from workbooks (`source_filename` set):
  - 1 Kafka (CCDAK), 2026-08-13;
  - 3 Storage FileSystems (unassigned), 2026-09-17;
  - 5 Agentic AI, 2026-10-01;
  - 6 ADF, 2026-10-23;
  - 7 Databricks Data Platform (archived) and 8 Databricks Data Engineering, both 2026-11-02.
  - Ids 2 and 4 no longer exist (roadmap 4 was deleted by the learner in the Phase 7 actions).
- **Plan sheets:** **none.** All 11 roadmap resources are `reference` (roadmaps 1: 2, 3: 2, 5: 4,
  8: 3). Decision 18 governs future imports only.

Queries (run with `-I` on a copy of the `.db` and `-wal`):
- `select count(*), sum(read_at is not null), sum(edited_at is not null) from topic_guide_sections`
- the same, grouped by roadmap and `source`
- `select id, title, subject_id, is_archived, source_filename, created_at from roadmaps`
- `select roadmap_id, purpose, count(*) from roadmap_resources group by 1, 2`

### 0.5 Final review resolutions (2026-11-02)

**Issue 1, stale records.**
- §0 is authoritative.
- §1-§7 of this document carry "historical" notices, and so do the comparison doc's decision table and
  the brainstorm report. §7.9's "open" items are closed by §0.1 (decisions 4, 5, 12).

**Issue 2, learner-written guide content (refines decision 4).**

| Section `source` | Belongs to | Visible in |
|---|---|---|
| `course`, `ai` | The definition (shared) | Every context using the roadmap. A learner's edit to one stays shared, behind the rule-15 warning, and keeps its AI or course label |
| `learner` (written by the learner) | **The enrolment where it was written** (private) | That context only, until the learner chooses **Share with every context**. That promotes it to the definition and keeps the `learner` label |

- Read state is per enrolment for both kinds.
- **[Fact] Migration:** all 15 `learner` sections are on roadmap 5 (Agentic AI), which has one
  context. They become private to that enrolment, so nothing is exposed.

**Issue 3, pack upgrades and scenario history (acceptance criteria, refining decision 5).**
1. An upgrade is always an explicit decision, for an Area or for a Track with its own pin. Nothing
   upgrades automatically.
2. Before an Area's upgrade, the dialog lists every Track that follows it. Tracks with an explicit
   override are listed as "not affected".
3. The dialog says that scenario checks start fresh under the new version. Attempts are keyed by
   version (`s<context>:<pack>@<version>:…`).
4. Old-version attempts are kept and stay readable as "v2 history". **They are never migrated** to
   the new version.
5. Lab runs follow the same rule.

**Issue 4, roadmap activation (refines decisions 16-17).**
- *Associated* means available. *Active* means the context has an enrolment that isn't archived.
- The learner **activates** a roadmap explicitly in each context. "Start here" is activation, for an
  inherited roadmap or an associated one. This replaces §7.4's "associate creates an enrolment".
- **Several roadmaps can be active in one context.** Each shows its own next topic, using the single
  rule in `services/roadmapNext.ts`, applied per roadmap. **There is no single `primary_roadmap_id`.**
- Deactivating archives the enrolment; activating again restores it (decision 17).
- An unassigned or unassociated roadmap is never active by itself. `chooseRoadmap`'s silent ranking
  is retired.
- **Migration:** each roadmap linked to a preparation becomes an *active* enrolment there; roadmap 7
  becomes an *archived* one. Roadmap 3 stays an unassociated definition.

**Issue 5, workbook import and definition identity.** Three distinct operations, never implicit:

| Operation | v1 | Behaviour |
|---|---|---|
| **Import as a new definition** | Yes | Today's import. If a definition with the same `source_filename` exists, the preview says so and offers the other two operations instead. It never imports a duplicate silently |
| **Associate an existing definition** with another context | Yes | Not an import. It makes the definition available there (Issue 4) |
| **Update an existing definition from a workbook** | **No. Deferred to v2** (decided 2026-11-02) | When implemented, this must provide a preview-and-reconcile workflow, apply the shared-edit warning (rule 15), retire removed topics that have evidence (decision 13), and show the chapter-mapping effect of topic renames (§0.3 e). Editing shared curriculum inside PrepBench stays in v1. **[Fact]** No such importer path exists today ("Re-importing produces a second roadmap", `Roadmap` docstring) |

**Issue 6, Area deletion and dependent activity.**

- **[Fact]** The lab journal (`lab_journal_entries`) is written only by the Lakehouse Lab
  (`DatabricksSandboxPage.tsx`). The ADF, Kafka and Databricks labs persist only `learning_attempts`
  (`services/adfLab/attempts.ts`, the shared runner). The Lakehouse Lab stays on the skill (decision
  8), so **no Area-scoped activity reaches the journal in v1.**
- **[Fact, existing gap, out of scope]:** the journal is listed by `pack_id`, not by preparation.

Every Area-scoped activity type, and its rule when the Area is tombstoned:

| Activity | Table | On Area tombstone |
|---|---|---|
| Scenario attempts; ADF / Kafka / Databricks lab runs | `learning_attempts` | Kept, still pointing to the tombstoned Area (its row stays, so its foreign key stays valid: no SET NULL, no move into the no-preparation scope) |
| Say-it answers | `interview_questions` | Same |
| Roadmap enrolments: topic progress, demonstrations, criterion snapshots, read states, private learner sections, plan sheets | The M-3 tables | Enrolments archived and kept |
| Pack and roadmap associations | association tables | Removed. Definitions are untouched |
| Workspace and Evidence | Read models | Show the tombstoned Area's rows read-only under "Deleted Area" |
| Lakehouse journal | `lab_journal_entries` | Not Area-scoped in v1 |

**Engineering requirements from the review, for the specification:**
- **One context resolver**, used by every Area and Track read and write.
- **The backend checks context ownership on every read and write**, extending today's rule for
  learning attempts. Frontend isolation is never enough.
- **Every progress operation names its enrolment.**
- **Concurrency:**
  - uniqueness plus the `IntegrityError` handling for enrolments and topic progress;
  - optimistic version checks on shared curriculum edits.
- **Criterion snapshots** are immutable text plus a criterion revision id.
- **Retired content** is protected from cascade deletion.
- **Version-specific attempts** are kept.
- **Workspace and Evidence** have Area-scoped reads and never merge Area and Track.
- **A curriculum change log** records when shared content changed and from which context.
  PrepBench has no accounts (local-first), so the log records the context, not a user.

**Delivered and approved (2026-12-08):** `domains-architecture-spec-v1.md`, the *Learning Areas
Architecture & Implementation Specification v1.0*. It is one document that becomes the source of truth. It closes Gates 2 and 3, and turns §0 into schema, APIs,
the migration and recovery plan, the test matrix and phased tickets. These three documents stay as
supporting history.

---

## 1. Where things stand (PO proposals, 2026-11-02)

> **Historical.** Superseded by §0.

| # | Decision | PO's proposed answer |
|---|---|---|
| 1 | Resource model | **C, Hybrid grouping**: one definition, explicit associations to several contexts |
| 2 | Area behaviour | **A context** where the learner works and activity is recorded |
| 3 | Roadmap progress | **Preferred: M-3**, a shared definition with independent progress per context (recorded 2026-11-02; §7) |
| 4 | Guide sections | **G-1 recommended, pending confirmation**: shared text, read dates per context, with an explicit editing rule (§7.3) |
| 5 | Pack version inheritance | Open |
| 6 | Replace D1 | Yes, if C is formally approved |
| 7 | Interview Preparation track | Defer |
| 8 | Lakehouse Lab | Open; do not move it without evaluating the consequences |
| 9 | A certification can join an Area without a skill | Yes |
| 10 | Area deletion | Unlink; keep the resource definitions and the historical activity |

Constraints the PO attached to C:
- **A.** Sharing content never shares progress. This is a product invariant.
- **B.** Association is not ownership. Removing one never deletes content.
- **C.** Inherited availability must be understandable: where it comes from, which version, and where
  the activity is recorded.

**[Fact] Constraint A already holds today for packs.** `test_phase8_isolation_matrix.py` gives two
preparations the same `adf` pack and requires that neither sees the other's work. An attempt can never
change preparation (`learning_service.py:136`).

---

## 2. A consequence of decision 1 for roadmaps

**[Inference]** Decision 1 and Constraint A, taken with the PO's statement that "a resource should not
need to be duplicated just because it is useful in multiple learning contexts", together leave very
little room on roadmaps:

- **M-1 (move with progress)** can't give one roadmap two contexts. That fails decision 1.
- **M-2 (copy on adopt)** gives separate progress by **duplicating the definition**. That conflicts
  with "should not need to be duplicated".
- **M-3 (template + enrolment)** is the only mechanism that satisfies all three at once.

So the roadmap question isn't fully open. It is really this:

> **Are roadmaps a shared resource like guides (→ M-3), or are they the learner's own plan, made *from*
> a source when a context adopts it (→ M-2, a deliberate exception to "no duplication")?**

**[Decision] already on record that bears on this:** D6 says "Guide chapters are not roadmap topics.
**The roadmap stays the learner's own plan.**" That supports the second reading. It was written before
Areas existed, so it is evidence, not an answer.

---

## 3. What an Area can do

The PO's position: an Area supports a **defined set** of capabilities, with resources enabled where
appropriate, not every resource and activity type.

### 3.1 How "enabled" should work [Proposal]

- **The product fixes the set of capabilities an Area can have** (the table below).
- **Within that set, a capability is available only when something real is associated**: a roadmap, a
  pack with chapters, a pack with scenarios, a pack with a lab. This is the existing rule: "capabilities
  come from the live record, never a hand-set flag" (CLAUDE.md, Phase 1; `services/capabilities.ts`
  derives `studyGuide`, `scenarios` and `learningLab` from the attached packs).
- **The navigation needs no new mechanism.** **[Fact]** `isNavKeySupported` (`navigation.ts:107`)
  already turns a capability profile into enabled or disabled entries, with the "not configured for"
  tooltip (rule 13). An Area would supply its own profile.

So "explicitly enabled" means *the learner associates a resource*, never *the learner flips a
switch*.

### 3.2 The capability set

| Capability | In an Area? | Available when | Activity recorded on | Notes |
|---|---|---|---|---|
| Roadmaps | **Yes** | A roadmap is associated (or owned, under M-2) | The Area | Per §4 |
| Study guides | **Yes** | An associated pack has chapters | — (no reading progress, D6) | The version rule is decision 5 |
| Scenarios | **Yes** | An associated pack has written scenarios | The Area (attempts) | Constraint A |
| Learning Labs (pack labs: ADF, Kafka, Databricks) | **Yes** | An associated pack carries a lab | The Area (runs) | Lab eligibility today = a pack on the chosen context (`hasLabPack`) |
| Lakehouse Lab | **Open** (decision 8) | — | — | Tied to the `databricks` slug (D11); the journal has no owner column |
| Workspace and Evidence | **Yes** | Always | Read models scoped to the Area | Never states readiness (Phase 6) |
| Say-it answers from scenarios | **Open (new decision 11)** | — | The Area's own saved questions, or not saved | Scenarios have a Say-it lens per role (D7). Saving needs a scope |
| Interview hub / rounds | **No (v1)** | — | — | Interview Preparation is deferred (decision 7) |
| Practice questions, question bank, mocks, readiness | **No** | — | — | They need a certification's bank and pass mark (R5). Questions belong to certifications |
| Topic demonstrations | **Yes, with roadmaps** | — | The Area's roadmap progress | The only way a topic completes (D4 of the learning journey) |
| System Design Studio, Design Reviews | **No** | — | — | Owned by the `system-design` slug rule |
| Roles | **No** | — | — | A separate workflow (D8) |

**[Inference]** That is five things an Area can hold (roadmaps, guides, scenarios, pack labs, its
Workspace and Evidence) and one open question (Say-it saving). It holds nothing that scores. That
keeps an Area a learning space, not a second kind of certification.

### 3.3 What an Area shows

- **Empty Area:** "Add a guide" (from the guide catalogue), "Add or import a roadmap", "Create a
  track in this Area". No percentages and no readiness. This meets the review's condition that an
  empty Area offers useful actions.
- **Area with material:** its roadmaps with *the Area's own* progress; its guides; its scenarios and
  labs with *the Area's own* attempts; its tracks, each with its own headline (a readiness verdict for a
  certification, read from the readiness API, never recomputed).
- **Inside a track (Constraint C):** every inherited item carries "from Azure", its version, and
  "your progress here". Where the same item was practised in the Area, it shows "also practised in
  Azure", as a link, never merged into the track's figures.

### 3.4 Consequences to check

- **Deleting an Area (decision 10).** Unlinking its activity, as subject delete does today
  (`subject_service.delete` sets `subject_id` to NULL), would put those attempts into the "no
  preparation" scope. **[Fact]** `test_an_attempt_list_with_no_preparation_returns_only_unowned_attempts`
  treats that scope as the Chart Sandbox's. A deleted preparation's attempts already land there today,
  so this is consistent, but it is worth deciding knowingly.
  - **Option:** keep a deleted Area's activity under a labelled "from a deleted Area" group.
- **A certification in an Area (decision 9)** sees the Area's guides, scenarios and labs. Its own
  scenario and lab activity is recorded on the certification (Constraint A). Its readiness still comes
  from its mocks only.

---

## 4. The roadmap lifecycle, evaluated

### 4.1 What a roadmap holds today, split into curriculum and activity

**[Fact]** from `backend/app/models/roadmap.py`:

| Table | Curriculum (could be shared) | Learner activity or plan (per context) |
|---|---|---|
| `roadmaps` | `title`, `description`, `source_filename`, `sheet_layout` | `subject_id` (owner), **`start_date`, `weekly_hours_budget`** (the schedule), `is_archived` |
| `roadmap_phases` | `name`, `order_index` | — |
| `roadmap_topics` | `title`, `learning_objective`, `success_criteria`, `estimated_hours`, `order_index` | **`status`, `progress_percentage`, `started_at`, `completed_at`, `evidence_notes`** |
| `roadmap_resources` | `purpose = reference` sheets | **`purpose = plan` sheets**: the importer marks a sheet "plan" when its headers name hours, status or dates (`roadmap_import_service.py:57-76`). These are learner tracking grids inside "content" |
| `topic_demonstrations` | — | All of it (evidence, append-only) |
| `topic_guide_sections` | `title`, `body`, `example`, `common_mistake`, `check_question`, `check_answer`, `source`, `generated_by` | **`edited_at`** (the learner changed it), **`read_at`** |

**[Fact]** Topic state has one write path: `_reconcile_topic_state` and `_stamp_transition_times` in
`roadmap_service.py`. A demonstration is "the only way a topic reaches completed"
(`record_demonstration`). The plan editor (`save_plan`) reshapes phases without deleting topics,
because "a topic's status, notes and demonstrations are evidence".

### 4.2 M-2 and M-3 compared

| | **M-2 Copy on adopt** | **M-3 Template + enrolment** |
|---|---|---|
| Separate progress per context (Constraint A) | Yes | Yes |
| No duplicated definition (decision 1) | **No.** Each context has its own copy | Yes |
| The learner edits the curriculum (rename a topic, reorder, add) | Changes only that copy; the copies drift | Changes it **for every context**. One plan, which is mostly what a single author wants |
| Deleting a topic that has progress in another context | Not possible (copies are separate) | **Needs a new rule**: refuse, or warn with each context's evidence listed. A topic delete cascades to its demonstrations today |
| Schedule (`start_date`, budget) | Per copy | Moves to the enrolment |
| Plan sheets (`purpose = plan`) | Copied with the roadmap | **Must move to the enrolment, or be copied per enrolment.** A tracking grid can't be shared |
| Topic guide sections | Copy them, or start empty | **Must be split** (§4.3) |
| Pack alignment (`linked_pack_for_roadmap` reads `roadmap.subject_id`) | Per copy's owner | Per enrolment's context |
| "Next topic" (`services/roadmapNext.ts`) | Per copy | Per enrolment |
| URLs (`/roadmaps/:id/topics/:topicId`, and its `demonstrate` and `guide` pages) | Unchanged | Gain an enrolment (or context) part, or resolve it from the selected context |
| Code that reads progress or ownership **[Fact]** | Unchanged, plus one copy action with a provenance link | About 15 backend services (among them `home_service`, `evidence_service`, `workspace_service`, `portfolio_sources`, `notification_service`, `profile_service`, `search_service`, `content_pack_service`, `roadmap_import_service`, `topic_title_repair_service`, `subject_service`) and about 18 non-test frontend files |
| Isolation tests | Unchanged (a copy is just another owned roadmap) | The matrix needs enrolments as a new axis |
| Data migration **[Fact]** | None | Each existing roadmap becomes a definition plus one enrolment. 414 topics, none with progress, 0 demonstrations, 596 guide sections |
| Reversibility | Easy (stop offering "copy") | Hard once two enrolments share a definition |

### 4.3 Guide sections under M-3

A guide section is curriculum *and* learner data. The options:

- **G-1, shared text.** Sections belong to the definition. Only `read_at` moves to the enrolment.
  A learner's edit changes the text for every context, still labelled by `source` and `edited_at`.
  - Fits a single author. Keeps the "AI-written stays labelled" honesty rule.
- **G-2, per enrolment.** Each context has its own sections (copied on enrolment).
  - That brings back the duplication M-3 was meant to avoid.
- **G-3, shared base with per-enrolment overrides.**
  - The most flexible option, and the most complex. No current need.

**[Proposal]** If M-3 is chosen, G-1. `read_at` is "deliberately not evidence", so moving it costs
little.

### 4.4 A third option worth naming: two kinds of roadmap

- **M-4.** *Built-in* roadmaps would ship as versioned repo files, like packs: definition in a file,
  enrolment in the database. That is M-3 for them. *Learner-imported* roadmaps would stay single-owner
  rows that can be copied (M-2).
- **[Fact]** The source workbooks already sit in `docs/research/`
  (`ADF_Master_Roadmap.xlsx`, `Databricks_Data_Engineering_Mastery_Roadmap.xlsx`). Packs already carry
  "Roadmap alignment" blocks.
- **[Inference]** M-4 matches the pack model where content is curated, and the "learner's own plan"
  reading (D6) where it isn't. The cost is two roadmap kinds, so the learner has to understand why one
  roadmap can be shared and another can only be copied.

### 4.5 Leaning [Proposal, not a recommendation]

> **Superseded by the PO's preference (2026-11-02): M-3.** The PO wants an edit made in one context
> to show in every context. The lifecycle rules under M-3 are in §7.

**If roadmaps are a shared resource** (decision 1 applied fully), the case is for **M-3 with G-1**.
It is the only mechanism that satisfies the PO's three constraints without exceptions. It is also the
largest change in this whole design: about 15 backend services, about 18 frontend files, the URL shape,
and a new isolation axis. Its data migration is trivial today because nothing has progress yet.

**If roadmaps are the learner's own plan** (D6), the case is for **M-2**. Decision 1 is honoured for
packs, and roadmaps are a stated exception with "made from" provenance.

What should decide it is one learner behaviour the repository can't show **[Unknown]**: when the
learner edits a roadmap in one context, should the edit appear in the other contexts? If yes, M-3; if
no, M-2.

---

## 5. Decisions this document adds or sharpens

| # | Decision | Options | Note |
|---|---|---|---|
| 3a | Are roadmaps a shared resource or the learner's own plan? | Shared (→ M-3) / own plan (→ M-2) / both kinds (→ M-4) | Decides decision 3 (§2) |
| 3b | An edit in one context: shared or local? | Shared / local | The behavioural test for 3a (§4.5) |
| 3c | Deleting a topic that has progress in another context (M-3 only) | Refuse / warn and list / allow | New rule |
| 4 | Guide sections under M-3 | G-1 / G-2 / G-3 | Proposal: G-1 |
| 11 (new) | Say-it answers from scenarios done in an Area | Saved to the Area / not saved / saved to the shared library | D7 saves them against the preparation today |
| 12 (new) | A deleted Area's activity | Into the "no preparation" scope (as subjects today) / a labelled "deleted Area" group | §3.4 |
| 13 (new) | Fix the Area capability set (§3.2) as the v1 scope | Accept / change | Anything outside it is a later product decision |

Still open, as the PO listed: 5 (version inheritance), 6 (the D1 replacement wording, once C is
formally approved), 7 (deferred), 8 (Lakehouse Lab).

---

## 6. Evidence read for this document

- `backend/app/models/roadmap.py` (all five tables)
- `backend/app/services/roadmap_service.py`: `_reconcile_topic_state`, `_apply_topic_update`,
  `save_plan`, `record_demonstration`, `build_schedule`
- `backend/app/services/roadmap_import_service.py:57-76` (the plan-sheet rule)
- The progress and ownership reader count: `grep` for `RoadmapTopic.status`,
  `RoadmapTopicStatus` comparisons, `progress_percentage`, `completed_at` and `Roadmap.subject_id` in
  `backend/app` (excluding models; two `learning` matches are attempts, not topics), and for topic
  status literals, `progress_percentage`, `in_progress_count` and `completed_count` in `frontend/src`
  (excluding tests)
- `frontend/src/components/common/navigation.ts:107` (`isNavKeySupported`)
- `docs/implementation/skills-and-content-packs-plan.md` §1 (D6, D7)
- `backend/tests/test_phase8_isolation_matrix.py` (read for the previous document)

---

## 7. Roadmap lifecycle rules under M-3 (historical proposals)

> **Historical. Superseded by §0.** M-3 and its lifecycle rules are settled product decisions
> (§0.1 decisions 3 and 13-18, §0.2, §0.5). The engineering implementation remains subject to the
> specification and the approval gates (§0.4). The text below is the original proposal, kept as the
> record.

**Status:** M-3 is the PO's preferred direction (2026-11-02). It is not approved for implementation.
Every rule below is a **[Proposal]** unless it is marked otherwise.

**Terms used here.** A *definition* is the shared curriculum. An *enrolment* is one context's use of
it: an Area's or a Track's, holding that context's progress. The learner never sees the word
"enrolment". They see "your progress in Azure".

### 7.1 The PO's agreed split

| Shared (the definition) | Per context (the enrolment) |
|---|---|
| Phases and topics, their order | Topic status, progress %, started and completed dates |
| Learning objectives, success criteria, estimated hours | Demonstrations (and their spaced-recheck state), `evidence_notes` |
| Reference sheets (`purpose = reference`) | Start date, weekly-hours budget, the projected schedule |
| Guide-section text (G-1) | Guide-section read dates |
| Title, description, source workbook | Archive state in that context (§7.5) |

**Gaps in that split that need a rule:**
- **Plan sheets** (`purpose = plan`) are tracking grids, so they are not shared content (§4.1). Rule 7.6.
- **Skipped** ("I already know this") is a status, so it is per context like every other status.
  Skipping a topic in Azure doesn't skip it in ADF.

### 7.2 Topic deletion: protect evidence in every enrolment

**[Fact] Today there is no backend guard.** `RoadmapService.delete_topic` and `delete_roadmap` delete
straight away. A topic's demonstrations go with it (`ondelete="CASCADE"` on `topic_demonstrations`),
and its guide sections carry the same CASCADE rule. Whether the screen asks for confirmation first was not checked. Under
M-3, one delete would reach every context's evidence, so a guard becomes necessary.

**Rule 7.2.** What happens depends on whether any enrolment holds evidence for the topic. Evidence
means a status other than not started, a demonstration, or `evidence_notes`.

| Situation | Behaviour |
|---|---|
| **No enrolment has evidence** | Delete, after a normal confirmation that names the contexts using the roadmap. |
| **Some enrolment has evidence** | No delete. The learner is offered **Retire** instead. |
| **Retired topic** | Leaves the curriculum for every context. It is out of every progress denominator, as Skipped is out of one context's today (`RoadmapService.build_progress`), and the next-topic rule never offers it. Every enrolment keeps its evidence, shown under "Retired topics". Can be restored. |
| **Hard delete of a topic with evidence** | Only through a typed confirmation, as preparation delete works. It lists each context and what it would lose. |

The same rule applies to deleting a **phase**. That is already safe: `save_plan` moves a removed
phase's topics to a phase the learner chooses and never deletes them. It applies to deleting a whole
**roadmap definition** as well: retire it, or confirm by typing its title.

### 7.3 Editing shared content: the warning rule

**Rule 7.3a, when to warn.** Warn only when the definition is used by **more than one context**.
With a single context there is nothing to warn about, and a warning would be noise.

**Rule 7.3b, what the warning says.** It names the contexts, never just a count: "This changes the
text in Azure, ADF and Azure Data Engineering." Then **Save for all** or **Cancel**. G-1 has no
"just here" option. A personal note for one context belongs in that context's `evidence_notes`, and
the warning says so.

**Rule 7.3c, which edits it covers.** Every write to shared content:
- guide sections: add, edit, delete, and AI drafting (`draft_with_ai` appends sections);
- topics: rename, reorder, add;
- phases: rename;
- learning objectives and estimated hours;
- the Phase 7 repair actions, title repair and course-lesson relabel. Their preview screens add the
  list of contexts.

**Rule 7.3d, success criteria are special.** A demonstration is the learner's attempt against the
criterion *as it stood then*. **[Fact]** `topic_demonstrations` doesn't store the criterion. So an edit
today silently changes what past evidence was measured against, and under M-3 it does so in every
context. **[Proposal]**
- Snapshot the criterion text on each new demonstration.
- When a criterion that already has demonstrations in any context is edited, warn: "Past
  demonstrations keep the criterion they were judged against." Earlier demonstrations show that
  snapshot.

This is the same provenance principle as pinned pack versions (D4).

**Rule 7.3e, provenance labels survive.** An edited AI-written section stays labelled as AI-written
and edited (`source` and `edited_at`, as today), for every context.

### 7.4 Associating and unassociating a roadmap

- **Associate** creates an enrolment with no progress in that context. There is at most one
  enrolment per (definition, context).
- **Inherited roadmaps don't create enrolments by themselves.** A track inside Azure sees Azure's
  roadmap as "from Azure", read-only, with Azure's progress shown as "your progress in Azure". To
  work on it in the track, the learner picks **Start here**, which creates the track's enrolment.
  **Nothing written from a track ever reaches the Area's enrolment.** This is Constraint C made
  concrete.
- **Unassociate** a context that has evidence archives the enrolment, so nothing is lost (Constraint B
  and decision 10). Associating again **revives the same enrolment**. It doesn't create a second one,
  which would split one history in two.
- **Unassociate** a context with no evidence removes its enrolment.
- **A definition used by no context** stays in a labelled "not used anywhere" group. This is today's
  "not linked" group for unassigned roadmaps.

### 7.5 Archive

- **Archive in one context** (per enrolment): hidden there, kept, and every other context is
  unaffected. This replaces today's `roadmaps.is_archived` for the common case.
- **Retire a definition** (§7.2) is the "everywhere" action.

### 7.6 Plan sheets

**Rule 7.6.** A plan sheet belongs to the **enrolment that imported it**. A new enrolment of the same
definition starts without one: its topic progress is its tracker. The learner can copy a plan sheet
into another context explicitly. A plan sheet is never shared, because its cells are one context's
tracking.

### 7.7 Import and data migration

- **Importing a workbook** creates a definition and an enrolment in the context it was imported into.
  Importing with no context creates a definition only (the "not used anywhere" group).
- **Migrating existing rows [Fact-based]:**
  - Each roadmap linked to a preparation becomes a definition plus one enrolment for that preparation.
  - The unassigned "Storage FileSystems…" roadmap becomes a definition with no enrolment.
  - Nothing has progress (0 of 414 topics, 0 demonstrations), so no learner state is moved or
    interpreted.
  - **No guide read dates exist in the audited database** (0 of 596, Gate 1, §0.4). The migration
    creates per-enrolment read-state support but moves no existing read dates.
- **The pack alignment** (`linked_pack_for_roadmap`) is resolved per enrolment, from the pack pinned
  in *that* context. The same definition can then map to v2 chapters in one context and v3 in another.
  This ties to decision 5, version inheritance.

### 7.8 Rules confirmed by the PO's table

| Action | Behaviour | Where the rule lives |
|---|---|---|
| Rename a topic | Reflected in every context | Definition; warning 7.3 |
| Add a topic | Available in every context, not started in each | Definition; warning 7.3 |
| Complete a topic in Azure | Doesn't complete it in ADF | Enrolment |
| Demonstrate a topic in Databricks | Doesn't complete it in Azure | Enrolment |
| Change weekly study hours | That context only | Enrolment |
| Read a guide section in one context | Not marked read elsewhere | Enrolment (G-1) |
| Delete a topic | Protects evidence in every enrolment | Rule 7.2 |

### 7.9 Still open after this section

> **Superseded.** Every item below is closed by §0.1 and §0.5. Kept as the record.

| # | Decision | Proposal |
|---|---|---|
| 3c | Topic deletion when evidence exists | Retire by default; hard delete only by typed confirmation (7.2) |
| 3d | Snapshot success criteria on demonstrations | Yes (7.3d) |
| 3e | Warning only when there are 2+ contexts, naming them | Yes (7.3a-b) |
| 3f | Inherited roadmap: read-only until "Start here" | Yes (7.4) |
| 3g | Re-association revives the archived enrolment | Yes (7.4) |
| 3h | Plan sheets stay with the importing enrolment | Yes (7.6) |
| 4 | G-1 | Pending the PO's confirmation |
| 5 | Pack version per context (affects 7.7's alignment) | Open |
| 13 | The v1 Area capability set (§3.2) | Pending finalisation |

**Evidence added for §7:** `RoadmapService.delete_topic` and `delete_roadmap` (no evidence check);
`TopicGuideService.draft_with_ai`, `update_section` and `delete_section`; the `TopicDemonstration`
columns (no criterion snapshot); `save_plan`'s docstring; `build_progress` (Skipped leaves the
denominator).
