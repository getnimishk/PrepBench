# Domains: Architecture and Implementation Specification v1.0

**Status: approved by the product owner (2026-12-08): Gates 2 and 3 are closed; phase A may start.** This is the *Learning Areas Architecture & Implementation
Specification v1.0* that `learning-areas-scope-and-roadmaps.md` §0.4 asks for. It closes **Gate 2**
(schema and migration design) and **Gate 3** (repository-wide impact analysis) once the product owner
approves it. Implementation (Gate 5) starts only after that approval.

**What it is based on:**
- The frozen decision register: `learning-areas-scope-and-roadmaps.md` §0, decisions 1-21, rules
  §0.2, findings §0.3, review resolutions §0.5. **Where this document and §0 differ, §0 wins**, and the
  difference is a defect in this document.
- The repository at `main` @ `66e82cd`.
- The learner's data as read on 2026-12-08 from a temporary copy of the database (CLAUDE.md rule 1),
  through the Domains prototype's snapshot script.
- The design reference: `prototypes/domains-v2` (Gemini's), minus four parts: the rewritten Kafka v2
  chapter 8, the two extra Kafka Lab experiments, the global Study Library (decision 20), and the
  shared chapter read mark (decision 21).

Labels: **[Fact]** checked in the repository or the data; **[Rule]** from §0; **[Design]** decided
here, open to review; **[Open]** needs a product decision before implementation (§13).

---

## 1. Terms

| Term | Meaning | In code |
|---|---|---|
| **Domain** | The learner's name (2026-11-04) for a Learning Area: a broad subject you can work in | Table `learning_domains`, column `learning_domain_id`, API parameter `learning_domain_id`, TypeScript `LearningDomain` |
| **Track** | An existing preparation: a skill or a certification | Table `subjects` (unchanged name), column `subject_id` |
| **Context** | A Domain or a Track: the place where you work and where activity is recorded | `ContextRef = {kind: 'domain' \| 'track', id}` |
| **No context** | Neither. Today's "no preparation" scope (the Chart Sandbox, the shared interview library) | Both columns NULL |
| **Definition** | Shared content: a roadmap (with its phases, topics, shared guide sections) or a built-in pack (a repo file, D3) | `roadmaps.*`; `pack_id` |
| **Association** | "This content is available in this context" | `context_pack_pins`, `roadmap_associations` |
| **Enrolment** | "This context is working through this roadmap": the owner of all roadmap progress | `roadmap_enrolments` |
| **Effective pack** | The pack version a context reads, after inheritance (decision 5) | Derived, never stored |

**[Design] Why `learning_domain`, not `domain`.** "Domain" already means something else in four places:
- exam domains: `questions.domain`, readiness domain floors, `InsightsDomainPage`;
- `design_reviews.domain`;
- `system_design_prompts.domain`.

A column called `domain_id` would be read as an exam domain. The interface says **Domain**; the code
says **learning domain**.

---

## 2. Scope

**In v1:**
- the Domain entity;
- Track membership;
- pack pins on Domains with Track overrides;
- M-3 roadmaps: shared definitions, per-context enrolments, progress, demonstrations with criterion
  snapshots, retirement;
- G-1 guide sections with private learner sections;
- chapter read marks;
- Domain-scoped scenario attempts, lab runs, Say-it answers, Workspace and Evidence;
- the Domain's Home, picker and capabilities;
- the migration and its recovery plan.

**Not in v1:**
- updating a definition from a workbook (§0.5 Issue 5, deferred to v2);
- an Interview hub, question bank, mocks, readiness, System Design Studio, Roles or Lakehouse Lab in a
  Domain (decision 12);
- a global Study Library (decision 20);
- the existing open gaps that this work does not widen:
  - the unscoped recordings list;
  - system design attempts with no owner;
  - the Lakehouse journal listed by pack.

---

## 3. Where each decision is implemented

| Decision or rule | Section |
|---|---|
| 1 Hybrid grouping, no generic platform; finding g | 4.1, 4.2 |
| 2 A Domain is an independent context | 5, 6 |
| 3 M-3 | 4.2 (enrolments, topic progress), 6.4 |
| 4 G-1, Issue 2 | 4.2 (section reads), 4.3 (sections), 6.7 |
| 5 Pin inheritance; findings b, c; Issue 3 | 4.2 (pins), 6.2 |
| 6 D1 replaced: no pack on a certification | 6.2 |
| 8 Lakehouse stays on the skill | 6.9 |
| 9 Certification in a Domain without a skill | 6.1 |
| 10 Tombstone; finding h; Issue 6 | 4.4, 6.1 |
| 11, 19 Say-it per context; finding d | 4.3, 6.10 |
| 12 Domain capability set | 6.13, 7 |
| 13 Delete or retire | 6.6 |
| 14 Criterion snapshots | 4.3 (demonstrations), 6.4 |
| 15 Shared-edit warning; finding e | 6.5 |
| 16, 17, Issue 4 Available, active, Start here, re-association | 6.3 |
| 18 Plan sheets and schedule per context | 4.2 (enrolment), 4.3 (resources) |
| 20 No global library; version preview | 6.2 |
| 21 Chapter read marks | 4.2, 6.8 |
| 22 Deleting a Track deletes its enrolments | 4.2 (enrolments), 4.4, 6.6, 7, 10.1 |
| §0.2 uniqueness, referential integrity, phases, 15 tests | 4.5, 10, 12 |
| §0.3 f migration safety | 9 |
| §0.5 engineering requirements | 5, 6.5, 10 |

---

## 4. Data model (Gate 2)

### 4.1 Principles

1. **[Design] Add; never rewrite existing rows in place.** Existing tables keep their names and their
   `subject_id`. A Domain-scoped row sets `learning_domain_id` instead. No existing attempt, interview
   question or mock is touched by the migration.
2. **[Rule] Explicit foreign keys for the context**, never a polymorphic column:
   - every context-owned row carries `subject_id` and `learning_domain_id`, both nullable, both real
     foreign keys;
   - **"Exactly one"** applies where a context is mandatory (pins, associations, enrolments, chapter
     reads);
   - **"At most one"** applies where "no context" is legitimate (attempts, interview questions, the
     change log).
3. **[Rule] Definitions stay concrete** (finding g): a pin names a `pack_id` and version; an association
   names a `roadmap_id`. There is no generic resource table.
4. **[Rule] Stable ids**, never titles, for definitions, topics and enrolments.
5. **[Design] Legacy columns are kept, unread, for one release** and dropped in a later cleanup release:
   - `roadmaps.subject_id`, `is_archived`, `start_date`, `weekly_hours_budget`;
   - the five progress columns on `roadmap_topics`;
   - `topic_guide_sections.read_at`;
   - the table `subject_content_packs`.

   Nothing reads or writes them after the migration. Keeping them costs nothing and makes a rehearsal
   comparison easy. They are **not** a rollback path: rollback is the backup (§9.6).

### 4.2 New tables

All timestamps are naive UTC, as everywhere in the schema.

**`learning_domains`**

| Column | Type | Notes |
|---|---|---|
| `id` | integer PK | Never reused while the row exists. A tombstone keeps the row (finding h) |
| `name` | varchar(150), not null | Unique among live Domains, case-insensitive: partial unique index on `lower(name)` WHERE `deleted_at IS NULL`. **[Design]** Also refused when it equals a Track's name, and a Track can't take a live Domain's name, so the picker never shows two identical entries |
| `description` | varchar(300), null | |
| `display_order` | integer, default 100 | As `subjects.display_order` |
| `created_at` | datetime | |
| `deleted_at` | datetime, null | Set when tombstoned (decision 10). A tombstoned Domain is read-only |

**`context_pack_pins`** replaces `subject_content_packs`.

| Column | Type | Notes |
|---|---|---|
| `id` | integer PK | |
| `subject_id` | FK `subjects`, null, ON DELETE CASCADE | As today: a pin means nothing without its owner |
| `learning_domain_id` | FK `learning_domains`, null, ON DELETE CASCADE | A tombstone removes its pins in the service (Issue 6). CASCADE covers a hard delete |
| `pack_id` | varchar(50), not null | |
| `pack_version` | integer, not null | |
| `origin` | varchar(10), not null | `migrated` (a Track's pin from before Domains) or `learner` |
| `attached_at` | datetime | Copied from `subject_content_packs.attached_at` |

Constraints:
- `CHECK ((subject_id IS NULL) <> (learning_domain_id IS NULL))`;
- unique `(subject_id, pack_id)` and unique `(learning_domain_id, pack_id)`. NULLs don't collide, so
  each holds on its own side.

The certification rule (decision 6) is enforced in the service, because a CHECK can't read
`subjects.kind`.

**`roadmap_associations`**: availability (decision 16, Issue 4).

| Column | Type | Notes |
|---|---|---|
| `id` | integer PK | |
| `roadmap_id` | FK `roadmaps`, not null, ON DELETE CASCADE | An association is not content (constraint B) |
| `subject_id` / `learning_domain_id` | FKs, exactly one, ON DELETE CASCADE | |
| `created_at` | datetime | |

Unique `(roadmap_id, subject_id)` and `(roadmap_id, learning_domain_id)`.

**`roadmap_enrolments`**: one per (definition, context) (§0.2).

| Column | Type | Notes |
|---|---|---|
| `id` | integer PK | |
| `roadmap_id` | FK `roadmaps`, not null, ON DELETE **RESTRICT** | A definition with progress is retired, never deleted (decision 13). Hard delete removes enrolments explicitly first, after the typed confirmation |
| `subject_id` | FK `subjects`, null, ON DELETE **RESTRICT** | Deleting a Track deletes its enrolments (decision 22), but **explicitly, in the service**, inside the same transaction and after the typed confirmation (§6.6). RESTRICT stays as the safety net: a delete that skips the service fails instead of losing progress silently |
| `learning_domain_id` | FK `learning_domains`, null, ON DELETE **RESTRICT** | A Domain with enrolments is tombstoned, never hard-deleted |
| `archived_at` | datetime, null | NULL = active. Deactivating, unassociating with evidence and tombstoning set it; Start here clears it (decision 17) |
| `start_date` | date, null | Schedule, per context (decision 18) |
| `weekly_hours_budget` | float, null | Per context (decision 18) |
| `created_at`, `updated_at` | datetime | |

Constraints: exactly one context (CHECK); unique `(roadmap_id, subject_id)`; unique
`(roadmap_id, learning_domain_id)`.

**`topic_progress`**: the M-3 progress, one row per (enrolment, topic).

| Column | Type | Notes |
|---|---|---|
| `id` | integer PK | |
| `enrolment_id` | FK `roadmap_enrolments`, not null, ON DELETE CASCADE | |
| `topic_id` | FK `roadmap_topics`, not null, ON DELETE RESTRICT | Retired topics keep their rows (§0.2) |
| `status` | enum as `RoadmapTopicStatus`, not null | |
| `progress_percentage` | integer, not null, default 0 | |
| `started_at`, `completed_at` | datetime, null | |
| `evidence_notes` | text, null | |
| `updated_at` | datetime | |

Unique `(enrolment_id, topic_id)`. **[Design]** A missing row means "not started, 0%". Rows are
created on the first write, with the `IntegrityError` pattern (CLAUDE.md testing checklist, item 5).
The migration creates rows only where the legacy columns differ from the default (§9.4).

**`section_reads`**: per enrolment (decision 4, Issue 2).

`id`; `enrolment_id` (FK, CASCADE); `section_id` (FK `topic_guide_sections`, CASCADE); `read_at`.
Unique `(enrolment_id, section_id)`. Undo deletes the row.

**`chapter_reads`**: decision 21.

`id`; `subject_id` / `learning_domain_id` (exactly one, CASCADE); `pack_id`; `pack_version`;
`chapter_id` (varchar(100)); `read_at`. Uniqueness is two **partial unique indexes** (PR #125
review), because SQLite treats NULLs as distinct and one composite index over both context columns
would let a Domain (or Track) record the same chapter twice:
- `(subject_id, pack_id, pack_version, chapter_id) WHERE subject_id IS NOT NULL`;
- `(learning_domain_id, pack_id, pack_version, chapter_id) WHERE learning_domain_id IS NOT NULL`.

"Mark read here" uses the `IntegrityError` pattern, so a repeated or concurrent mark ends as one row.
Undo deletes the row. A tombstoned Domain keeps its rows (read-only).

**`curriculum_changes`**: the change log (§0.5).

| Column | Notes |
|---|---|
| `id` | |
| `roadmap_id` | FK, RESTRICT |
| `topic_id`, `section_id`, `phase_id` | Nullable FKs, SET NULL |
| `field` | e.g. `success_criteria`, `title`, `body`, `retired`, `restored`, `shared` |
| `old_value`, `new_value` | text |
| `revision_after` | The topic's or section's revision after the change |
| `subject_id` / `learning_domain_id` | FKs, SET NULL. At most one, enforced by `CHECK (subject_id IS NULL OR learning_domain_id IS NULL)` (PR #125 review; a new table, so a CHECK needs no rebuild). NULL/NULL = edited outside any context (the Roadmaps page with nothing chosen) |
| `changed_at` | |

PrepBench has no accounts, so the log records the context, not a user (§0.5).

**`schema_migrations`**: the once-only marker (§9.3).

`name` varchar(100) PK; `applied_at` datetime; `detail` JSON (the counts the step verified).

### 4.3 Changed tables

| Table | Change | How (SQLite) |
|---|---|---|
| `subjects` | `+ learning_domain_id` FK `learning_domains`, null, ON DELETE SET NULL, indexed. A Track is in at most one Domain | `ALTER TABLE ADD COLUMN ... REFERENCES` (allowed with a NULL default; foreign keys are on, `database.py:20`) |
| `roadmaps` | `+ retired_at` datetime null; `+ revision` integer not null default 1. `subject_id`, `is_archived`, `start_date`, `weekly_hours_budget` become legacy | `ADD COLUMN` |
| `roadmap_phases` | `+ revision` integer default 1 | `ADD COLUMN` |
| `roadmap_topics` | `+ retired_at` datetime null; `+ criterion_revision` integer not null default 1; `+ revision` integer not null default 1. The five progress columns become legacy | `ADD COLUMN` |
| `topic_demonstrations` | `+ enrolment_id` FK not null; `+ criterion_text` text not null; `+ criterion_revision` integer not null; `topic_id` changes from CASCADE to **RESTRICT** (retired content is protected, §0.5) | **Table rebuild** inside the migration transaction (create new, copy, drop, rename), because SQLite can't change an FK or add a NOT NULL column without a default. **[Fact]** 0 rows today |
| `topic_guide_sections` | `+ enrolment_id` FK `roadmap_enrolments` null, ON DELETE RESTRICT: NULL = shared with the definition, set = private learner section (Issue 2). `+ revision` integer default 1. `read_at` becomes legacy | `ADD COLUMN`; trigger: `enrolment_id` may be set only when `source = 'learner'` |
| `roadmap_resources` | `+ enrolment_id` FK null: NULL = a reference sheet (shared), set = a plan sheet (per context, decision 18) | `ADD COLUMN`; trigger: `purpose = 'plan'` requires `enrolment_id`. **[Fact]** 0 plan sheets today (Gate 1) |
| `learning_attempts` | `+ learning_domain_id` FK null, ON DELETE RESTRICT, indexed | `ADD COLUMN`; triggers refuse a row with both set |
| `interview_questions` | `+ learning_domain_id` FK null, ON DELETE RESTRICT, indexed. New unique partial index `(source_ref, learning_domain_id) WHERE learning_domain_id IS NOT NULL` | `ADD COLUMN`; trigger refuses both set; the existing `(source_ref, subject_id)` index is unchanged |

**[Design] Why triggers on existing tables.** SQLite can't add a table-level CHECK to an existing
table without a rebuild. Rebuilding `learning_attempts` or `interview_questions` would rewrite the
learner's history to gain a constraint. A `BEFORE INSERT` and a `BEFORE UPDATE` trigger give the same
guarantee with no data movement. New tables use real CHECK constraints.

### 4.4 What happens on delete, retire and tombstone

| Event | Pins, associations | Enrolments, progress, demonstrations, reads | Attempts, Say-it | Change log |
|---|---|---|---|---|
| Domain tombstoned (has history) | Removed by the service | Enrolments archived, all kept | Kept, pointing at the tombstoned row (no SET NULL, never moved to "no context") | Kept |
| Domain hard-deleted (no history, confirmed) | CASCADE | None exist (RESTRICT guarantees it) | None exist (RESTRICT) | None exist |
| Track leaves its Domain | Its own pins stay | Enrolments that existed only through the Domain's associations are archived; re-entering restores them (decision 17, by analogy) | Unchanged | — |
| Roadmap retired | Associations stay; shown as retired | Kept; read-only | — | Logged |
| Topic retired / restored | — | Rows kept, never recreated (§0.2) | — | Logged |
| Topic hard-deleted (no evidence anywhere, or typed confirmation) | — | The service deletes the topic's progress, reads and demonstrations explicitly, listing each context's losses (decision 13), then the topic | — | Logged with the definition |
| Track deleted (decision 22; typed confirmation) | CASCADE (pins, associations, chapter reads) | **Deleted by the service, explicitly, before the Track row**: every enrolment of the Track, active or archived, with its progress, demonstrations, section reads, private sections and plan sheets. The confirmation lists each with its count. The Domain's own enrolments and every shared section are untouched | SET NULL, as today | Kept, context SET NULL |

### 4.5 Integrity, all enforced by the database

- Exactly one context: CHECK on the new context-owned tables (pins, associations, enrolments,
  chapter reads).
- At most one context: CHECK on `curriculum_changes` (new table); triggers on `learning_attempts` and
  `interview_questions` (existing tables, no rebuild).
- One row per context where both context columns are nullable: a separate unique index per side, so
  NULLs never defeat uniqueness (partial indexes on `chapter_reads` and `interview_questions`).
- One enrolment per (definition, context): unique indexes.
- One progress row per (enrolment, topic): unique index.
- Private section ⇒ learner-written; plan sheet ⇒ has an enrolment: triggers.
- Retired content is protected from cascades: RESTRICT on `topic_demonstrations.topic_id`,
  `topic_progress.topic_id` and `roadmap_enrolments.roadmap_id`.
- A tombstoned Domain can't be hard-deleted while history points at it: RESTRICT on every history FK.

---

## 5. The context resolver

**[Rule] One resolver**, used by every Domain or Track read and write (§0.5).

**Backend: `app/services/context_resolver.py`** (new).
- `resolve(subject_id, learning_domain_id) -> Context | None`:
  - both given: 400 ("choose a Domain or a Track, not both");
  - unknown id: 404, the same message as an unknown preparation today;
  - neither: `None`, which means "no context", **never "all"** (Phase 8).
- `Context` carries:
  - kind, id, display name;
  - `parent_domain` for a Track;
  - `is_tombstoned`;
  - `effective_packs()`;
  - `available_roadmaps()`;
  - `owns(row) -> bool`;
  - `filter(query, model)`, which appends the right `WHERE`, including "both NULL" for no context.
- `require_writable(context)`: 409 for a tombstoned Domain ("This Domain was deleted and is kept
  read-only").

**Ownership on every read and write [Rule].** This extends today's learning-attempt rule to every
context-owned row:
- a row owned by another context gets the same 404 as an unknown id;
- a client id held by another context gets 409, with none of its data;
- a row can never change context (PATCH of either column: 400).

**"No context" is not "a Domain" (finding d).** Every query that today means "no preparation" by
`subject_id IS NULL` must also require `learning_domain_id IS NULL`. Otherwise a Domain's rows leak
into:
- the Chart Sandbox list;
- the shared interview library, and with it every preparation's interview library and practice;
- the Workspace and Evidence "no preparation" panels.

**[Fact]** The places to change, from a search of the backend:

| File | Line(s) | Today |
|---|---|---|
| `repositories/learning_attempt_repository.py` | 28-29, 77 | attempts with no preparation |
| `repositories/interview_question_repository.py` | 26, 43, 57 | shared library |
| `services/interview_session_service.py` | 58-62, 161 | shared questions in sessions |
| `services/portfolio_sources.py` | 38, 44-45, 129 | Workspace/Evidence ownership |
| `services/workspace_service.py` | 52, 130 | no-preparation panel |
| `services/evidence_service.py` | 188 | no-preparation panel |
| `repositories/roadmap_repository.py` | 28 | unassigned roadmaps (becomes "no association", §6.3) |
| `services/search_service.py` | 110 | roadmaps for a preparation |
| `services/content_pack_service.py` | 241 | roadmap → pack link needs the roadmap's preparation |

All of them go through `Context.filter` instead of hand-written conditions, so this can't recur.

**Frontend.** `PreparationContext` gains `selected: ContextRef | null`, replacing `selectedId`:
- `selectedId` stays as a derived `number | null`: the Track's id, or `null` for a Domain;
- because it is null for a Domain, no Track-only screen silently treats a Domain as a Track;
- `usePreparation()` adds `domain`, `track` and `kind`.

Storage:
- **[Design]** a new key `prepbench.selectedContext` (`"t:6"`, `"d:3"`);
- the old key `prepbench.selectedPreparationId` is read once, converted to `"t:<id>"` and removed;
- a stored Domain that no longer exists, or is tombstoned, resolves to `null`, never to another
  context (Phase 4 stabilization).

---

## 6. Behaviour

### 6.1 Domains and Tracks

| Operation | Rule | Errors |
|---|---|---|
| Create Domain | Name and optional description. Creates nothing else: no pins, no roadmaps, no Tracks moved | 400 duplicate name (live Domains or a Track) |
| Rename, describe | Live Domains only | 409 if tombstoned |
| Put a Track in a Domain | Any skill or certification (decision 9). A Track is in at most one Domain. Moving between Domains = leave, then join | 409 if the Domain is tombstoned |
| Take a Track out | It becomes standalone. Its own pins and enrolments stay. Enrolments that existed only through the Domain are archived (§4.4) | — |
| Delete Domain | **Has history** = any enrolment, attempt, Say-it answer, chapter read or change-log row in it. Then it is tombstoned: pins and associations removed, enrolments archived, Tracks made standalone, `deleted_at` set. **No history**: hard delete after confirmation. The dialog lists exactly what happens (decision 10) | — |
| Read a tombstoned Domain | Everything read-only, under a "Deleted Domains" group. Never in "no context" | Writes 409 |

### 6.2 Packs and versions (decisions 5 and 6, findings b and c, Issue 3, decision 20)

- **Pin:** a Domain or a skill Track pins `(pack_id, version)`. A certification is refused with 400
  ("A certification reads guides through its Domain").
- **Effective pack for a Track:** its own pin if it has one (an explicit override); else its Domain's
  pin; else nothing. A certification has only the Domain's.
- **What every guide, scenario and alignment view shows** (constraint C): the effective version and its
  source, one of:
  - "from Azure · v2";
  - "own pin v2 (Domain: v3)";
  - "v2 · kept from before Domains" (for `origin = migrated`).
- **Upgrading a Domain's pin** is always explicit. Before confirming, the dialog:
  - lists every following Track ("moves to v3 too");
  - lists every Track with an override ("not affected");
  - says scenario checks start fresh under v3 and v2 attempts stay readable as "v2 history";
  - lab runs follow the same rule (Issue 3).

  This is the one place a Track's version changes because of another context (finding b).
- **Upgrading a Track's own pin:** as today.
- **Removing an override:** the Track follows its Domain again. The dialog says which version that is.
- **A standalone certification** shows "Add it to a Domain to read a guide" (finding c).
- **Preview (decision 20):** the version picker offers "Preview v3", a read-only reader built on the
  existing `GET /content-packs/{pack_id}?version=`. Nothing is recorded while previewing: no chapter
  reads, no attempts.

### 6.3 Roadmap availability and activation (decisions 16-17, Issue 4)

- **Available in a context:** associated with it, or, for a Track, associated with its Domain
  ("available from Azure").
- **Active:** the context has an enrolment that isn't archived.
- **Start here:**
  - creates the enrolment, or restores an archived one (decision 17);
  - is unique per (definition, context); two concurrent requests end as one enrolment;
  - an inherited roadmap is read-only in the Track until then (decision 16).
- **Several active roadmaps per context**, each with its own next topic from the single rule in
  `services/roadmapNext.ts`, applied per enrolment. There is no primary roadmap, and
  `services/roadmapChoice.ts`'s silent ranking is retired (Issue 4).
- **Deactivate:** archives the enrolment.
- **Unassociate:** archives that context's enrolment if it has evidence, and archives it anyway if not
  (cheap, restorable). Constraint B: content is never deleted.
- **Import a workbook** (Issue 5):
  - creates a new definition, warning first when one with the same `source_filename` exists, and
    offering "Associate the existing one" instead;
  - imported while a context is chosen, it is associated with that context, and the result screen
    offers **Start here**: nothing becomes active by itself;
  - imported with nothing chosen, it is a definition with no association.
- **The roadmap list (`GET /roadmaps`)** for a context returns the context's own associations, those
  inherited from its Domain, and definitions with no association. Each row carries its status there:
  `active`, `available`, `inherited`, `archived` or `unassociated`.
- **Topic → chapter links (Phase 7)** come from the **viewing context's effective packs**, at their
  effective versions, by title or the number a title states, never by position. This replaces "a pack
  attached to the roadmap's own preparation". With no context, a roadmap shows no chapter links.

### 6.4 Progress and demonstrations (decisions 3, 14)

- **[Rule] Every progress operation names its enrolment.** The URL carries it:
  `.../enrolments/{enrolment_id}/topics/{topic_id}/...`.
- The backend checks that the enrolment belongs to the context given and to that roadmap. Otherwise
  404.
- Setting status uses today's reconciliation rules (`RoadmapService._reconcile_topic_state`), applied
  to `topic_progress`.
- **Demonstrating** writes a `topic_demonstrations` row with:
  - its `enrolment_id`;
  - `criterion_text`, the topic's `success_criteria` at that moment;
  - `criterion_revision`.

  It never reads the criterion back from the topic afterwards (decision 14). The spaced-recheck state
  stays per row, as today.
- **[Rule] Completion is demonstration-only.** Finished practice changes a topic's recommended next
  step, never its status (CLAUDE.md, learning journey).
- **Schedules** (`/schedule`, plan dates, weekly budget) read the enrolment, not the definition
  (decision 18).

### 6.5 Shared curriculum edits (decision 15, finding e, §0.5)

- **Every shared edit carries the revision it was based on:** roadmap title or description, phases,
  topic title, objective, criterion and hours, and shared section text.
  - A stale revision gets **409**, with the current text, and the screen offers to reload.
  - Two tabs can no longer overwrite each other silently.
- **The warning.** When two or more contexts use the definition (associations, inheritance or active
  enrolments), the save first asks for confirmation, naming them. There is no "just here" option.
  - A criterion edit says older demonstrations keep their snapshot.
  - A topic rename that changes the mapped chapters says so, with the before and after chapters
    (finding e). The mapping is computed with `content_pack_service.chapters_for_topic_title` for each
    context's effective packs.
- A criterion edit increments `criterion_revision`.
- **Every shared edit writes a `curriculum_changes` row** with the context it was made from.

### 6.6 Delete, retire and restore (decision 13, §0.2)

- **No evidence in any context:** delete after confirmation. Evidence means progress beyond not
  started, demonstrations, reads or private sections.
- **Evidence somewhere:** the screen offers **Retire**. It keeps every row, hides the item from active
  views and shows it under "Retired".
- **Restore:** brings the item back with everything it had; nothing is recreated.
- **Hard delete with evidence:** only by typing the name, after a list of each context's losses.
- **A removed phase:** its topics move to another phase or are retired, chosen in the plan editor, as
  today.
- **Deleting a Track (decision 22):** the typed-name confirmation that already lists the Track's
  questions and mocks also lists, with counts, the roadmap enrolments (active and archived), topics in
  progress or completed, demonstrations, section reads, private sections, plan sheets, chapter reads and
  pins it will delete, and says that **archiving the Track keeps everything**. The counts come from
  `GET /subjects/{id}/delete-preview` (§7) and are rechecked at delete time through its
  `preview_token`; if they changed, the delete is refused (409) and the screen shows the new list. One
  transaction, in this order:
  1. delete the Track's private sections and plan sheets (their `enrolment_id` is RESTRICT);
  2. delete its demonstrations, then its enrolments (CASCADE removes `topic_progress` and
     `section_reads`);
  3. delete the Track as today (CASCADE removes pins, associations and chapter reads; attempts,
     Say-it answers and change-log rows have their `subject_id` set NULL).

  Roadmap definitions, shared sections and reference sheets are never deleted, and other contexts'
  enrolments of the same roadmap are untouched.

### 6.7 Guide sections (decision 4, Issue 2)

- `course` and `ai` sections belong to the definition and are seen everywhere. Editing one is a shared
  edit (§6.5) and keeps its label.
- A section the learner writes is **private to the enrolment it was written in** (`enrolment_id` set).
  - **Share with every context** clears `enrolment_id`, keeps the `learner` label, and logs it.
  - Sharing can't be undone in v1. Withdrawing a shared section is a delete, with the usual evidence
    rule.
- **Read** is per enrolment (`section_reads`) for both kinds. Reading is not evidence (as today,
  `TopicGuideSection` docstring).
- A Track reading a section of an inherited roadmap it hasn't started has no enrolment yet. The read
  button says "Start here to track your reading" and records nothing.

### 6.8 Chapter read marks (decision 21)

- On a built-in chapter, **Mark read here** writes `chapter_reads` for the current context and the
  effective version.
- Another context, or another version, shows it unread. Upgrading shows the new version's chapters
  unread, and v2 marks stay readable as history.
- A mark is activity, never evidence. It never changes a topic's status, and Evidence never counts it
  above "activity".
- **[Fact]** The app records no chapter reads today (`GuideChapterPage.test.tsx`: "only reads"), so
  this is new, and the migration moves nothing.

### 6.9 Scenario attempts and lab runs

- Allowed in a Domain whose effective packs include the pack, and in a Track as today. A certification
  in a Domain can run its Domain's scenarios and labs: the attempts are the certification's.
- **Attempt ids (finding h):**
  - scenario: `s<subjectId>:` stays for Tracks; a Domain uses `d<domainId>:`;
  - labs: the context segment of `ab:` / `kb:` / `dbl:` is `<subjectId>` for a Track and
    `d<domainId>` for a Domain;
  - the lab id pattern widens from `(\d+)` to `(d?\d+)`;
  - anchored patterns keep `dbl:` distinct from a Domain scenario id, and a test pins it.
- **Versioned (Issue 3):** keyed by pack version, never migrated. Old versions are readable as history.
- **Lakehouse Lab:** stays on the Databricks skill (decision 8). Its `lk:` ids and journal are
  unchanged.

### 6.10 Say-it answers (decisions 11, 19, finding d)

- Saved in the active context. A Domain's answer is a row with `learning_domain_id` set.
  `PUT /interview-questions/by-source` takes the context, and is unique per (`source_ref`, context).
- **A Domain has a read-only "Say-it answers" page** (decision 19): every answer saved there, with its
  scenario, role, version and date. It links to its Tracks that have an Interview hub.
- **A Domain's answers never appear in the shared library** or in any Track's library or practice
  (§5).

### 6.11 Workspace and Evidence

- `GET /workspace` and `GET /evidence` take a context. A Domain's view shows only rows owned by that
  Domain. It never merges a Track's rows and never adds them up (§0.5).
- Tombstoned Domains appear in a read-only "Deleted Domains" group.
- Evidence levels are unchanged (Phase 6). Chapter and section reads are activity.

### 6.12 Readiness

Unchanged, and certification-only. A Domain never computes or shows readiness or a percentage across
its Tracks (decision 12). A certification in a Domain keeps its own readiness from its own mocks
(acceptance test 13).

### 6.13 Capabilities

A Domain's profile is the frozen v1 set (decision 12), derived from its own data, as Phase 1 requires:
- `roadmap`: has an association;
- `studyGuide` and `scenarios`: from its effective packs' `chapter_count` and
  `written_scenario_count`;
- `learningLab`: when an effective pack has a lab;
- `workspace` and `evidence`: always;
- `sayItAnswers`: true when it has scenario packs or saved answers.

Everything else is false: `interview`, `certification`, `questionAvailability`,
`systemDesignStudio`, `lakehouseLab`.

A Track's profile is unchanged, except that its pack-derived flags read **effective** packs. That is
how CCDAK in the Apache Kafka Domain gains the Kafka guide, scenarios, lab and (through the scenarios'
Say-it questions) its Interview hub.

---

## 7. API

All new parameters are optional on read endpoints, so existing callers keep working until changed.
Both `subject_id` and `learning_domain_id`: 400.

| Endpoint | Change |
|---|---|
| `GET/POST /learning-domains`, `GET/PUT/DELETE /learning-domains/{id}` | **New.** DELETE returns what happened (`tombstoned` or `deleted`, with counts) |
| `PUT /subjects/{id}/learning-domain` | **New.** Body `{learning_domain_id: int \| null}` |
| `GET /learning-domains/{id}/content-packs`, `POST`, `PUT/DELETE .../{pack_id}` | **New**, mirroring the subject routes |
| `GET /contexts/pack-followers?learning_domain_id=&pack_id=` | **New.** The upgrade dialog's lists (§6.2) |
| `POST /subjects/{id}/content-packs` | Refuses a certification (400) |
| `GET /subjects/{id}/delete-preview` | **New** (decision 22). The counts the confirmation lists: questions, mocks, enrolments (active, archived), topics in progress or completed, demonstrations, section reads, private sections, plan sheets, chapter reads, pins, plus the attempts and Say-it answers that will be unlinked. Carries a `preview_token` (a hash of those counts) |
| `DELETE /subjects/{id}` | Body gains `preview_token`. If the counts no longer match it, **409** with the new preview and nothing deleted. `SubjectDeleteResult` replaces `roadmaps_unlinked` with the deleted enrolment counts above, and adds `interview_questions_unlinked` |
| `GET /roadmaps` | Takes a context. Rows carry `status_here` and `enrolment_id` |
| `POST/DELETE /roadmaps/{id}/associations` | **New.** Body or query: the context |
| `POST /roadmaps/{id}/enrolments` | **New**: Start here (create or restore). `DELETE` archives |
| `GET /roadmaps/{id}` | Takes a context. Returns the definition, plus that context's enrolment and progress, if any |
| `PATCH /roadmaps/{id}/enrolments/{eid}/topics/{tid}` | **Replaces** `PATCH /roadmaps/{id}/topics/{tid}` for progress fields |
| `.../enrolments/{eid}/topics/{tid}/demonstrations` (GET, POST) | **Replaces** the topic-level routes |
| `.../enrolments/{eid}/schedule`, `PUT .../enrolments/{eid}/plan-dates` | **Replaces** the schedule part of `/schedule` and `/plan`. `PUT /roadmaps/{id}/plan` keeps the shared parts (title, phases) |
| `PATCH /roadmaps/{id}/topics/{tid}` | Shared fields only. Requires `revision` |
| `POST /roadmaps/{id}/topics/{tid}/retire`, `/restore` | **New** |
| Guide sections | `POST` takes `enrolment_id` for a private section; `POST .../share`; `PUT` requires `revision`; `PUT .../enrolments/{eid}/sections/{sid}/read` replaces the section `read` route |
| `PUT/DELETE /chapter-reads` | **New.** Body: context, pack, version, chapter |
| `GET /chapter-reads` | **New**, for one context and pack version |
| `/learning/attempts*` | Accept `learning_domain_id` alongside `subject_id`, same rules |
| `/interview-questions`, `/by-source` | Accept `learning_domain_id`. The shared library is "both NULL" |
| `GET /workspace`, `GET /evidence` | Accept `learning_domain_id` |
| `GET /home` | The all-contexts overview lists Domains with their Tracks, each as itself |

Rule 10 applies: export `docs/api/openapi.json`, regenerate the TypeScript types and pass
`test_openapi_contract.py` in the same change. New fixed-value fields (`status_here`, `origin`, the
DELETE result) are `Literal` (backlog item 2's rule).

---

## 8. Frontend

| Area | Change |
|---|---|
| `context/PreparationContext.tsx` | `selected: ContextRef`, storage key migration (§5), `provided` unchanged |
| `components/common/PreparationPicker.tsx` | Groups: "All contexts at a glance", Domains (with their Tracks indented), Standalone Tracks, "Manage Domains…". From domains-v2 |
| `services/capabilities.ts`, `types/capabilities.ts` | `getDomainCapabilities(domain)`. Track flags from effective packs. `isNavKeySupported` handles a Domain |
| `components/common/Sidebar.tsx`, `services/navigation.ts` | Domain entries per decision 12. "Say-it answers" for a Domain. Disabled items explain "Not in a Domain in v1" |
| `pages/HomePage.tsx` | A Domain's Home: its roadmaps (active and available), guides, scenarios, labs, its Tracks each as itself (progress, next topic, verdict for a certification), activity labelled by context. No percentage across Tracks, no readiness |
| `pages/PreparationsPage.tsx` | Becomes **Domains**: create, assign Tracks, tombstones. "My Preparations" stays reachable as the Tracks table. Its delete confirmation reads the delete preview and lists every count of decision 22, with "Archive instead" beside it; a 409 replaces the list with the new counts |
| Roadmaps: `RoadmapListPage`, `RoadmapDetailPage`, `RoadmapTopicPage`, `TopicDemonstratePage`, `TopicGuidePage`, `RoadmapJourneyView`, `ChapterTopicContext`, `RoadmapOwnerNotice`, `DailyGoals`, `hooks/useLinkedTopics.ts` | Read the enrolment. Start here. Status filters and phase badges (domains-v2). Shared-edit warning dialog. Retire and restore. Revision conflicts |
| `services/roadmapChoice.ts` | Retired (Issue 4). `services/roadmapNext.ts` is applied per enrolment |
| `StudyLibraryPage`, `GuidePage`, `GuideChapterPage` | Effective packs with source pills. Mark read here. Preview another version. Standalone certification notice |
| `ScenarioPage`, `services/scenarios/scenarioAttempts.ts` | Context-aware ids. Say-it saved to the context |
| Labs: `services/adfLab/attempts.ts`, `services/*Lab/lab.ts`, `components/adfLab/*` | Context segment, widened pattern. Gate on effective packs (`hasLabPack` and the Kafka and Databricks equivalents) |
| `pages/WorkspacePage.tsx`, `pages/EvidencePage.tsx`, `components/portfolio/usePortfolioScopes.ts` | Domain scope. Deleted Domains group |
| New `pages/DomainSayItPage.tsx` | Decision 19 |
| Settings, pack version picker | The upgrade dialog lists from §6.2 |

Every screen that refetches when the context changes applies only the latest request's answer (testing
checklist item 5). New routes go into `responsive.spec.ts`, `accessibility.spec.ts` and
`navigation.spec.ts`.

---

## 9. Migration and recovery (Gate 2, finding f)

### 9.1 What the migration does and never does

**It does:**
- turns every existing preparation into a standalone Track;
- copies the two pins;
- turns each roadmap's `subject_id` into an association plus an enrolment (active, or archived for
  roadmap 7);
- copies progress, schedule fields and demonstrations onto the enrolments;
- makes the 15 learner-written sections private to their enrolment.

**It never:**
- creates a Domain or moves a Track;
- changes, upgrades or removes a pin;
- touches an attempt, interview question, mock, question or recording;
- guesses an owner for anything that has none.

### 9.2 The learner's data on 2026-12-08 [Fact]

Read from a copy, as §9.5 requires for the real rehearsal.

| What | Count |
|---|---|
| Preparations | 8 (ids 1-8) |
| Pins | 2: ADF (6) `adf` v2; Databricks Data Platform (2) `databricks` v2 |
| Roadmaps | 6: 1 → Track 4; 3 → none; 5 → Track 5; 6 → Track 6; 7 → Track 2 (archived); 8 → Track 2 |
| Topics not "not started" | 1 (roadmap 1, "Event Streaming Fundamentals", in progress). Roadmap 3: all 63 not started |
| Start dates or weekly budgets | 0 |
| Demonstrations | 0 |
| Guide sections | 596, all on roadmap 5: 581 course, 15 learner, 0 read, 0 edited |
| Plan sheets | 0 |
| Learning attempts | 6 (unchanged by the migration) |
| Interview questions owned by a preparation | 0 (36 shared; unchanged) |

Expected result:
- 5 associations;
- 5 enrolments (4 active, 1 archived);
- 1 `topic_progress` row;
- 15 private sections;
- 2 pins;
- 0 demonstrations to rebuild.

### 9.3 Running once

The current mechanism re-runs idempotent steps on every start (`core/database.py:98`). Some earlier
steps already move data (they de-duplicate `exam_answers` and backfill `questions.subject_id`), but
each is idempotent on its own.

M-3 can't be made idempotent by inspection alone, so it runs under a marker:
- the step `domains_m3_v1` runs only if `schema_migrations` has no row with that name;
- it writes the row in the same transaction as the data;
- on a **fresh install**, `create_all` builds the new schema and the step writes its marker with zero
  counts.

**[Design, phase A, 2026-12-08] One marker per phase's data step.** Phases A and B ship as separate
releases, so the M-3 step is split by phase:
- `domains_pins_v1` (phase A) copies the pins;
- `domains_m3_v1` (phase B) does the roadmap part (§9.4 step 4, sub-steps 2-8).

Each has its own marker and verification. Step 0 backs up whenever any of them is still to run, and
names the file after the first pending step: `backups/pre-domains-pins-v1-<UTC timestamp>.db`, then
`pre-domains-m3-v1-…` at phase B's release. Recovery from a release restores the **first** backup
named after **that release's** first data step in the current upgrade attempt: the one its first start
took, before anything changed, which is the previous release's database as it was then. A backup of the
same name taken again after a failed start may hold part of that start's changes (§9.4) and is never
restored; nor is a backup named after another step (an earlier release's would lose everything done in
between). If that backup can't be identified, stop rather than guess (§9.6). **[Correction, Domain navigation phase 3; the learner's decision of 2026-12-18]** This first said "the oldest", then "the newest"; neither is the rule. Below, `pre-domains-m3-…` stands for whichever step
is being recovered.

### 9.4 Order at startup

0. **Backup first, before any schema change** (PR #125 review). Today `Base.metadata.create_all`
   runs at import time in `app/main.py` (guarded by `RUN_STARTUP_DB_INIT`), before
   `apply_lightweight_migrations`. Phase A moves it into the startup path, after this step. The
   step runs when the database is an **existing install that hasn't migrated**: it has a `subjects`
   table, and either no `schema_migrations` table or no `domains_m3_v1` row in it. A fresh install
   (no `subjects` table) has nothing to back up and skips it.
   - SQLite's online backup API (the routine `SystemService.backup_to` uses, taken out into a
     function that works from the engine, because no session exists yet) writes
     `backups/pre-domains-m3-<UTC timestamp>.db` **next to the database file in use**, never at a
     hard-coded path. Tests and the rehearsal therefore write into their own temporary folders
     (CLAUDE.md rule 1). For the learner that is `backend/data/backups/`.
   - If the backup fails (disk full, permissions), startup fails with the standard migration message,
     naming the backup failure, and any partial backup file is deleted. **Nothing has changed at that
     point:** no table, column, trigger or row, because steps 1-4 have not run.
   - If an earlier start failed in step 4 (rolled back), this start backs up again under a new
     timestamp. Earlier backups are kept. Recovery restores the **first** backup named after the
     upgrade's first data step in the current attempt, never a retry's (§9.6). **[Correction, Domain navigation phase 3; the learner's decision of 2026-12-18]**
     This said "the oldest", then "the newest". Each start backs up the database as it is
     then. The first backup is the only one taken before any of that upgrade's schema changes. A failed
     step is logged and the remaining steps still run (`_log_migration_failure`); only then does startup
     refuse (`_raise_if_migrations_failed`). A start that is interrupted part-way keeps its changes too.
     So a later backup of the same name
     also holds every table, column and trigger that start added, but no marker. The previous release
     can trip over them: from a failed `domains_pins_v1` start, `trg_roadmap_resources_plan_insert`
     refuses the previous release's plan-sheet import (it writes `purpose = 'plan'` with no
     `enrolment_id`). Restoring a retry's backup can therefore bring the problem back. A retry after a
     later data step failed is named after that step, not the upgrade's first, and is not the backup
     recovery restores either.
1. `create_all`: the new tables. The existing behaviour is unchanged.
2. Additive `ALTER TABLE ADD COLUMN` steps (§4.3), each idempotent and wrapped as today.
3. Triggers, created with `IF NOT EXISTS`.
4. **The M-3 step**, if its marker is absent (the backup was taken in step 0):
   1. *(Moved to step 0.)*
   2. **One transaction** (`BEGIN IMMEDIATE`):
      1. Copy `subject_content_packs` into `context_pack_pins` (`origin = 'migrated'`, same version,
         same `attached_at`).
      2. For each roadmap with `subject_id`:
         - an association;
         - an enrolment, with `archived_at` = now if `is_archived`, and `start_date` and
           `weekly_hours_budget` copied.
      3. For each topic of those roadmaps whose legacy progress differs from the default: a
         `topic_progress` row with the five values copied exactly.
      4. `topic_guide_sections` with `source = 'learner'` on an enrolled roadmap: set `enrolment_id`.
         A `read_at` that is set becomes a `section_reads` row (0 today).
      5. Rebuild `topic_demonstrations`. Each existing row gets its topic's enrolment, the topic's
         current `success_criteria` as `criterion_text`, and `criterion_revision = 1` (0 rows today).
      6. **Preconditions.** If any roadmap with **no** `subject_id` has progress, demonstrations, reads
         or learner sections, roll back and fail startup, naming it. That progress would have no
         context to go to. **[Fact]** None today; the rehearsal confirms it before release.
      7. **Verify before commit**, with each check computed in the transaction:
         - pins in = pins out;
         - enrolments = roadmaps with a preparation;
         - per roadmap, the count of each status in the legacy columns equals the enrolment's (counting
           missing rows as not started);
         - demonstrations before = after;
         - learner sections made private = learner sections on enrolled roadmaps;
         - no row breaks a constraint (`PRAGMA foreign_key_check`).

         Any mismatch rolls back and fails startup.
      8. Write the marker, with the counts in `detail`.
   3. Commit.
5. The model-indexes step, as today.

### 9.5 Rehearsal before release [Rule, finding f]

**[Fact] Correction to finding f.** `scripts/upgrade_check.py` opens the given database read-only and
copies it with SQLite's backup API. CLAUDE.md rule 1 forbids opening the learner's real file through
SQLite at all: even a read-only open maps the `-shm` while an un-checkpointed `-wal` exists.

The rehearsal therefore:
1. copies `exam_simulator.db` and `exam_simulator.db-wal` at the file level into a temporary folder;
2. runs `upgrade_check.py <that copy>`;
3. extends `upgrade_check.py` to print the M-3 marker's `detail` and compare it with §9.2's expected
   counts, refreshed on the day of release;
4. deletes the temporary folder.

The release isn't made until the rehearsal passes on that day's copy.

### 9.6 Recovery

There are no reverse steps, so rollback means restoring the backup. **[Fact]** The app has a backup
download (`GET /system/backup`) but no restore. The recovery procedure, written into the release notes
and `docs/wiki`:
1. Stop PrepBench.
2. Move `exam_simulator.db`, `-wal` and `-shm` aside.
3. Find the data step of the upgrade being undone: the first step that upgrade ran, which names its
   backups (`backups/pre-<step>-*.db`: for example `pre-domains-pins-v1-…` for an install upgrading from
   before Domains, `pre-domains-order-v1-…` for one upgrading from Domains to Domain navigation phase 3).
   Of the backups with that name from the current upgrade attempt, copy the **earliest** (taken before
   the first start of the new release tried the migration) to `exam_simulator.db`. If the learner
   restored before and upgraded again, the current attempt's backups are those dated after that restore
   (the time in a backup's name is UTC, not the learner's local time).
   Never a later retry's backup because it is newest: it may hold part of a failed or interrupted start's
   changes.
   Never a backup named after another step: an earlier release's loses everything since. If the
   attempt's first backup can't be identified, stop and investigate; never guess.
   **[Correction, Domain navigation phase 3; the learner's decision of 2026-12-18]** This step said "the **oldest** `backups/pre-domains-*.db`", then "the newest". **[Fact, phase E]** The backup is
   named after the first data step still to run (`pre-<step>-<timestamp>.db`), so an install upgrading from
   before Domains gets `pre-domains-pins-v1-<timestamp>.db`, not `pre-domains-m3-...` as first written here.
4. Start the release you had **before that upgrade**.

The backup from an upgrade's first start predates every schema change of that upgrade (§9.4 step 0), so
it is exactly the previous release's database: no new tables, columns, triggers or marker. A backup taken
again after a failed or interrupted start is not: it also holds the tables, columns and triggers that start added, but
no marker (§9.4), which is why it is never the one restored. **[Correction, Domain navigation phase 3]**
This said every backup predates the schema change.

**[Design]** The backup file is kept until the learner deletes it. Settings → Data shows it, with its
date and size.

---

## 10. Tests

### 10.1 The release-blocking tests (§0.2's fifteen, plus three from decision 22)

Each is a backend test, and the ones that involve screens are also end-to-end tests.

| # | Test | Where |
|---|---|---|
| 1 | Shared content, separate progress | `test_domains_m3.py` |
| 2 | Complete in Azure leaves ADF unchanged | `test_domains_m3.py`, e2e |
| 3 | Demonstrate in ADF leaves Azure unchanged | `test_domains_m3.py` |
| 4 | An edited criterion keeps old snapshots | `test_domains_m3.py` |
| 5 | Deleting with evidence offers retirement | `test_domains_retire.py`, e2e |
| 6 | Restore brings back the evidence | `test_domains_retire.py` |
| 7 | Removing archives | `test_domains_m3.py` |
| 8 | Re-adding restores | `test_domains_m3.py` |
| 9 | A shared guide edit is seen everywhere | `test_domains_guide.py` |
| 10 | Reading in Azure leaves ADF unread (sections and chapters) | `test_domains_guide.py` |
| 11 | A Domain version change leaves a Track override intact | `test_domains_packs.py` |
| 12 | Deleting a Domain keeps Track histories | `test_domains_lifecycle.py`, e2e |
| 13 | A certification in a Domain keeps independent readiness | `test_domains_packs.py` |
| 14 | Start here gives new Track progress | `test_domains_m3.py`, e2e |
| 15 | Two concurrent enrolments make one | `test_domains_m3.py`: the lookup sees "no row" once, then `IntegrityError` |

Added by decision 22, also release-blocking:

| # | Test | Where |
|---|---|---|
| 16 | Deleting a Track deletes its enrolments (active and archived), progress, demonstrations, reads, private sections, plan sheets, chapter reads and pins; leaves the roadmap definition, its shared sections and reference sheets, and another Track's and the Domain's enrolments of the same roadmap unchanged; unlinks its attempts and Say-it answers | `test_domains_lifecycle.py` |
| 17 | The delete preview's counts equal what the delete removes; a progress write between preview and delete makes the delete a 409 that deletes nothing | `test_domains_lifecycle.py`, e2e (the confirmation lists the counts and the archive alternative) |
| 18 | A Track row deleted without the service (a raw `DELETE FROM subjects`) fails on the enrolment RESTRICT instead of losing progress | `test_domains_lifecycle.py` |

### 10.2 Isolation (the Phase 8 matrix, extended, never replaced) [Rule]

`test_phase8_isolation_matrix.py` gains the Domain dimension. The contexts are:
- the existing `adf` and `adf_twin` Tracks;
- Domain A (live) and Domain B (tombstoned);
- a certification inside Domain A;
- no context.

The surfaces:
- attempts (list, get, post, patch);
- interview questions (list, by-source, library, sessions);
- Workspace and Evidence;
- roadmap progress and demonstrations;
- section and chapter reads;
- pins.

For every pair: no context sees another's rows; another context's id gets 404; a held uid gets 409.

Two pinned cases:
- **"no context" never includes a Domain's rows**, one test per file in §5's table;
- **a Domain never sees its Tracks' rows, and a Track never sees its Domain's.**

### 10.3 Migration

- **Synthetic old schema** (the pattern of `test_phase2_migrations.py`): a database shaped like
  `66e82cd`, with every case. The step produces exactly §9.4's results.
- **Idempotent:** a second start does nothing (the marker).
- **Atomic:** a failure injected at each sub-step of step 4 leaves every table's rows exactly as they
  were after steps 1-3 (compared row by row) and the marker absent. Steps 1-3 are additive and
  idempotent, so a later start repeats them harmlessly.
- **Backup:** taken before `create_all` and before any `ALTER TABLE` or trigger. The test uses an
  old-schema database and checks that the backup has no new table, column or trigger. A failing backup
  stops startup with the database file byte-for-byte unchanged and no partial backup left behind.
- **Retry after a failed step 4:** a second start backs up again and keeps the first backup, the one
  recovery restores. The retry test checks that the first has no `learning_domains` table (the full
  no-new-table, column or trigger check is the backup test's). **[Correction, Domain navigation phase 3;
  the learner's decision of 2026-12-18]** This said "recovery names the oldest one", then "the newest".
- **Fresh install:** no backup is taken.
- **Preconditions:** progress on an unassociated roadmap stops the step and names the roadmap.
- **Fresh install:** marker written, zero counts.
- **The rehearsal (§9.5)** on the day's copy.

### 10.4 Concurrency and conflicts

- Two first progress writes end as one row.
- Two Start here requests make one enrolment.
- A stale `revision` gets 409 and changes nothing.
- On the frontend, a slow answer for a previous context is ignored (`QuestionBankPage.test.tsx`
  pattern).

### 10.5 Frontend

- Capabilities for a Domain (decision 12), and a certification with effective packs.
- Context storage migration.
- Attempt id builders and parsers for both forms, including `dbl:` vs `d<id>:`.
- The upgrade dialog's lists.
- Chapter reads per context and version.
- No count assertion left stale (testing checklist item 1).
- Axe and 390px on every new route, light and dark.

---

## 11. Impact inventory (Gate 3)

Found by searching `main` @ `66e82cd`. "Scope" = takes a context and filters through the resolver.
"Enrolment" = reads or writes progress through an enrolment.

**Backend: models and schema.** `models/subject.py`, `roadmap.py`, `subject_content_pack.py` (legacy),
`learning_attempt.py`, `interview_question.py`, new models for §4.2, `core/database.py` (§9), and the
matching `schemas/*`. `app/main.py` (the startup order of §9.4: backup, then `create_all`, then the
migrations) and `services/system_service.py` (the backup routine, usable from the engine).

**Backend: services and routers.**

| File | Change |
|---|---|
| `services/roadmap_service.py`, `repositories/roadmap_repository.py`, `api/v1/roadmaps.py` | Enrolment; associations; retire and restore; revisions; change log; schedule per enrolment |
| `services/roadmap_import_service.py` | Duplicate warning; association with the chosen context |
| `services/topic_guide_service.py` | Private sections, share, reads per enrolment, revisions |
| `services/topic_title_repair_service.py` | Shared edit through the warning, revision and log |
| `services/content_pack_service.py`, `api/v1/content_packs.py`, `content/packs.py` | Pins on Domains, effective packs, followers, the certification refusal, chapter mapping per context |
| `services/subject_service.py`, `api/v1/subjects.py`, `schemas/subject.py` | Domain membership; the Track delete of decision 22 (§6.6: delete preview, `preview_token`, the explicit enrolment delete before the Track row, the new `SubjectDeleteResult` counts); counts read pins and enrolments |
| `services/learning_service.py`, `repositories/learning_attempt_repository.py`, `api/v1/learning.py`, `services/lab/operations.py` | Scope |
| `services/interview_question_service.py`, `repositories/interview_question_repository.py`, `api/v1/interview_questions.py`, `services/interview_session_service.py`, `services/interview_question_import_service.py`, `api/v1/recordings.py`, `services/recording_analysis_service.py` | Scope. Shared library = both NULL |
| `services/workspace_service.py`, `services/evidence_service.py`, `services/portfolio_sources.py`, `api/v1/workspace.py` | Scope; Domain panel; deleted group |
| `services/home_service.py` | The overview lists Domains |
| `services/profile_service.py` | "Planned hours completed" sums `topic_progress` across active enrolments, never twice for the same topic. **[Design]** It counts a topic once if any active enrolment completed it |
| `services/notification_service.py` | Rechecks per enrolment |
| `services/search_service.py` | Roadmaps by association |
| New `services/context_resolver.py`, `services/learning_domain_service.py`, `api/v1/learning_domains.py` | §5, §6.1 |

**Backend: tests to extend.** `test_phase8_isolation_matrix.py`, `test_preparation_isolation.py`,
`test_learning_attempt_isolation.py`, `test_subject_isolation_hardening.py` (stays green, unchanged
meaning), `test_openapi_contract.py`, `test_real_database_isolation.py` (unchanged guard), and the
roadmap, topic guide, content pack and workspace tests.

**Frontend.**
- The 44 non-test files that read `usePreparation()` or `selectedId` (listed by
  `grep -rlE 'usePreparation\(|selectedId' frontend/src`). Each is reviewed: most only need to keep
  working with `selectedId = null` for a Domain.
- The ones that change behaviour are in §8.
- Contract types: `types/generated/api.ts` and `apiContract.check.ts`.

**Docs.**
- `CLAUDE.md`: status, the D1 replacement, the "Settled decisions" entries, and the parked
  certification-without-guide note, which is closed by Domains. It changes in the same PR that changes
  the behaviour (rule 15).
- The wiki: `Architecture.md` (tables, the migration marker), `Readiness.md` (unchanged rules, stated
  for Domains), a new `Domains.md`, and the recovery procedure (§9.6).
- `docs/implementation/`: this document's phase reports.

---

## 12. Delivery (phases from §0.2)

Each phase is its own branch and PR into `main`, merged before the next starts. Each is releasable,
and none changes what the learner sees until phase D.

| Phase | Tickets | Done when |
|---|---|---|
| **A: domain model and migration** | A0 the startup order of §9.4: the pre-migration backup (step 0), then `create_all` moved from import time in `app/main.py` into the startup path after it. A1 `learning_domains`, `subjects.learning_domain_id`, `schema_migrations`. A2 `context_pack_pins` and the pin part of the M-3 step. A3 the resolver and the "no context = both NULL" change in every §5 file. A4 triggers and columns on attempts and interview questions | Migration tests green; the rehearsal passes on a copy; the Phase 8 matrix is extended for pins and attempts; the app behaves exactly as before |
| **B: roadmap M-3** | B1 associations, enrolments, `topic_progress`, the M-3 data step. B2 every progress endpoint on enrolments; schedule per enrolment. B3 demonstrations rebuild and snapshots; revisions and the change log. B4 retire and restore. B5 G-1 sections and `section_reads`. B6 the Track delete of decision 22 (delete preview, `preview_token`, the explicit enrolment delete), in the same release as B1: without it, deleting a Track with enrolments fails on the RESTRICT | Tests 1-10, 14-18; isolation for roadmaps; the frontend still shows Tracks only, now through enrolments. The one visible change: the delete confirmation lists the enrolment counts and the archive alternative |
| **C: resource availability** | C1 effective packs, overrides, followers dialog, the certification refusal. C2 `chapter_reads`. C3 version preview | Tests 11, 13; certification capabilities from effective packs |
| **D: the Domain experience** (starts only when B's model and isolation tests are stable, §0.2) | D1 context, storage, picker. D2 Domains page (create, assign, tombstone). D3 Domain Home and sidebar. D4 Domain attempts (scenario, lab ids) and Say-it list. D5 Workspace and Evidence for Domains | Test 12; e2e for 2, 5, 12, 14; axe and 390px clean on every new route |
| **E: isolation and release** | E1 the full extended matrix. E2 full Playwright (`PREPBENCH_E2E_WORKERS=3`). E3 the rehearsal on the release day's copy. E4 CLAUDE.md, the wiki, release notes with recovery | Everything green; the learner approves the release |

### 12.1 Phase B as built: part 1 (2026-12-08)

**[Design] Phase B ships in two PRs.** Part 1 is B1, B2, B5, B6 and the demonstrations rebuild of B3
(`enrolment_id`, the criterion snapshot, `criterion_revision`). Part 2 is the rest of B3 (revisions
with their 409s, the change log), B4 (retire and restore) and plan sheets per enrolment. B6 had to
come with B1 (see the table), and B5 had to come too: the M-3 step already moves sections. Part 1 is
releasable alone. Nothing reads a revision yet, and `criterion_revision` starts at 1 and stays there
until part 2.

What part 1 does differently from the sections above, each settled here and open to review:

- **[Design] Importing in a Track starts the roadmap there.** This replaces "Import offers Start here"
  (§13). A workbook can carry progress, and progress has to belong to an enrolment. Importing with a
  Track associates the roadmap with it, starts an enrolment, and carries the workbook's progress and
  the schedule fields into it. Importing with no Track creates a definition only. Then a workbook with
  progress, a start date or a weekly budget is refused with a 422 that says why, and the import modal
  says the same before it is sent.
- **[Design] The delete 409 carries no preview.** §6.6 said a stale `preview_token` answers 409 with
  the new preview. The 409 says only that the list changed, and nothing is deleted. The frontend reads
  the preview again and shows the new list; the typed name stays. That is one more request, and the
  only way to get a token is still `GET /subjects/{id}/delete-preview`.
- **[Design] The M-3 step runs after the pins step.** `domains_m3_v1` waits for `domains_pins_v1`, in
  the same startup. It reads pins to decide what a section's Track is.
- **[Design] A reset keeps `schema_migrations`.** `POST /settings/reset-app` empties every other table.
  If it emptied the markers too, the next startup would run the M-3 step on a database that has
  already been through it. It would refuse, and the app would not start. Pinned by
  `test_reset_keeps_the_migration_markers_so_startup_does_not_redo_them`.
- **[Design] Update payloads refuse unknown fields** (`extra="forbid"`): `RoadmapUpdate`,
  `RoadmapTopicUpdate` and `TopicProgressUpdate`. A client still sending progress or a schedule to the
  old routes gets a 422. It never gets a silent success that changed nothing.
- **[Design] A notification id names its Track.** A topic due for a re-check can be due in two
  enrolments, so the id carries the subject. Two Tracks never share one notification.
- **[Design] "Planned hours completed" counts a topic once.** A topic completed in two active
  enrolments counts its estimated hours once (Profile), as §11 and §13 settled. A stopped enrolment's
  completions are kept but not counted.
- **[Design] Until Retire (part 2), a delete never takes another context's work.** Deleting a
  roadmap, a phase or a topic on which two or more contexts hold evidence (§6.6's definition,
  archived enrolments included) is refused with a 409, and nothing is deleted. The message offers
  archiving instead. Evidence in one context only deletes as it did before phase B.
- **[Design] A stopped enrolment reads "archived" here, linked or not.** Unlinking archives the
  enrolment and removes the association. The roadmap then appears in this context's archived list,
  and Restore links it again first.
- **[Design] Reference sheets for an unknown subject are a 404**, as an unknown roadmap is.
- **[Fact] The frontend still shows Tracks only.** Every call that reads or writes progress takes the
  picked preparation as a required argument (`subjectId: number | null`, null meaning none). A
  roadmap that the picked preparation hasn't started is shown read-only, with a note saying why and a
  button: Start here, Restore, or Link and start. With no preparation picked, the roadmap is the
  definition with no progress, and the schedule tab says that a schedule belongs to a preparation.

### 12.2 Phase B as built: part 2 (2026-12-09)

Part 2 is the rest of B3 (revisions with their 409s, the change log), B4 (retire and restore) and plan
sheets per enrolment. With it, phase B is complete. It replaces part 1's interim delete guard.

- **[Fact] Revisions.** `roadmaps`, `roadmap_phases`, `roadmap_topics` and `topic_guide_sections` have a
  `revision` (from 1). Every shared edit sends the revision it was based on, as a required field (a
  422 without it): `PUT /roadmaps/{id}`, `PUT /roadmaps/{id}/plan`, `PUT .../phases/{pid}`,
  `PATCH .../topics/{tid}` and `PUT .../guide/sections/{sid}`. A stale one is a 409 that changes
  nothing. A criterion edit also moves `criterion_revision` on.
- **[Design] The 409 carries no text.** §6.5 said the 409 comes with the current text. It says only that
  the item was changed elsewhere and nothing was saved; the screen offers Reload (the plan editor) or
  Load the latest (the section editor, which keeps the learner's edit on screen until then). That is
  one more request, and the reload reads exactly what the page shows.
- **[Design] What moves a revision on.** A save that changes nothing does not. A plan save moves the
  roadmap's revision once, however much it changed. A plan save that changes only the start date or the
  weekly budget does not, because those are the enrolment's, not the definition's. Adding, renaming,
  removing or retiring a phase or a topic, and the two curriculum repairs, move the roadmap's revision.
  Editing or sharing a private section moves that section's revision only.
- **[Fact] The change log.** Every shared edit writes a `curriculum_changes` row: the field, the old and
  new values, the revision after it, and the context it was made from (`subject_id` or
  `learning_domain_id`, from the request's context; both NULL with none). An edit to a private section is
  not logged; sharing it is (`shared`). A deleted topic is logged on its roadmap with its title. Deleting a
  roadmap deletes its change log (`roadmap_id` is RESTRICT, so this is explicit, in the same
  transaction).
- **[Fact] The warning.** `GET /roadmaps/{id}` returns `used_by`, the names of the contexts using the
  roadmap (associated, or with an active enrolment). With two or more, the plan editor and the section
  editor ask first, naming them (`SharedEditConfirm`); a schedule-only plan save and a private section
  don't ask.
- **[Design] The rename and criterion warnings wait for a topic editor.** No screen edits a topic's
  title or criterion today (the API has `PATCH .../topics/{tid}`; no page calls it). The criterion
  sentence and the before-and-after chapters of finding e are part of the screen that first does, in
  phase D.
- **[Fact] Retire and restore.** `POST /roadmaps/{id}/retire|restore` and
  `POST /roadmaps/{id}/topics/{tid}/retire|restore`, each logged. A retired roadmap leaves the lists
  unless `include_retired=true`; a retired topic leaves progress counts, schedules, Home, notifications,
  Profile's planned hours and `roadmapNext`. Both are read-only: progress, demonstrations, plan dates,
  plan saves and section writes are a 409. Nothing is deleted; Restore brings everything back. The
  client takes retired topics out of every roadmap it reads (`withRetiredApart` in `services/api.ts`,
  into `retired_topics`), so no screen filters them by hand. The roadmap page lists them under "Retired
  topics"; the topic page offers Retire, and Restore on a retired one; the roadmap list shows retired
  roadmaps beside the archived ones, with Restore.
- **[Design] A phase is not retired.** §6.6 lets a removed phase's topics move or be retired in the plan
  editor. They move, as today, retired topics included (the editor counts them, so a phase holding only
  retired topics still asks where they go). A topic is retired from its own page.
- **[Fact] Delete.** `GET /roadmaps/{id}/delete-preview`, `.../phases/{pid}/delete-preview` and
  `.../topics/{tid}/delete-preview` list each context's losses: topics in progress and completed, topics
  skipped or holding notes (a row reset to all defaults holds nothing), demonstrations, section reads, private sections and plan sheets, stopped enrolments included. With
  none, `DELETE` deletes. With any, `DELETE` is a 409 unless `confirm_name` is the item's name exactly.
  The roadmap list's dialog (`CurriculumDeleteDialog`) shows the losses, offers Retire, and enables
  Delete once the name is typed. Part 1's "two or more contexts" guard is gone.
- **[Fact] Plan sheets per enrolment.** `roadmap_resources.enrolment_id` (RESTRICT) is set on a plan sheet
  and NULL on a reference sheet, and triggers refuse anything else. A plan sheet is shown only to its
  enrolment's context. Making a sheet a plan needs the asking context's enrolment (a 400 without one).
  Importing with no context keeps a workbook's plan sheets as reference sheets
  (`plan_sheets_made_reference` in the result), and the import modal says so first. The data step
  `domains_plans_v1` (after `domains_m3_v1`, same backup, marker and verification rules) gives an
  existing plan sheet to its roadmap's enrolment, a copy to each when there are several, and makes it a
  reference sheet when there are none. Deleting a Track lists and deletes its plan sheets.

### 12.3 Phase C as built (2026-12-09)

Phase C is C1 (effective packs, overrides, the followers lists, the certification refusal), C2
(`chapter_reads`) and C3 (version preview), in one PR. No data step: the table is new and nothing is
migrated.

- **[Fact] Effective packs, one rule.** `content_pack_service.effective_pins(db, ctx)`: a Domain reads its
  own pins; a skill Track its own pin of a pack, else its Domain's; a certification only its Domain's (a
  pin row of its own is never read); no context nothing. A tombstoned Domain's pins are never read.
  Every reader goes through it: a Track's `content_packs` (so capabilities, guides, scenarios and labs),
  the roadmap's topic → chapter link (§6.3) and chapter marks. `Context.effective_packs()` (§5) lives
  here rather than on the resolver.
- **[Fact] The source on every pack.** `SubjectContentPackResponse` gains `source` (`own` | `domain`),
  `origin` (`migrated` | `learner`), `domain_name` and `domain_version` (the Domain's version when it pins
  the pack: an own pin with one is an override). The guide, chapter and alignment views show it as
  "Version: from Azure · v2", "own pin v2 (Domain: v3)", "v2 · kept from before Domains" or "v2"
  (`services/packSource.ts`).
- **[Fact] Pins on Domains.** `GET/POST /learning-domains/{id}/content-packs`,
  `PUT/DELETE .../{pack_id}`, and `GET /contexts/pack-followers` (who follows, who overrides with which
  version). A tombstoned Domain's pins are 409 to change. `POST /subjects/{id}/content-packs` and the
  Domain route take an optional `version`, so a Track can keep a version while its Domain moves on.
  A certification is refused with 400 ("reads guides through its Domain").
- **[Design] Overrides are made by keeping a version.** A Track that follows its Domain's pin shows it
  read-only, with **Keep version N here** (a skill only): that pins the same version as its own. Its own
  pin then reads "Its own pin, version 1; Azure pins version 3", and **Follow Azure** removes it after a
  dialog naming the version it follows next. A Domain's pin can't be upgraded or detached from a Track
  (404, as an unknown link).
- **[Fact] The version dialog.** `PackVersionDialog` confirms every upgrade (a Track's own pin was one
  click before): scenario checks start fresh, older attempts and lab runs stay readable as history,
  chapter marks are per version, with a link to preview first. Given the followers lists it names who
  moves and who keeps their own pin. The Domain pin screen that passes them arrives in phase D; the
  component and its tests are here.
- **[Fact] Chapter marks.** `chapter_reads` as §4.2 (CHECK one context, a partial unique index per side,
  CASCADE). `GET /chapter-reads` (one context and version; none with no context), `PUT` (mark) and
  `DELETE` (undo), with the `IntegrityError` pattern. A mark needs a context (400), a pack the context
  reads at exactly that version (400) and a real chapter (404); a tombstoned Domain is 409. The chapter
  page offers **Mark read here** / Undo and says a mark completes no topic; the guide's chapter list shows
  "Read here". Deleting a Track lists and deletes its marks (`chapter_reads` in the delete preview).
- **[Fact] Preview.** `?preview=<n>` on a guide or chapter reads that version read-only: a note says
  nothing is recorded, there is no mark, no practice or lab link, and previous/next keep the preview.
  The preparation settings offer **Preview version N** beside an update. A preview of the version
  already read is just reading it.
- **[Design] Not yet: the standalone certification notice.** "Add it to a Domain to read a guide" (§6.2)
  waits for phase D, when a learner can add one to a Domain. Until then a certification's settings show
  its Domain's packs read-only, and nothing to attach.
- **[Fact] Tests.** `test_domains_packs.py` holds tests 11 and 13, the chapter half of test 10, the
  followers lists, Domain pins, the tombstone, the roadmap link through a Domain's pin, marks per context
  and version, the concurrent mark and the Track delete. The Phase 8 matrix gains chapter reads and pins
  (§10.2). Frontend: capabilities for a certification with its Domain's packs (and standalone), the
  source labels, the dialog's lists, marks and preview on both guide pages, and an e2e in
  `guides.spec.ts`.

### 12.4 Phase D as built: part 1 (2026-12-09)

Phase D is split in two PRs. **Part 1 is D2**: Domains can be created, named, given preparations, given
guides and deleted, from a new Domains screen. A Domain is **not yet selectable** in the header picker:
part 2 brings D1 (context, storage, picker), D3 (Domain Home and sidebar), D4 (Domain attempts and the
Say-it list) and D5 (Workspace and Evidence), with the e2e tests for 2, 5 and 14. The split is because
a Domain chosen before D4 would save scenario and lab attempts as "no preparation". No data step.

- **[Fact] API (§7).** `GET /learning-domains` (live ones; `include_deleted=true` adds the tombstones,
  last), `POST`, `GET/PUT /learning-domains/{id}` (rename, describe), `GET .../{id}/delete-preview`,
  `DELETE .../{id}`, and `PUT /subjects/{id}/learning-domain` with `{learning_domain_id: int | null}`.
  `SubjectResponse` gains `learning_domain_id`. Service: `app/services/learning_domain_service.py`; router
  `app/api/v1/learning_domains.py`. A tombstone is 409 to rename, delete, preview or join.
- **[Fact] Names (§4.2).** Unique among live Domains ignoring case and surrounding spaces (400; the
  concurrent create that loses to the partial unique index gets the same answer, not a 500), and never a
  Track's name: a Domain can't take one (400) and a Track can't take a live Domain's, on create or rename
  (409, as a Track name clash already was). A tombstone's name is free again. Each table's unique index
  can't see the other, so four triggers (`trg_learning_domains_name_*`, `trg_subjects_domain_name_*`,
  `core/context_triggers.py`, on fresh and upgraded databases) refuse a live Domain and a Track sharing a
  name, ignoring case, when two writes race; the losing request gets the check's answer, not a 500.
- **[Fact] Joining and leaving (§4.4).** Any Track joins one Domain, a certification with no skill beside
  it too (decision 9); moving is leaving one and joining the other. Leaving archives the Track's active
  enrolments on roadmaps associated with the Domain and not with the Track, and the response says how
  many. **[Design] "Re-entering restores them"** is read as phase B read decision 17: re-entering makes
  the roadmap available again, and Start here restores the same enrolment with its progress. Nothing
  becomes active by itself.
- **[Fact] Delete (decision 10).** History is any enrolment, attempt, Say-it answer, chapter mark or
  change-log row with the Domain's id. The preview lists the outcome (`tombstone` | `delete`), the history
  counts, the preparations made standalone, the pins and associations removed and the enrolments archived
  (the Domain's own, and the Tracks' that existed only through it). The delete is one transaction: Tracks
  leave as above, pins and associations go, and then either the Domain's enrolments are archived and
  `deleted_at` is set, or the row is removed. It returns `tombstoned` or `deleted` with the counts.
- **[Fact] The Domains screen** (`/domains`, `pages/DomainsPage.tsx`, reached from My Preparations, under
  its rail entry). Create (name, optional description); per Domain: Rename, Delete (a dialog built from the
  preview, `services/domainDelete.ts`), its preparations with **Make standalone**, an **Add a preparation**
  list, its guides with **Pin to**, **Remove** and **Update to version N** through `PackVersionDialog` with
  the followers lists (phase C's component, now used), and its roadmap count. Then "Preparations in no
  Domain" and "Deleted Domains" (read-only). It says a Domain can't be chosen in the picker yet.
- **[Fact] The standalone-certification notice** (§6.2, deferred from phase C): a certification with no
  guide is told, in the Study Library and its settings, that it reads guides through its Domain, with a
  link to Domains; one in a Domain that pins none is told to pin one there.
- **[Fact] CLAUDE.md**: the parked certification-without-guide note is closed (decision 6 replaces D1 for
  the learner from here), and a Phase D part 1 entry is added. The full pass over every D1 mention is E4.
- **[Fact] Tests.** `test_learning_domains.py`: test 12, the hard delete, names (both directions, the
  concurrent create, the index), joining, moving, leaving and re-entering. Frontend: `DomainsPage.test.tsx`
  and the notice in the Study Library and settings tests. e2e: `domains.spec.ts` (create, join, pin, delete;
  the tombstone listed apart), and `/domains` in the accessibility, responsive and navigation route lists,
  seeded with a Domain holding a preparation and a guide, and a tombstone.

### 12.5 Phase D as built: part 2 (2026-12-10)

Part 2 is D1, D3, D4 and D5 in one PR, so a Domain is selectable only once its work is saved as its own.
No data step and no schema change: the columns came in phase A.

- **[Fact] Context (D1).** The header picker lists "All contexts at a glance", then DOMAINS (each Domain,
  with its preparations indented beneath it), then the standalone certifications and skills, then
  "Manage Domains…". The choice is stored as `prepbench.selectedContext` (`t:6`, `d:3`); the old
  `prepbench.selectedPreparationId` is converted once and removed. A stored Domain that can't be read is
  kept, not cleared. `PreparationContext` adds `domains`, `context`, `selectContext`, `active` (name, kind,
  guides, and the Track or the Domain), `domain` and `scope`. **[Design]** `selected` and `selectedId` stay
  the Track (null when a Domain is chosen), because many screens read them as a Track's. A screen that works
  in either context reads `active` and `scope` instead. `scope` is a Track's id as before, a
  `{kind: 'domain', id}` for a Domain, or null; `services/scope.ts` turns it into `subject_id` or
  `learning_domain_id`, never both.
- **[Fact] Capabilities (§6.13).** `getDomainCapabilities` starts from "unassigned" and adds what the Domain
  really has: a roadmap when one is linked, a guide, scenarios and a lab from the guides it pins, Workspace
  and Evidence, and the Say-it list. No certification, exam or readiness, ever. `GET /learning-domains`
  carries each Domain's `content_packs` and `saved_answer_count` for this.
- **[Fact] Home and sidebar (D3).** A chosen Domain gets its own Home (`components/home/DomainHome.tsx`):
  - its roadmaps (active and available) with its own progress and next topic;
  - the guides it pins, and the scenarios, labs and Say-it answers they open;
  - each preparation as itself: its own roadmap progress and next topic, and a certification's verdict read
    from its readiness as Home reads it.

  Nothing is added up across preparations: no percentage and no readiness for the Domain. `GET /home` lists
  the live Domains with their Tracks. In the sidebar, Insights and Agile Metrics are disabled for a Domain
  ("Not in a Domain in v1"). An "Active Domain" card replaces the preparation card. **[Design]** "Say-it
  answers" is a nav entry drawn only in a Domain.
- **[Fact] Attempts (D4, §6.9).** A Domain's ids name it with `d<id>`:
  - scenario attempts are `d<id>:...` (a Track's stay `s<id>:...`);
  - lab runs are `ab:d<id>:`, `kb:d<id>:` and `dbl:d<id>:`.

  Every id pattern widened from `(\d+)` to `(d?\d+)`, anchored on its own prefix and a colon, so the
  Databricks Lab's `dbl:` is never read as a Domain, nor a Domain's scenario id as a lab run (pinned by
  tests on both sides). Attempts, Say-it answers (`PUT /interview-questions/by-source`), chapter marks and
  reference sheets take `learning_domain_id`. A Domain reaches only its own rows, never its Tracks', and
  never "no preparation". An attempt can't move between contexts (400). A tombstoned Domain's rows stay
  readable, and every write to it is a 409.
- **[Fact] Say-it list (D4, §6.10).** `/say-it` (`pages/DomainSayItPage.tsx`) lists the Domain's saved
  answers, never the shared library, and links each to its scenario. Rehearsing out loud happens in a
  preparation's Interview hub, offered from there.
- **[Fact] Screens that work in either context.** Scenarios, the three labs, the Study Library, guides,
  chapter marks, reference sheets and the roadmap screens read `active` and `scope`:
  - a roadmap is a Domain's own by its `status_here`, because `associated_subject_ids` lists Tracks only
    (`roadmapOwner`, `chooseRoadmap`);
  - a Track also counts a roadmap its Domain gives it (`inherited`) as its own;
  - a Domain has no question bank, so a topic's "check with questions" says so.

  `POST /roadmaps` and the import confirm take `learning_domain_id`: made in a Domain, a roadmap is
  associated with it and started there. A tombstone takes none (409).
- **[Fact] Workspace and Evidence (D5).** Asked for a Domain, both show only its own rows. Mocks are never
  a Domain's, and work with no owner shows only with no context. A **Deleted Domains** group on both pages
  opens one tombstone at a time, read-only. Lab run ids carry the context segment (`lab_run:d3:kafka:...`).
- **[Fact] Tests.** Backend: `test_domain_scope.py` covers:
  - attempts, Say-it answers, Workspace and Evidence reached only from their Domain;
  - one context and no moving;
  - tombstones (readable, every write refused);
  - the id classifications;
  - `/home`'s Domains and a Domain's guides;
  - roadmaps made and imported in a Domain, and refused for a tombstone.

  Frontend: the context, picker, navigation and sidebar; the Domain id and scope tests in
  `scenarioAttempts.test.ts` and `adfLab/attempts.test.ts`; `DomainHome.test.tsx`; Home's Domain branch;
  `chooseRoadmap` in a Domain; Workspace and Evidence for a Domain and the Deleted Domains group.

  e2e: `domain-context.spec.ts` walks tests 2, 5 and 14 through the screens in a real Domain, plus the
  Domain Home, scenario work saved as `d<id>:` and the Say-it list. `/say-it` is in the accessibility,
  responsive and navigation route lists. A Domain's screens, each seeded with its own content
  (`seedDomainContext`), are audited with axe in both themes and checked at every width down to 390px.

### 12.6 Phase E as built: the release check (2026-12-10)

No feature, no schema change and no data step.

- **[Fact] E1, the matrix (§10.2).** `test_phase8_isolation_matrix.py` gains the full Domain dimension, written
  through the API (phase A's part wrote Domain rows straight to the database, before there was one). The contexts
  are the `adf` and `adf_twin` Tracks, Domain A (live, pinning `adf`), a certification inside Domain A, Domain B
  (given history, then deleted, so a tombstone) and no context. Each keeps its own work: a roadmap made there with
  its progress note, demonstration, private section and section read; an attempt; a Say-it answer; a chapter read.
  - For every ordered pair, the reader's roadmaps, Workspace, Evidence, attempts and interview questions (and, for
    a Track, questions and review queue) hold none of the owner's work.
  - By id, the owner's attempt and interview question are a 404 to the reader, and an attempt created under the
    owner's uid is a 409 with none of its data.
  - Each context, the tombstone included, still sees its own work (the positive control).
  - The two pinned cases: no context never includes any Domain's rows, and Domain A and its certification never see
    each other's.
  - A Track reads its Domain's roadmap (`inherited`) with the definition only: none of the Domain's progress,
    demonstration, private section or section read. Chapter reads are each context's own. A tombstone has no pins
    and takes no new attempt or Say-it answer (409).

  **[Design]** Roadmap titles and shared sections carry a *definition* marker, apart from the *work* marker, because
  a Domain's roadmap is meant to be available to its Tracks, and a tombstone's roadmaps become loose ones anyone may
  link. Checked by mutation: making "no context" match `subject_id IS NULL` alone fails exactly the eight Domain to
  no-context cases.
- **[Fact] E3, the rehearsal.** On a file copy (`.db` and `-wal`) of the learner's database, taken 2026-12-10 with
  the app closed, `upgrade_check.py` passed:
  - 9597 rows before, 9613 after, and 0 schema differences from a fresh install (41 tables);
  - integrity and foreign keys clean, and no orphans;
  - `domains_pins_v1` moved 2 pins, `domains_m3_v1` made 5 associations and 5 enrolments (1 archived), 1 progress row
    and 15 private sections, and `domains_plans_v1` had nothing to move;
  - the backup was taken first.

  The learner's files were unchanged (hashes before and after), and the copy was deleted. The script now also calls
  the Domains list, the no-context lists and every preparation's roadmaps, Workspace and Evidence (8 preparations,
  all 200). This found the backup name in §9.6, now corrected.
- **[Fact] E4, the docs.**
  - CLAUDE.md: the pass over every D1 mention (decision 6 replaces it), and a phase E entry.
  - The wiki: a new `Domains.md`; `Architecture.md` (41 tables, Domain scope, `prepare_database()` and the data
    steps); `Readiness.md` (a Domain has no readiness).
  - Release notes, with the recovery procedure: `docs/releases/domains.md`.
- **[Fact] E2, the full Playwright run** (`PREPBENCH_E2E_WORKERS=3`, 2026-12-10): 114 passed and one failed under load
  (`roadmap-sheets.spec.ts`, "socket hang up"), which passed alone (3 of 3).
  - The performance project, skipped by that failure, then ran alone and failed for a real reason. Its seed imported a
    roadmap with a start date and weekly budget into no preparation, which phase B made a refusal (§12.1). It had not
    run since, because every full run since phase B had a load failure somewhere, and the project runs only when
    everything else passes.
  - The seed now imports into the preparation it already picks. It passes, every timing inside its budget.
  - The navigation crawl ran with Vite's `fs.allow` widened for the run only (the worktree reaches `node_modules`
    through a junction); the config is unchanged.
- **Not in phase E.** Dropping the legacy columns and `subject_content_packs` (§4.1, principle 5) is a later
  clean-up release.

---

## 13. Open items

**O1 [Resolved 2026-12-08 by decision 22: option 1].** Deleting a Track deletes its enrolments
with it; archiving the Track is the way to keep everything. Implemented in §4.2, §4.4, §6.6, §7 and
§10.1 (tests 16-18). The analysis is kept below as the record.

**O1: deleting a Track under M-3.**

Today deleting a preparation deletes its questions and mocks, and *unlinks* its roadmaps. Their
progress stays on the roadmap, because progress lives on the roadmap. Under M-3 progress belongs to the
Track's enrolments, and an enrolment must have a context, so "unlink and keep" has nowhere to go.

Options:
1. **(Recommended) Delete the Track's enrolments with it.** That deletes their progress,
   demonstrations, reads, private sections and plan sheets, listed with counts in the typed
   confirmation that already lists questions and mocks. Deleting stays "destroy". Archiving the Track
   stays the way to keep everything.
2. Refuse to delete a Track that has enrolments with evidence until the learner deactivates or exports
   them.
3. Tombstone Tracks as Domains are tombstoned. This adds `deleted_at` to `subjects` and changes every
   preparation query, which is the largest change.

`roadmap_enrolments.subject_id` stays RESTRICT as a safety net: only the service's explicit delete,
after the typed confirmation, removes enrolments.

**Settled here [Design], open to review:**
- Domain names can't repeat a live Domain's or a Track's name.
- A Track leaving its Domain archives enrolments that existed only through the Domain.
- ~~Import offers Start here rather than activating.~~ Replaced in phase B: importing in a Track
  starts it there (§12.1).
- "Planned hours completed" counts each topic once.
- Sharing a private section can't be undone.
- The backup is kept until the learner deletes it.

---

## 14. Approval

| Gate | What approval means |
|---|---|
| 2 | §4 and §9 are the schema and the migration, including the recovery procedure |
| 3 | §5, §6, §7, §8 and §11 are the impact, and §10 the test plan |
| Then 5 | Phase A may start once Gates 2 and 3 are approved. No open item blocks it (O1 resolved by decision 22) |

**Approved 2026-12-08** by the product owner: Gate 2 (§4, §9) and Gate 3 (§5-§8, §10, §11), with O1
resolved by decision 22.
