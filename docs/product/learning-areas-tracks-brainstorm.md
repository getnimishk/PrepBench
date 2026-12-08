# Learning Areas, Learning Tracks and Resource Ownership: brainstorm report

> **Historical: superseded (2026-11-02).** This report's recommendations were not adopted:
> - Option E, the certification-to-skill "family" link;
> - the Option D "find it" revision in §0;
> - DR-2, DR-5 and DR-6.
>
> The settled architecture is C (Hybrid grouping) with separate Learning Areas and M-3 roadmaps. The
> authoritative decision register is **`learning-areas-scope-and-roadmaps.md` §0**. This report is
> kept for its repository research (§2-§5) and as the record of the rejected reasoning. Don't
> implement from it.

**Status: decision support only. Nothing here is approved or built.** Every recommendation is a
proposal for the product owner (the learner) to accept, change or reject. This report reopens no
settled decision on its own authority. Where it touches one (D1, the parked "a certification has no
study guide" item), it says so and gives the evidence.

**Labels used throughout**

| Label | Meaning |
|---|---|
| **[Fact]** | Verified in the repository at the commit below, or in a scratch copy of the learner's database |
| **[Decision]** | A recorded, settled product decision (CLAUDE.md, the skills plan, phase contracts) |
| **[PO]** | A product-owner preference from the brief, not yet a decision |
| **[Assumption]** | Taken as true without verification |
| **[Inference]** | Concluded from facts, not directly observed |
| **[Proposal]** | This report's recommendation |
| **[Unknown]** | Could not be settled by inspection |

---

## 0. Decision update (2026-11-02): DR-1 answered

> **Superseded (2026-11-02).** A red-team review did not approve this report's recommendation.
> The answer below concerned CCDAK's guide only and should not have demoted the broad Area
> requirement, which the PO has confirmed. DR-2, DR-5 and DR-6 are withdrawn. See
> `learning-areas-architecture-comparison.md`, §1 and §11. §0.1's question-to-chapter measurement
> still stands.

**[Decision] The learner answered DR-1: "Just find it."** From a certification such as CCDAK, they
want to *find* the technology's guide quickly. They do not want to study there. This changes the
recommendation:

- **Option E's link from a certification to its skill (DR-5) and the write rule that came with it
  (DR-6) are no longer recommended.** Both move to "safe to defer". D1 and the parked structure stay
  as they are.
- **The recommendation is now Option D only:** keep the model, and make the guide findable.
  Sections 1-15 are left as written, for the record of the reasoning. The sections from §16 on, and
  this section, reflect the answer.

### 0.1 New evidence: "Read the chapter" can't simply be derived from citations

The parked note assumed a question-to-chapter link "can mostly be derived", because questions and
chapters cite the same notes sections. **[Fact]** Measured on the repository sources (the
`sources` arrays in each bank's `src/*.json` against each chapter's `sources:` line in
`packs/<pack>/src/*.md`):

| Bank | Questions | Cite no notes section a chapter cites | Match exactly 1 chapter | Match 2-3 | Match 4 or more |
|---|---|---|---|---|---|
| CCDAK → `kafka` (21 chapters) | 312 | **146** (cite only the CCDAK exam research) | 0 | 25 | 141 |
| DBDEA → `databricks` (24) | 300 | 0 | 40 | 115 | 145 |
| DBDEP → `databricks` (24) | 182 | **61** (all cite §25, which no chapter cites) | 13 | 53 | 55 |

**[Inference]** The notes sections are broad: Kafka §13 is cited by 13 of the 21 chapters. A
section-level match therefore usually names a *set* of chapters, not "the chapter".

**[Fact]** Imported questions keep what such a link would need: `tags = [bank, id]` and a
"Sources: notes §N (…)" line at the end of the explanation (`backend/scripts/build_question_bank.py`
lines 36-37, 93, 102). So a mapping kept in the repository, keyed by bank and question id, would work
for questions the learner has already imported, with no change to their database.

**[Fact] Content gap found:** 61 of the 182 Professional questions (the topics from notes §25: UDFs,
window functions, VARIANT, Lakehouse Federation, OpenSharing and others) have no guide chapter at
all. Whatever link is chosen, those questions have nowhere to point.

### 0.2 Revised recommendation (Option D, "find it")

Proposals, in order of value per effort:

1. **F1: "Study guide for this certification" on the certification's own screens** (Home, the
   Certification hub, the Study Library). The link opens the guide at its latest version, read-only,
   as `/learn/guides/:packId` already does with no preparation chosen.
   - Needs one editorial fact per certification: certification string → guide pack (`CCDAK` → `kafka`;
     both Databricks certifications → `databricks`).
   - That fact lives in a repository table pinned by a test, like the six-subject capability table and
     the banks' exact `certification` match. It is never inferred from names.
   - Reading needs no attachment. Practising (scenarios, labs) still needs the pack on a skill, and
     the panel says so.
2. **F2: a "Browse guides" catalogue** that lists every built-in pack and works with or without a
   preparation (fixes P4).
3. **F3: "Related chapters" on a question,** in review and practice reveal, never during a mock.
   Chapters are ranked by how many cited sections they share, up to three, with honest wording:
   "Chapters that cite the same notes", not "the chapter". Where nothing matches (146 CCDAK, 61
   Professional), show nothing.
   - A precise one-chapter link would need an authored `chapter` per bank question, held to the pack
     by a test. That is content work across about 800 questions. **[Proposal] Defer it** unless F3's
     ranked list turns out to be too vague in use.
4. **F4: picker grouped by technology** (DR-12 lite). Display only, with the grouping set by the
   learner. **Lowest priority:** once F1 exists, the picker is no longer the way to find the guide.
5. **Unchanged and still worth doing:** explicit roadmap choice when there are several (DR-9), and
   an unassigned roadmap never shown as active (DR-10).

**[Fact] Still a learner action, needing no code:** the Kafka Lab and scenarios become reachable
only once a skill has the `kafka` pack. F1 makes the Kafka *guide* findable from CCDAK; practising
still needs that skill.

**Possible follow-up, a content decision:** a Databricks guide chapter (pack v3) covering notes §25,
so the 61 Professional-only questions have a chapter to point to.

---

## 1. Executive summary

1. **[Fact] PrepBench already has most of the proposed model, under other names.** A *Skill*
   preparation behaves almost exactly like the proposed *Learning Area*: it has no readiness ("can never
   be ready, only practised", `backend/app/models/subject.py`), and it is where general resources
   attach (content packs, roadmaps, labs, scenarios). A *Certification* preparation behaves like an
   objective-specific *Learning Track*: it owns questions, mocks, the pass mark and readiness. What is
   missing is the **link between the two**. Today a certification and the skill behind it are unrelated
   rows.

2. **[Fact] The real, current pain is narrower than the brief suggests, and it is concrete.** In the
   learner's own data (scratch copy, 2026-11-02):
   - There is **no Kafka skill**, and the `kafka` pack (21-chapter guide, 18 scenarios, the Kafka Lab)
     is attached to **no preparation**. The Kafka Lab and scenarios are therefore unreachable. The
     guide opens only by typed URL.
   - The two Databricks certifications hold **482 questions** and have **no guide, scenarios or lab**.
     Those belong to the Databricks Data Platform skill.
   - The Kafka roadmap (45 topics) is linked to **CCDAK, the certification**, not to a skill.
   This is the parked item recorded in CLAUDE.md on 2026-11-02.

3. **[Inference] The proposed three levels (Area → Skill-Development Track → resources) put two
   near-identical containers on top of each other.** An "Azure Area" with general roadmaps, guides and
   labs, and an "Azure Skill Development" track with roadmaps, guides and labs, differ only in a label.
   Neither has readiness, and in this codebase roadmap progress lives on the roadmap row, wherever it
   is attached. The learner would have to decide where every resource lives twice.

4. **[Proposal] The simplest viable model is "Option E: a technology family".** Keep the Subject as the
   single preparation entity (the track, the unit of isolation that Phases 4 and 8 hardened). Treat a
   Skill preparation as the technology's home, which is the Area in all but name. Add **one optional,
   learner-set link** from a Certification to the Skill it belongs to. Through that link the
   certification *shows* the skill's guide, scenarios and lab. Questions, mocks and readiness stay the
   certification's own. Group a family together in the preparation picker. Add a read-only guide
   catalogue that works with no preparation chosen. This is the parked options 2 + 6, with a small slice
   of 5. **D1 is not lifted**: packs still attach only to skills.

5. **[Proposal] Push back on one working preference.** The brief prefers that content progress not be
   shared across objectives. Here that would split one learner's scenario and lab history between a
   skill and its certification for no gain. Readiness comes from full mocks only [Decision], so a
   scenario attempt can never inflate certification readiness. Record content practice **once, on the
   preparation that owns the content** (the skill). Keep the objective-specific evidence (questions,
   mocks, readiness) where it already is. The isolation that matters is already enforced.

6. **[Fact] Migration is cheap right now and will not stay cheap.** All 414 roadmap topics are
   `NOT_STARTED`. There are 0 topic demonstrations, 6 learning attempts, 7 learner mocks (all PSM I) and
   0 roles. Any structural change costs least before real progress builds up. That argues for deciding
   soon, not for building something big.

7. **[Proposal] Not now:** nested Areas, an "Interview Preparation" track type, a resource library with
   many-to-many associations, a roadmap template/enrolment split, and folding Roles into tracks. Each
   adds a concept and has no current use in the data.

---

## 2. Repository baseline

| Item | Value |
|---|---|
| Branch | `main` (clean working tree) |
| Commit | `66e82cd6d0a3e145133aae4905bd4a635139ba0a` (Merge PR #124) |
| Date of inspection | 2026-11-02 |
| Learner data | Read from a **scratch copy** of `backend/data/exam_simulator.db` + `-wal`, made by file copy as CLAUDE.md's audit procedure describes. The real file was never opened through SQLite. Nothing was written. |
| Tests run | **None.** This was a read-only investigation. |
| Tests inspected | Named from CLAUDE.md, not opened: `test_subject_isolation_hardening.py`, `test_preparation_isolation.py`, `test_phase8_isolation_matrix.py`, `test_learning_attempt_isolation.py`, `capabilities.test.ts`, `kafkaLab/lab.test.ts`. Their assertions were **not read** for this report. |

**Paths read**

- Models: `backend/app/models/subject.py`, `subject_content_pack.py`, `roadmap.py`, `role.py`,
  `learning_attempt.py`, `spaced_repetition.py`, `lab_journal_entry.py`, `practice_recording.py`. The
  ownership columns of `question.py`, `exam_session.py` and `interview_question.py` were scanned.
- Services: `subject_service.py` (create, delete), `content_pack_service.py` (attach, detach,
  `linked_pack_for_roadmap`), `roadmap_service.py` (summary and detail), `readiness.py` (signatures),
  `repositories/subject_repository.py` (`session_belongs_to`).
- Seed: `backend/app/utils/seed_subjects.py`.
- Frontend: `context/PreparationContext.tsx`, `components/common/PreparationPicker.tsx`,
  `services/roadmapChoice.ts`, `services/api.ts` (`getScopedRoadmaps`), `services/capabilities.ts`,
  `types/capabilities.ts`, `services/adfLab/lab.ts`, `services/kafkaLab/lab.ts`,
  `services/scenarios/scenarioAttempts.ts`, `pages/RoadmapListPage.tsx`, `pages/StudyLibraryPage.tsx`,
  `pages/GuidePage.tsx`, the route list in `App.tsx`.
- Decisions: `CLAUDE.md`, `docs/implementation/skills-and-content-packs-plan.md` §1 (D1-D14).

**Could not be verified**

- Whether the learner *wants* broad areas like "Azure". There is no user research, only the brief.
- Any UI behaviour by rendering. No app was run.
- What the test files listed above actually assert.
- `docs/proposals/*.pdf` (two earlier architecture proposals). Not read; they may bear on this.
- Readiness internals beyond their signatures, and `home_service.py` beyond the slug rule CLAUDE.md
  cites.

---

## 3. Existing domain model (verified)

```mermaid
erDiagram
    SUBJECT ||--o{ SUBJECT_CONTENT_PACK : "attaches (skills only, D1)"
    SUBJECT ||--o{ ROADMAP : "owns (nullable, SET NULL)"
    SUBJECT ||--o{ QUESTION : "owns (SET NULL; deleted with subject)"
    SUBJECT ||--o{ EXAM_SESSION : "owns (SET NULL; deleted with subject)"
    SUBJECT ||--o{ LEARNING_ATTEMPT : "owns (SET NULL; unlinked on delete)"
    SUBJECT ||--o{ INTERVIEW_QUESTION : "owns (SET NULL; NULL = shared library)"
    ROLE ||--o{ ROLE_REQUIREMENT : has
    ROLE_REQUIREMENT }o--o| SUBJECT : "learner-confirmed link"
    ROADMAP ||--o{ ROADMAP_PHASE : has
    ROADMAP_PHASE ||--o{ ROADMAP_TOPIC : has
    ROADMAP_TOPIC ||--o{ TOPIC_DEMONSTRATION : "evidence (CASCADE)"
    ROADMAP_TOPIC ||--o{ TOPIC_GUIDE_SECTION : "learner/AI/course notes"
    QUESTION ||--o| SPACED_REPETITION : "one card per question"
    INTERVIEW_QUESTION ||--o{ PRACTICE_RECORDING : takes
    PACK_FILE ||..o{ SUBJECT_CONTENT_PACK : "pinned version (D4)"
```

**[Fact] Subject** (`subjects`) is the preparation. Its fields are `kind` (`certification | skill`),
a unique `slug`, `certification` (matched to `Question.certification`), the exam profile (`pass_mark`,
`exam_question_count`, `exam_minutes`), `target_exam_date`, `is_archived`, `display_order`. **There is no
parent, group, family or area column.** Its docstring: "Subjects, not formats, are what the navigation
grows with … adding one costs a row rather than a screen."

**[Fact] The learner's preparations** (scratch copy):

| id | name | kind | questions | packs | live roadmaps |
|---|---|---|---|---|---|
| 1 | Scrum / PSM I | certification (85%) | 709 | — | — |
| 2 | Databricks Data Platform | skill | — | `databricks` v2 | 8 (108 topics); 7 is archived |
| 3 | System Design | skill | — | — | — |
| 4 | Confluent Certified Developer for Apache Kafka | certification (83%) | 312 | — | 1 (Kafka, 45 topics) |
| 5 | Agentic AI | skill | — | — | 5 (77 topics) |
| 6 | ADF | skill | — | `adf` v2 | 6 (61 topics) |
| 7 | Databricks Data Engineer Associate | certification (85%) | 300 | — | — |
| 8 | Databricks Data Engineer Professional | certification (85%) | 182 | — | — |
| — | (no preparation) | — | 3 | — | 3 "Storage FileSystems…" (63 topics) |

Notes:

- CLAUDE.md still says CCDAK has 0 questions. The data now shows 312. Rule 12 and the Conventions
  table are stale on that point.
- **[Fact]** The `kafka` and `adls` packs are attached to nothing.

**[Fact] Roles** (`roles`, `role_requirements`, `role_diagnostic_attempts`) are a separate workflow
(D8). A requirement can link to a skill only when the learner confirms it, and a role has no readiness.
The learner has **0 roles**.

---

## 4. Existing resource ownership (verified)

| Resource | Owner today | Content vs. progress | Lifecycle | Evidence |
|---|---|---|---|---|
| **Roadmap** | `roadmaps.subject_id`, nullable. Several per subject allowed. NULL = "not linked" group | **One row holds both curriculum and progress.** Topic `status`, `progress_percentage`, `completed_at` sit on `roadmap_topics`. No template/enrolment split, on purpose | Subject delete → unlinked (SET NULL). Archive is its own flag | `models/roadmap.py` (Roadmap docstring: "Deliberately NOT split into template + enrollment"; `subject_id` comment) |
| **Topic demonstration** | Topic (CASCADE) | Evidence, append-only | Deleted with the topic | `TopicDemonstration` |
| **Topic guide section** | Topic | Learner/AI/course notes; `read_at` recorded, "deliberately not evidence" | With the topic | `TopicGuideSection` (596 rows in the learner's data) |
| **Study Guide (pack chapters)** | Repo file `content/packs/<id>/v<N>.json`. Made available through `subject_content_packs` (skill only, version pinned) | Content is shared and read-only. **Reading progress is not tracked** (D6) | Detach or subject delete removes only the link | `content_pack_service.attach` lines 85-92 refuses a non-skill; `subject_content_pack.py` |
| **Scenarios** | Pack file (content). Attempts in `learning_attempts` with `subject_id`. uid `s<subject>:<pack>@<ver>:<scenario>:<part>` | Content shared; **progress per preparation and per pack version** | Attempts unlinked on subject delete | `scenarioAttempts.ts:104`; D7 |
| **Say-it answers** | `interview_questions`, unique on (`source_ref`, `subject_id`) | Per preparation | Unlinked on delete | `interview_question.py:33` |
| **ADF / Kafka / Databricks labs** | Code (models in `services/*Lab`). Eligibility = the pack attached to the chosen preparation | Attempts per preparation (`ab:`, `kb:`, `dbl:` uids carry the subject) | Attempts unlinked on delete | `adfLab/lab.ts:53` `hasLabPack`, `kafkaLab/lab.ts:131` |
| **Lakehouse Lab** | The `databricks` slug (D11) | Attempts per preparation; journal has no subject (`lab_journal_entries`) | — | capabilities `lakehouseLab` |
| **Questions / bank** | `questions.subject_id` (FK, the only scope, Phase 4 hardening) | Per preparation | **Deleted** with the subject | `subject_service.delete` |
| **Mock exams / history** | `exam_sessions.subject_id`, with a certification-string fallback | Per preparation | **Deleted** with the subject | `subject_repository.session_belongs_to` |
| **Spaced repetition** | One card per question (unique `question_id`) | Inherits the question's owner | With the question | `spaced_repetition.py` |
| **Readiness** | Computed on read from that subject's full mocks and `pass_mark` | Never stored | — | `readiness.compute(...)`, CLAUDE.md |
| **Workspace / Evidence** | Read models: `subject_id`, or a labelled "no preparation" panel | Derived, nothing stored | — | Phase 6 contract |
| **System design attempts, design reviews** | No owner (attributed to the `system-design` slug) | — | — | Phase 6 known gap |

**[Fact] Active context.** One selected preparation id in `localStorage`
(`prepbench.selectedPreparationId`, `PreparationContext.tsx:33`). A missing, invalid or archived id
resolves to `null` and is never `list[0]` [Decision]. With `null`, capabilities are `UNASSIGNED`. The
picker groups by `kind` only, certifications then skills (`PreparationPicker.tsx:54-55`).

**[Fact] Archive vs delete.** Archive hides a subject from the picker and keeps everything. Delete
requires the typed name. It deletes questions and exam sessions, unlinks roadmaps, attempts, interview
questions and role requirements, and the pack links go by CASCADE (`subject_service.py` 232-300).
SQLite reuses a deleted subject's id, and the uid scheme steps past it (CLAUDE.md).

**[Fact] What works with no preparation chosen:**
- `/learn/guides/:packId` renders any pack at its latest version with "No preparation selected"
  (`GuidePage.tsx:69-74`).
- Unassigned roadmaps are listed.
- Workspace and Evidence show the "no preparation" panel.

There is **no page that lists the built-in guides** outside preparation create and edit
(`getContentPacks` is called only from `PreparationNewPage`, `PreparationEditPage` and `rolePacks.ts`).
The Study Library, scenarios and labs all need a preparation.

---

## 5. Confirmed UX and architecture problems

| # | Problem | Status | Evidence |
|---|---|---|---|
| P1 | A certification cannot reach the guide, scenarios or lab of its technology | **[Fact]**, parked by the learner 2026-11-02 | D1 check in `content_pack_service.attach`; the data in §3 |
| P2 | The Kafka guide, scenarios and lab are unreachable because no Kafka skill exists | **[Fact]** | `kafka` pack attached to nothing; `hasKafkaPack` |
| P3 | Related preparations look unrelated. The picker splits by kind, so "Databricks Data Platform" sits apart from its two certifications | **[Fact]** (grouping); **[Inference]** (confusion) | `PreparationPicker.tsx` |
| P4 | The guides can't be browsed without a preparation, even though the guide page works without one | **[Fact]** | `GuidePage.tsx`; no catalogue route |
| P5 | Where a preparation has several live roadmaps, Home, the Study Library and the Roadmaps page's "Active Syllabus" pick one **silently**: in-progress first, then completed, then most recent | **[Fact]** (logic); latent, since no preparation has 2+ live today | `roadmapChoice.ts:19-36` |
| P6 | A preparation with no roadmap of its own is offered the **unassigned** roadmap as "Active Syllabus" (`linked: false`). Home ignores unlinked, but the Roadmaps page button does not appear to | **[Fact]** (`chooseRoadmap`); **[Inference]** (button), not rendered | `RoadmapListPage.tsx:191, 316-318` |
| P7 | Roadmap progress lives on the roadmap row, so a roadmap can't be shared by two preparations without sharing its progress | **[Fact]** (by design) | `Roadmap` docstring |
| P8 | Broad intent ("I want to learn Azure") has no home. You must create a preparation, and for content that preparation must be a skill with a pack | **[Fact]** (mechanics); **[Unknown]** (how often the learner has this intent) | — |

**[Inference]** P1, P2 and P4 are the problems that touch the learner's real material today. P8 is
the brief's main motivation, but **no broad, cross-technology content exists** to fill an "Azure"
area: the Azure-related packs are `adf` and `adls`, one technology each.

---

## 6. The proposed Learning Area and Track model: assessment

### 6.1 Learning Area as a first-class entity

| Question | Assessment |
|---|---|
| Persistent entity, or only grouping? | **[Proposal] Grouping first.** The only behaviour an Area needs that a Skill doesn't already have is "contains other preparations". A grouping link gives that. A separate table is justified only if an Area must exist with **no skill** and still own resources, and a Skill with no objective is already exactly that. |
| Zero, one or many tracks? | Zero or more. That is natural. |
| Zero resources? | Yes. An empty skill with no pack is valid today (Agentic AI has only a roadmap). |
| Custom areas? | Yes. Learners already create skills. |
| Nested? | **[Proposal] No.** Azure → ADF → ADF certification is three levels, and the only content is per technology. Nesting brings the cycle, move and inheritance rules for no current content. |
| Unrelated track types in one area? | Allowed, but it should be the learner's choice, never inferred from names. |
| A track in two areas? | **[Proposal] No.** One parent at most. Many-to-many makes "where does my progress show" ambiguous. |
| An area with no objective? | Yes. That is a Skill's definition: "only practised". |

**[Inference] Conclusion:** a separate Learning Area entity duplicates the Skill. If the learner later
wants a true umbrella ("Azure" over ADF, ADLS and Databricks), one *display-only* grouping can be added
on top. Treat that as a separate, deferrable decision (DR-12).

### 6.2 The Learning Track model

- **[Fact]** The Subject already is the preparation context: it owns isolation, readiness and evidence
  scope. Phases 4 and 8 built and tested isolation around `subject_id`. **[Proposal] Keep it as the
  track.** Do not introduce a second context entity.
- Must a track belong to an area? **[Proposal] No.** Scenario 5 (certification only) must stay a
  single row with no parent.
- Movable? Yes. Relinking is cheap, since nothing about ownership moves with it (§8).
- **Track types.** Skill and Certification already exist. **[Proposal] Don't add "Interview
  Preparation" as a kind:**
  - interview capability is already *derived* per preparation (scenario Say-it questions, lab
    questions);
  - job-specific interview prep already has its own workflow (Roles, D8);
  - a third kind would touch "every readiness and kind switch in the app" (the reason D8 gave for not
    making Role a subject kind);
  - the learner has 0 roles, so there is no usage signal yet.
- **Role Preparation: keep it separate [Decision D8 stands].** It "borrows" evidence from linked
  skills, which is already the family idea applied to a job.

### 6.3 Naming

| Term | Learner reading [Inference] | Verdict |
|---|---|---|
| Preparation (current) | Fits "I'm preparing for an exam". Odd for "I'm exploring Azure" | Keep as the umbrella word in settings and edit screens |
| Learning Area | Clear for a broad subject, but it adds a noun | Usable as the label for a skill's home, if one noun is added |
| Learning Space / Domain | "Space" suggests a workspace; "Domain" clashes with exam domains, which readiness already uses (`_domain_readiness`) | Avoid "Domain" |
| Learning Track / Path | "Path" suggests an ordered sequence, which is what a roadmap is | Avoid "Path"; "Track" is fine |
| Learning Goal | Good for certifications ("pass CCDAK") | Possible label for a certification |

**[Proposal]** Lead the picker with the **technology name** ("Apache Kafka") and label its entries by
intent ("Learn", "Certify: CCDAK"). Don't add both "Area" and "Track". Testing two or three labels with
the learner is the next brainstorm step (§17).

---

## 7. Hybrid resource ownership: assessment

The brief's central principle: *useful general resources without first creating a track.*

**[Fact]** Reading guide content does not need ownership: the guide page already renders without a
preparation. Only **progress** (attempts, demonstrations, mocks) needs an owner. So the principle can
be met mostly by **availability**, not by moving ownership.

### 7.1 Roadmaps

- Belong to an area *and* a track? **[Fact]** Not possible without sharing progress (P7).
  **[Proposal]** Keep one owner per roadmap. A family member *displays* the home's roadmap with
  "from Apache Kafka" and links to it. It does not get its own progress over the same topics.
- General vs objective-specific: the distinction is in the content, not the schema. A certification
  may own an exam-blueprint roadmap, and its skill may own a mastery roadmap. Both already work.
- Several roadmaps per preparation: **[Fact]** allowed (Databricks has two, one archived).
- Reuse of one definition: **[Fact]** today you re-import. A template/enrolment split is the "additive"
  migration the docstring describes. **[Proposal] Defer it.** Single learner; no case for two passes.
- **ADF with several roadmaps [Proposal]:**
  - 0 live → an empty state with import and link actions.
  - 1 live → open it directly.
  - 2+ live → the learner **marks one** as "the one I'm working from" (stored on the preparation),
    and every surface that names a next topic uses it.
  - Until it is marked, show a choice. Never rank one silently (fixes P5).
- An unassigned roadmap is never presented as a preparation's active syllabus (fixes P6). It stays in
  its own labelled group.

### 7.2 Study Guides

- **[Decision]** Packs are versioned repo files and a skill pins a version (D3, D4). Content is shared;
  there is no reading progress (D6).
- **[Proposal]**
  - A certification linked to a skill shows the **skill's pinned version** of the skill's packs:
    one guide, one version, no drift (the reason parked option 1 was rejected).
  - A "Browse guides" catalogue lists every pack, readable with or without a preparation, and says
    which preparations use it.

### 7.3 Scenarios

- **[Fact]** Attempts are keyed by subject and pack version.
- **[Proposal]** In a family, scenario attempts are recorded **against the home skill** (the
  preparation the pack is attached to), even when opened from the certification:
  - one history;
  - no duplicate Say-it rows (the unique key is `source_ref` + `subject_id`);
  - certification readiness isn't affected, since it comes from mocks only.
- Certification-specific scenarios don't exist and aren't planned. If added, they would belong to the
  certification.

### 7.4 Learning Labs

- **[Fact]** Eligibility is the pack attached to the chosen preparation.
- **[Proposal]** Eligibility becomes "the chosen preparation's packs, or its home skill's". Attempts
  are recorded on the pack's owner, as with scenarios. The Lakehouse Lab stays on the `databricks`
  slug (D11).

### 7.5 Other resources

| Resource | Proposed owner | Why |
|---|---|---|
| Questions, banks, mocks, exam history, spaced repetition, readiness | **The certification, unchanged** | Hardened isolation; readiness needs a pass mark |
| Topic demonstrations, guide sections | The roadmap's owner, unchanged | They hang off topics |
| Notes and the Workspace | The preparation, unchanged | — |
| Evidence page | Per preparation. A certification also shows a labelled "From Apache Kafka (your skill)" panel, never merged | Same pattern as the Phase 6 "no preparation" panel |
| Content packs | A skill attaches them (D1); family members inherit availability | — |

---

## 8. Shared resource architecture

What "sharing" covers, separated out:

| What is shared | Today | Proposed (family) |
|---|---|---|
| 1. Resource **content** | Pack files, shared by all | Unchanged |
| 2. Resource **metadata** (titles, chapter maps) | From the pack file | Unchanged |
| 3. Resource **availability** | Per preparation via `subject_content_packs` | Preparation's own **plus its home skill's** (derived, not copied) |
| 4. Learner **progress** | Per preparation | Per **owning** preparation. A family sees its home's progress read-only |
| 5. Learner **evidence** | Per preparation | Unchanged. Certification evidence (mocks) is never mixed with skill evidence |

Options:

| Option | Integrity | Versioning | Progress | Migration | API / FE complexity | Verdict |
|---|---|---|---|---|---|---|
| A. Duplicate (attach the pack to each preparation; parked option 1) | Copies drift (different pinned versions) | Per copy | Split across copies | Lift D1 | Low | **Reject.** Three guides, three histories |
| B. Shared definitions linked to many owners | Good | One per link, so it can still drift | Ambiguous unless keyed per link | New association rules | Medium | Possible, but heavier than needed |
| C. Library + contextual associations (many-to-many) | Good | Needs rules | Needs "which context" on every attempt | Large | High | **Over-built** for one learner and 4 packs |
| **D. Inherit through one parent link** | One owner per resource | One pin, the skill's | One history | One nullable column | Low | **[Proposal]** |

**[PO] challenged.** "Content may be reusable, but progress and evidence should not be automatically
shared across objectives." Agree for **evidence that decides an objective**: mocks and readiness stay
strictly per certification. Disagree for **content practice inside one family**: splitting it serves
no objective, because nothing objective-specific reads it. The open question, DR-6, is whether the
learner would ever want separate scenario histories for "learning Kafka" and "preparing for CCDAK".

---

## 9. Progress and readiness

- **Area progress:** **[Proposal] None.** No aggregate percentage. A skill's existing roadmap progress
  is its "learning progress", as today.
- **General resource completion:** guide reading isn't tracked (D6). Scenarios and labs are tracked on
  their owner.
- **Area activity counting toward a track:** **[Proposal]** It isn't counted. It is **shown**, labelled
  by source. Readiness stays strictly the certification's (mocks only) [Decision].
- **One activity in several tracks:** it is recorded once, on its owner, and displayed wherever it is
  relevant. Because it is recorded once, it can't be counted twice.
- **Duplicate completion:** a demonstration hangs off one topic; one roadmap has one owner.
- **Problem found [Inference]:** the roadmap-next rule (`services/roadmapNext.ts`) and Home lead a
  skill with its roadmap (rule 12). With inheritance, a certification's Home could show *two* roadmaps,
  its own and its home's. **[Proposal]** It shows its own as primary, and the home's as one labelled
  link.

---

## 10. Learner scenarios (under the proposed family model)

**S1. Broad Azure.**
- The learner creates the skill "Azure", with no pack and no roadmap.
- They see an empty skill Home with "Browse guides", which lists ADF and ADLS.
- They can read those guides there. Practising (scenarios, labs) needs the pack attached to a
  preparation.
- Later they create the skill "ADF" and attach `adf`.
- **Confusion risk:** "Azure" and "ADF" are siblings, not parent and child (no nesting). The learner
  may attach `adf` to "Azure" as well, which gives two histories. **[Proposal]** When attaching a pack
  that another preparation already has, warn: "ADF already uses this guide. Practise there, or keep a
  second history?" A display-only umbrella (DR-12) would answer this later.

**S2. ADF with several roadmaps.**
- The ADF skill (id 6) has one live roadmap today.
- If the learner imports a second, the Roadmaps page shows both and asks which one they're working
  from. Home and the Study Library then use that choice.
- Progress is per roadmap. Switching doesn't move it.

**S3. Kafka.**
- The learner creates the skill "Apache Kafka" and attaches `kafka`, which brings the guide, the
  scenarios and the Kafka Lab.
- They link CCDAK (id 4) to it.
- CCDAK's Study Library shows the Kafka guide "from Apache Kafka", and its scenario and lab links open
  under the skill.
- CCDAK keeps its 312 questions, mocks and readiness.
- The Kafka roadmap stays on CCDAK unless the learner moves it (CLAUDE.md: a learner action).
- **Risk:** the learner may expect the roadmap on the skill. Offer the move on the link screen; never
  move it automatically.

**S4. Databricks.**
- Link Associate (7) and Professional (8) to Databricks Data Platform (2).
- Both see the 24-chapter guide, the 18 scenarios, the Databricks Lab and the Lakehouse Lab link.
- Each keeps its own bank, its 85% target and its readiness.
- The picker shows the family together.
- This answers parked option 4's objection: neither certification is left without a guide.

**S5. Certification only.**
- The learner creates the certification, with no link. This is exactly today's flow, with nothing extra.
- Optionally they can be told "this has no study guide; link it to a skill to get one".

**S6. Interview preparation (Azure Data Engineering).**
- Two existing routes: a **Role** from a job description, linked to the ADF, ADLS and Databricks
  skills (D8, D9), or the Interview hub of each skill.
- No new kind is needed.
- **Confusion risk:** Roles live under Preparations but outside the picker. Whether they should appear
  in the picker is DR-11.

**S7. General resources first, then a track.**
- Reading guides leaves no record (D6).
- If the learner practised scenarios under "Azure" and then creates "ADF", that history stays under
  "Azure". **[Proposal]** It is not moved automatically. Attempts can't move between preparations by
  design (a PATCH that changes `subject_id` is a 400, CLAUDE.md).
- This is a reason to steer the learner to attach a pack to only one preparation (S1).

**S8. Several interests.**
- Families shrink the picker:
  - Databricks (skill + 2 certifications)
  - Kafka (skill + CCDAK)
  - ADF
  - Agentic AI
  - PSM I
  - System Design
- That is 6 headings over 8+ entries, against today's two flat lists by kind.

**S9. Lifecycle.**
- *Archive a skill:* its certifications keep the link. Show the inherited guide with "your Apache Kafka
  skill is archived". Inherited material doesn't silently vanish.
- *Delete a skill:* the link is SET NULL, so certifications become standalone. Inherited attempts
  become unlinked, as today.
- *Move a certification to another skill:* change the link. Nothing else moves.
- *Delete a certification:* unchanged. Questions and mocks are deleted; the skill is untouched.
- *Never infer a link from names* (the Phase 4 lesson about token matching).

---

## 11. Alternative architecture comparison

Scores are relative. **[Inference]**: none has been tested with the learner.

| | A. Area→Track, hybrid | B. Area→Track, all Track-owned | C. Tracks + tags | D. Current + UX only | **E. Family (skill home + linked objectives)** |
|---|---|---|---|---|---|
| Learner comprehension | Medium: two new nouns | Medium | High for grouping; weak for content | High, but P1/P2 remain | High: one new idea, "linked to" |
| Navigation | Deep (3 levels) | Deep, and empty Areas | Flat | Flat | 2 levels |
| Broad intent | Strong | Weak (tracks first) | Weak | Weak | Medium (a skill with no objective + catalogue) |
| Specific objective | Strong | Strong | Strong | Strong | Strong |
| Ownership clarity | Low: Area vs Skill track ambiguity | Medium | High | High | High: one owner per resource |
| Shared content | Needs Option B/C rules | Duplicates | Unsolved | Unsolved | Inherited |
| Progress integrity | Risky (Area roadmap progress) | Good | Good | Good | Good |
| Domain complexity | High (new entity, ownership on 2 levels) | Medium-high | Low | None | Low (1 column + derived reads) |
| Migration risk | High: every scope rule is reconsidered | High | Low | None | Low |
| Extensibility | High | Medium | Medium | Low | Medium. An umbrella grouping can be added later |
| Effort | Large | Large | Small | Small | Small-medium |

**Option D is a real contender.** Picker grouping, a guide catalogue and roadmap selection fix
P3-P6 with no schema change. Only P1 and P2 need the link. **[Proposal]** Do D's pieces first, because
they are useful in every option, then add E's link if the learner confirms P1 matters.

---

## 12. UX and navigation recommendation

### 12.1 Information architecture

```mermaid
flowchart TD
    P[Preparation picker] --> F1[Apache Kafka family]
    P --> F2[Databricks family]
    P --> S[Standalone: PSM I, System Design, Agentic AI]
    P --> G[Browse guides - no preparation needed]
    F1 --> K[Apache Kafka - skill, the home]
    F1 --> C[CCDAK - certification, linked]
    K --> KR[Roadmap · Guide · Scenarios · Kafka Lab · Interview]
    C --> CQ[Bank · Mocks · Readiness · own roadmap]
    C -. shows, labelled 'from Apache Kafka' .-> KR
```

### 12.2 Home of a skill (the area)

- What it is, and the roadmap it's working from, which leads (rule 12).
- The next topic.
- Guides, scenarios and labs.
- **"Goals in this family":** the linked certifications, each with its readiness verdict read from the
  readiness API (never recomputed).
- An action to link or create a certification.

### 12.3 Home of a certification (the track)

- The readiness verdict.
- Focus areas and the mock simulator.
- Its own roadmap, if any.
- **"Study material from Apache Kafka":** the guide, scenarios and lab, each labelled with where it
  comes from, opening in the skill's context. Shown once, with no duplicate lists.

### 12.4 Flows

**Shared resource discovery**

```mermaid
flowchart LR
    A[Browse guides] --> B[Kafka guide, read now]
    B --> C{Practise?}
    C -->|attached to a skill| D[Open in Apache Kafka]
    C -->|not attached| E["Create or choose a skill to attach it to<br/>warns if another preparation has it"]
```

**Track selection**

```mermaid
flowchart LR
    A[Picker] --> B{Family has 1 entry?}
    B -->|yes| C[Select it]
    B -->|no| D[Show its entries: Learn / Certify ...]
    D --> E[Learner picks; remembered in localStorage]
```

**Roadmap selection** (fixes P5 and P6)

```mermaid
flowchart TD
    A[Open Roadmaps / Home] --> B{Own live roadmaps}
    B -->|0| C["Empty state: import, link an unassigned one<br/>(never shown as active)"]
    B -->|1| D[Open it]
    B -->|2+| E{Learner marked one?}
    E -->|yes| D2[Use it everywhere]
    E -->|no| F[Ask which one they work from]
```

**Skill (area) creation**

```mermaid
flowchart LR
    A[New preparation] --> B[Choose 'Learn a technology']
    B --> C["Name; packs offered (D5)<br/>warn if a pack is already in use"]
    C --> D[Skill Home, empty state lists next actions]
```

**Certification (track) creation**

```mermaid
flowchart LR
    A[New preparation] --> B[Choose 'Prepare for a certification']
    B --> C["Name, certification string, pass mark (learner's own), format"]
    C --> D{Link to a skill?}
    D -->|"choose one (never guessed)"| E[Linked]
    D -->|skip| F[Standalone]
```

**Path examples**

- **Azure → general resources → skill → roadmap → phase → topic.** Under E, "Azure" is a skill. Its
  Home leads to Browse guides, then to its roadmap, then to a phase and a topic (the existing pages).
- **Azure → certification → certification roadmap → exam practice.** The certification's Home leads
  to its own roadmap, then to Practice or Mock, then to Review.

---

## 13. Migration options

Both options are additive. Neither moves or deletes existing rows. Every link is a **learner action
with a preview**, following the Phase 7 pattern. Nothing is grouped by similar names.

**M1. Additive parent link (for Option E).**
- One nullable `subjects.home_subject_id`, FK SET NULL, an idempotent `ALTER` step.
- An optional `subjects.primary_roadmap_id`.
- Derived reads: inherited packs in the capabilities and the Study Library; the pack owner as the
  attempt owner.
- Pros: IDs, history, readiness and isolation are unchanged. The API is additive; it needs OpenAPI and
  type regeneration (rule 10).
- Cons: every "packs of this preparation" reader must learn about inheritance. Missing one means a
  surface that disagrees.
- Rollback: ignore the column. No data depended on it.

**M2. New area entity (for Option A).**
- A `learning_areas` table and `subjects.area_id`.
- Area-owned roadmaps (`roadmaps.area_id`), and possibly packs attached to areas.
- Pros: room for broad areas.
- Cons:
  - Two owner columns on roadmaps means rules for which wins.
  - Area-roadmap progress is shared by every track (P7).
  - Every isolation test needs an area axis.
  - D1 would be reconsidered.
- Rollback: hard once area-owned rows exist.

**M3 (zero-schema, for Option D).**
- Picker grouping by a learner-set display group (or `display_order` runs), the guide catalogue route,
  and roadmap selection kept in the preparation's settings.
- Rollback: trivial.

**[Fact]** Current data volumes (§1 point 6) make any of these low-risk now. Archived preparations: none
exist. Unassigned roadmap 3 stays unassigned under all options.

---

## 14. Engineering impact (conceptual, for M1/E)

| Area | Current | Conceptual change | Keep unchanged |
|---|---|---|---|
| Models / DB | `Subject` with no parent | Nullable home link; optional primary roadmap | All `subject_id` FKs and ondelete rules |
| Services | `content_packs_for(subject)` | "Effective packs" = own + home's, one function | `attach` rejects non-skills (D1) |
| API / schemas | `Subject.content_packs` | Add `home_subject_id` and a flag on inherited packs; regenerate (rule 10) | Existing fields |
| Capabilities | `getSubjectCapabilities(subject)` from the record | `studyGuide` / `scenarios` / `learningLab` may come from the home's packs | Slug-only table rule; `UNASSIGNED` for null |
| Context / state | One selected id | Unchanged; the home is derived from the record | No silent default |
| Routing | `/learn/guides/:packId` works without a preparation | Add a catalogue route | Lab and scenario routes |
| Navigation | Picker by kind | Picker by family | Disabled-not-hidden nav (rule 13) |
| Roadmaps | `chooseRoadmap` ranks silently | Explicit choice when 2+; unlinked never "active" | Template + progress on one row |
| Scenarios and labs | Attempt `subject_id` = the chosen preparation | = the pack's owner (home) when inherited | uid schemes, the immutability rules, the step past a 409 |
| Readiness | Mocks of the subject | Unchanged | All of it |
| Evidence / Workspace | Per preparation + "no preparation" | A labelled "from your skill" panel | Never merged |
| Tests | Isolation matrices | New cases: inherited material visible, home attempts not visible as certification evidence, no question leaks | Every existing isolation test |
| Seed | 3 seeded subjects | None; links are the learner's | — |
| Docs | CLAUDE.md, wiki | Record the decision; fix the stale CCDAK count | — |

**Key risk [Inference]:** writing an attempt "to the home" while the certification is selected is a
new rule in a codebase whose scope rule is "the chosen preparation's own rows". It must be one helper,
tested the way the Phase 8 matrix tests scope, or one surface will write to the wrong preparation.

---

## 15. Decision register

All recommendations are **proposals**.

### 15.1 Must settle before UX design

| ID | Decision | Options | Recommendation | Evidence | Rationale | UX impact | Arch. impact | Migration | Depends on | Deferral risk | Conf. |
|---|---|---|---|---|---|---|---|---|---|---|---|
| DR-1 | Is broad, no-objective learning a real need, or is the need "find the guide from my certification"? | Real / only finding | **Answered 2026-11-02: "Just find it"** (see §0) | Parked note 2026-11-02; no broad content exists | It decides between D, E and A | Decides depth | Decides schema | — | — | Building the wrong model | High |
| DR-2 | Does a Skill play the Area role? | Yes / separate Area entity | Yes | `subject.py` kind semantics; D1 | Avoids two identical containers | One fewer noun | No new table | None | DR-1 | Area and Skill drift apart | Medium |
| DR-3 | Learner-facing names | Preparation / Area / Track / technology name + intent | Technology name + "Learn" / "Certify"; test 2-3 labels | §6.3 | Comprehension | High | None | None | DR-2 | Inconsistent copy | Low |
| DR-4 | Can resources be browsed without a preparation? | No / read-only catalogue | Read-only catalogue | `GuidePage.tsx` already works | Cheap; meets the brief's principle for reading | High | 1 route | None | — | P4 persists | High |

### 15.2 Must settle before domain architecture

| ID | Decision | Options | Recommendation | Evidence | Rationale | UX impact | Arch. impact | Migration | Depends on | Deferral risk | Conf. |
|---|---|---|---|---|---|---|---|---|---|---|---|
| DR-5 | How does a certification reach its technology's guide? | Lift D1 / home link / exam targets in a skill / links only | Home link (parked option 2); D1 kept | `attach` lines 85-92; data §3 | One guide, one pin, one history | Removes P1 | 1 column + derived reads | Additive | DR-1, DR-2 | P1/P2 persist | Medium |
| DR-6 | Where is content practice recorded inside a family? | The chosen preparation / the pack's owner | The pack's owner (home) | Mocks-only readiness; Say-it unique key | No split history; no duplicates | One history | Write-scope helper | None | DR-5 | Inconsistent writers | Medium |
| DR-7 | Can a preparation have more than one parent? Nesting? | 0..1 / many / nested | 0..1, no nesting | — | Unambiguous display | Simple | Simple | — | DR-5 | — | High |
| DR-8 | Can a certification link to a skill only, or to another certification? | Skill only / any | Skill only | D1 (packs on skills) | Inheritance needs packs | — | Validation | — | DR-5 | Odd chains | High |

### 15.3 Must settle before implementation

| ID | Decision | Options | Recommendation | Evidence | Rationale | UX impact | Arch. impact | Migration | Depends on | Deferral risk | Conf. |
|---|---|---|---|---|---|---|---|---|---|---|---|
| DR-9 | Choosing among several roadmaps | Silent rank / learner marks one | Learner marks one; ask until marked | `roadmapChoice.ts` | "Never silently select" | Clear | `primary_roadmap_id` or a setting | None | — | Latent P5 | High |
| DR-10 | An unassigned roadmap shown as "Active Syllabus" | Keep / never active | Never active; keep its labelled group | `RoadmapListPage.tsx:316` (to be confirmed by rendering) | Honesty rule | Small | FE only | None | — | Misleading button | Medium |
| DR-11 | Do Roles appear in the picker or a family? | Separate / in picker | Separate (D8) for now | 0 roles in the data | No usage signal | — | — | — | — | Low | Medium |
| DR-13 | Archived or deleted home skill | Hide inherited / show labelled | Archive: show labelled. Delete: link SET NULL | `subject_service.delete` | No silent vanishing | Clear | Small | — | DR-5 | Confusing gaps | High |
| DR-14 | One pack attached to two preparations | Allow silently / warn / forbid | Warn, then allow | Unique only per (subject, pack) | Learner owns preparations (D5) | Small | FE check | — | — | Split histories | Medium |

### 15.4 Safe to defer

| ID | Decision | Recommendation | Why defer |
|---|---|---|---|
| DR-5 (moved here 2026-11-02) | Link from a certification to its skill | Defer | DR-1 answered "find it"; F1 in §0.2 covers finding |
| DR-6 (moved here 2026-11-02) | Content practice recorded on the pack's owner | Defer | Only needed with DR-5 |
| DR-19 (new) | An authored chapter per bank question, instead of the ranked F3 list | Defer | About 800 questions of content work; try F3 first |
| DR-20 (new) | A guide chapter for Databricks notes §25 (61 Professional questions with no chapter) | Learner's content decision | Content gap, independent of the architecture |
| DR-12 | A display-only umbrella over several skills ("Azure" over ADF, ADLS, Databricks) | Defer | No cross-technology content; adds a level |
| DR-15 | Roadmap template/enrolment split | Defer | One learner, one pass; the migration is additive later (`Roadmap` docstring) |
| DR-16 | Interview Preparation as a preparation kind | Defer | Interview is derived; Roles exist |
| DR-17 | Guide reading progress | Defer (D6) | Not evidence |
| DR-18 | Moving existing attempts between preparations | Never automatic | The immutability rule |

---

## 16. Risks and unresolved questions

1. **[Unknown]** Does the learner want the certification to be where they study, or only to find the
   guide fast (the parked note's question)? If only the latter, Option D plus "Read the chapter" links
   (parked option 5) may be enough.
2. **[Inference]** The inheritance write rule (DR-6) is the main correctness risk: a new scope path
   alongside the hardened one.
3. **[Unknown]** Whether the learner's mental unit is the technology ("Kafka") or the role ("Data
   Engineer"). Roles exist but are unused.
4. **[Unknown]** Whether "Broad Azure" content will ever exist. Without it, an Azure area is empty.
5. **[Fact]** CLAUDE.md's CCDAK "0 questions" statement is stale. Any doc built on it is wrong.
6. **[Unknown]** Behaviour of the "Active Syllabus" button with only an unassigned roadmap. Inferred
   from code, not rendered.
7. **[Unknown]** The contents of `docs/proposals/*Architecture_Proposal.pdf`. Not read; they may record
   earlier thinking on this.

---

## 17. Recommended next steps

1. **A 20-minute decision session with the learner on DR-1** using S3 (Kafka) and S4 (Databricks) as
   the concrete cases: "From CCDAK, do you want to *study* Kafka there, or *jump* to the Kafka skill?"
2. **Paper-test the names** (DR-3): show the picker grouped three ways (by kind, today; by family with
   "Learn" / "Certify"; with "Area" / "Track") and ask which reads right.
3. If DR-1 = "find it": spec Option D's pieces only (catalogue, picker by family, roadmap choice).
   If "study there": spec Option E (M1) as a written contract, like the phase contracts, before any code.
4. Separately, as data hygiene the learner may want regardless: create the "Apache Kafka" skill and
   attach `kafka`. That is a learner action that needs no code and makes the Kafka guide, scenarios and
   lab reachable today.

---

## Final assessment

### A. Recommended architecture

**Revised 2026-11-02 after DR-1 ("Just find it"): Option D.** Keep the current model, add no link
between preparations, and make the guide findable: F1 (a "Study guide for this certification" link
from a repository table pinned by a test), F2 (a guide catalogue), F3 (ranked related chapters on a
question), then the roadmap-choice fixes. See §0.2. The original recommendation follows for the
record.

*Original:* **Option E, the technology family, built in two steps.**
- Step 1 is Option D's zero-schema improvements, useful in any option: a guide catalogue, the picker
  grouped by family, and explicit roadmap choice.
- Step 2 is one optional, learner-set link from a certification to its skill. Through it the
  certification shows the skill's guide, scenarios and labs, while its questions, mocks and readiness
  stay its own.

Why: it fixes the problems the learner's data actually shows (P1-P6), keeps one owner per resource and
one history per content item, leaves the hardened isolation and readiness rules alone, keeps D1, and
costs one nullable column. A separate Learning Area entity would duplicate the Skill.

### B. What we should preserve

- The Subject as the single preparation and isolation unit; `subject_id` scoping (Phases 4 and 8).
- Readiness from full mocks only, per certification, with the learner's own pass mark.
- D1 (packs attach to skills), D3/D4 (versioned packs, pinned), D6 (no reading progress), D7, D8
  (Roles separate), D11.
- No silent default preparation; no silent switching; capabilities from the live record.
- Roadmap = curriculum + progress on one row.
- Every data repair or relink as a learner action with a preview; nothing grouped by name.
- Attempts are immutable and can't be moved between preparations.

### C. What we should avoid

- Two new nouns (Area *and* Track) on top of Skill and Certification.
- Nesting; many-to-many resource associations; a resource library layer.
- Area-owned roadmaps with shared progress.
- Copying packs onto certifications (parked option 1).
- An Interview kind or a Role kind in the subject table.
- Aggregate "area completion" percentages.
- Inferring families from names.

### D. Critical decisions for product-owner discussion

1. DR-1: broad learning vs. finding the guide from a certification.
2. DR-2: is a Skill the Area?
3. DR-5: the certification → skill link (keeping D1).
4. DR-6: content practice recorded on the pack's owner, not the chosen preparation.
5. DR-3: learner-facing names.
6. DR-4: a read-only guide catalogue with no preparation.
7. DR-9: explicit roadmap choice when there are several.
8. DR-13: behaviour when a home skill is archived or deleted.
9. DR-14: warning when a pack is attached to a second preparation.
10. DR-12: whether an umbrella grouping (Azure over technologies) is ever wanted.

### E. Unresolved risks

- The learner's actual intent (DR-1), which inspection can't answer.
- The inherited write-scope rule as a new isolation path.
- Whether broad, cross-technology content will exist to justify Areas.
- Unrendered UI behaviour (P6) and the unread proposal PDFs.
- Stale facts in CLAUDE.md (the CCDAK question count).

### F. Recommended next step

**Revised 2026-11-02:** DR-1 is settled. The next step is a short written spec for F1 and F2: which
screens show the link, the certification-to-pack table and its test, and the wording for "read here,
practise in a skill". Then decide whether F3's ranked list is worth building, or whether to wait to
see if F1 alone is enough in use. Record the DR-1 answer in CLAUDE.md's parked note through a PR
(rule 15).

*Original:* A short, scenario-driven decision session with the learner on DR-1, using Kafka and Databricks as the
examples, followed by a naming paper test. Write a contract only after that. Do not start
implementation.
