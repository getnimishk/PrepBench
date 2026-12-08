# Learning Areas: three architectures compared on the same scenarios

> **Historical: supporting analysis (2026-11-02).** Its leaning, C, was adopted. Its decision table
> (§10) and its open questions are closed. The authoritative decision register is
> **`learning-areas-scope-and-roadmaps.md` §0**. Don't implement from this document.

**Status: decision support only. Nothing here is approved or built.** This follows the red-team review
of `learning-areas-tracks-brainstorm.md` (the "first report"). That review did not approve the first
report's Option E and asked for three genuinely different architectures, compared against the same
learner scenarios and the full lifecycle of each resource type. This document is that comparison. It
ends with a provisional leaning and the decisions that would settle it, not a recommendation to build.

Labels: **[Fact]** verified in the repository (`main` @ `66e82cd`) or a scratch copy of the learner's
database; **[Decision]** recorded and settled; **[PO]** product-owner requirement or preference;
**[Inference]**; **[Proposal]**; **[Unknown]**.

---

## 1. Response to the review: what I accept and what I contest

| Review finding | My position | Why |
|---|---|---|
| F1: a Skill is not a Learning Area | **Accept** | They share technical behaviour (no readiness, packs attach) but not product meaning. A Skill is one objective; an Area holds several. Making them the same erases the Azure → ADF / ADLS relationship. |
| F2: Option E fails the Azure requirement | **Accept** | In the first report, "Azure" and "ADF" become siblings. That is not the hierarchy asked for. |
| F3: DR-1 was a false choice | **Accept, and it was worse than framing.** | I asked "from CCDAK, study there or find the guide?" and then used the answer to drop the whole Area question (first report §0). An answer about one certification's guide says nothing about whether a broad Area is needed. The PO has confirmed the broad Area requirement (P8). This document treats it as a requirement. |
| F4: the inheritance write rule weakens isolation | **Accept. It also contradicts an existing invariant.** | **[Fact]** `backend/tests/test_phase8_isolation_matrix.py` builds two preparations on the *same* pack (`adf` and `adf_twin`, `KINDS` lines 28-36). It then requires, for every ordered pair, that neither sees the other's roadmaps, workspace, evidence, attempts or interview questions (`test_no_preparation_sees_anothers_work_on_any_surface`). "Content shared, activity per context" is how PrepBench already works. My DR-6 would have broken it. **Withdrawn.** |
| F5: hybrid resources not delivered | **Accept** | A guide catalogue is availability for reading only. Scenarios and labs still needed a preparation. |
| F6: one certification → one skill is unjustified | **Accept** | Roles already link many requirements to many skills (`role_requirements.subject_id`). A certification that spans ADF, ADLS and Databricks has no single home. |
| F7: roadmap template/enrolment dismissed too fast | **Accept the critique; add one complication** | "Single user" is not "single context". But **[Fact]** `TopicGuideSection` mixes curriculum and learner data in one row: AI- or learner-written text, `source`, `edited_at` and `read_at` (`models/roadmap.py`), 596 rows in the learner's data. A clean template/enrolment split must first decide which half a guide section is. See §5. |
| F8: an Area is useful without broad content | **Accept, with the review's own condition** | An empty Area must offer useful actions, not pretend a programme has started. |
| §4A: database figures unverified | **Re-checked; the queries are in Appendix A** | On a fresh scratch copy (2026-11-02): 414 topics, 0 not `NOT_STARTED`, 0 demonstrations, 596 guide sections, 6 learning attempts, 0 roles. **Correction:** there are 7 learner mocks for PSM I **plus 4 learner mocks with no subject** (pre-preparation rows). The first report said "7 learner mocks (all PSM I)". |
| §4B: isolation tests not read | **Read now** (`test_phase8_isolation_matrix.py`) | See F4. `test_learning_attempt_isolation.py` and `test_preparation_isolation.py` were still not read line by line. |
| §4C: no rendered UX | **Still true** | Nothing was run. UX claims below are hypotheses. |

**One point I keep, with its scope narrowed:** an architecture that needs fewer changes is not
better for that reason. But the cost of a change is real evidence when two models serve the learner
equally. I use it only as a tie-breaker below.

---

## 2. Requirements every architecture is judged against

From the PO and the review:

- **R1** [PO, confirmed] A learner can create a broad Area (Azure) with no track, and use general
  resources there: roadmaps, guides, scenarios and labs.
- **R2** [PO] An Area holds zero or more objective-specific Tracks: Skill Development, Certification
  Preparation, and possibly Interview Preparation.
- **R3** [PO] A Track can stand alone (certification only, scenario 5).
- **R4** [PO] Reusable content does not imply shared progress or evidence.
- **R5** [Decision] Preparation-level isolation holds (Phase 4/8). Readiness is per certification, from
  full mocks.
- **R6** [PO] Never silently select a track or roadmap. No grouping by similar names. No automatic
  transfer of historical attempts.
- **R7** [PO] No nested Areas initially. No aggregate Area completion percentage.
- **R8** [Decision] D1 (packs attach only to skills) stands until a deliberate decision. Any
  architecture that changes it must say so (§7).

---

## 3. The four concepts, and where each lives today

The review's central point: **organisation, objective, material and activity** are different things.

| Concept | Today | Evidence |
|---|---|---|
| Organisation | **None.** No parent, group or area on `subjects`. The picker groups by `kind` | `models/subject.py`; `PreparationPicker.tsx:54-55` |
| Objective | `subjects` row (skill / certification). Roles are a separate objective type (D8) | `subject.py`, `role.py` |
| Material: **packs** (guides, scenarios, lab eligibility) | **Definition** = repo file, versioned. **Availability** = `subject_content_packs` (pinned version). Already separated | D3/D4, `subject_content_pack.py` |
| Material: **roadmaps** | Definition, availability, ownership and progress are **one row tree** (`roadmaps.subject_id`, status on `roadmap_topics`). Reassigning a roadmap (PUT) carries its progress with it. **There is no copy or clone endpoint** | `models/roadmap.py`; `api/v1/roadmaps.py` routes |
| Material: **lab models** | Code (`services/*Lab`); eligible through a pack on the chosen preparation | `adfLab/lab.ts:53`, `kafkaLab/lab.ts:131` |
| Activity | `learning_attempts.subject_id`, `interview_questions.subject_id`, `topic_demonstrations` (via the topic's roadmap), `exam_sessions`, `questions`. A "no preparation" scope exists for attempts and roadmaps (`p8:none` in the matrix) | matrix `world` fixture |

**[Inference]** Packs already follow the review's model: one definition, made available in a
context, with activity recorded per context (`adf` / `adf_twin`). Roadmaps are the exception, and they
are where most of the difficulty is.

**[Fact]** An attempt can never change preparation: `learning_service.py:136` refuses a `subject_id`
change. "Activity stays where it was performed" is therefore already enforced, not a new rule.

---

## 4. The three architectures, defined

| | **A. Area-first** | **B. Track-first** | **C. Hybrid grouping** |
|---|---|---|---|
| Area | An entity that **owns** general resources and can be worked in | **None.** A display group over Subjects only | An entity that **organises** tracks and is itself a context for activity. Resources are *made available* in it |
| Track | A Subject, optionally in one Area | A Subject (unchanged) | A Subject, optionally in one Area |
| Resource definition | Each resource has **one owner**, Area or Track | One owner, a Subject (unchanged) | **Independent of contexts.** Packs as today; roadmaps see §5 |
| Availability | By ownership. A track sees the area's resources by inheritance | Attachment to a Subject, plus discovery features (catalogue, guide links, picker groups) | **Explicit association** of a definition with an Area or a Track. A track also sees its Area's associations |
| Activity recorded in | The context where performed (Area or Track) | The Subject where performed | The context where performed (Area or Track) |
| Same content in Area and Track | Must be **copied** to give both an owner, or reached through inheritance from the Area | Attach the pack to several Subjects (separate histories) | One definition, two associations, two histories |
| Certification sees a skill's material | Through the Area, if both are in it | Only by discovery links (read) | Through the Area's associations, or its own |

**Area as an activity context: two engineering routes, same product meaning** (needed by A and C).

- **(i) A new `learning_areas` table**, with `area_id` added to every activity table that can be used
  at Area level: `learning_attempts`, `interview_questions`, `roadmaps` and the pack association.
  The Workspace and Evidence read models also need an Area scope, and the isolation matrix gains an
  Area axis.
- **(ii) An Area as a row in `subjects` with a new kind, `area`**, and tracks pointing to it with a
  `parent_subject_id`. This reuses every `subject_id` scope, read model and isolation test unchanged.
  The cost: **[Fact]** about 27 backend and 26 frontend comparisons on `kind` (non-test, outside the
  models), in the picker, Sidebar, Home, the preparation pages, Scenario pages and Roles. Each must
  learn what an `area` is. D8 used exactly this cost to keep Roles out of `subjects`.

**[Inference]** Route (ii) makes Area activity isolated "for free", but it blurs the Area/Track meaning
in the data that the review asked to keep distinct. Route (i) keeps the meanings separate and costs a
new scope everywhere activity is read. This is an engineering decision for after the product model
is chosen. It is not a reason to choose one.

---

## 5. Roadmap lifecycle: the hardest resource

The review's three behaviours, and the mechanisms that could deliver them:

| Mechanism | What it means | Delivers | Costs | Evidence |
|---|---|---|---|---|
| **M-1 Move** (today) | One roadmap row, one owner. Reassigning moves it, with its progress | "Area roadmap becomes the track's", with progress carried | Area and track can't both have it | `PUT /roadmaps/{id}` carries `subject_id` |
| **M-2 Copy on adopt** | "Use this roadmap for <track>" creates a new roadmap row from the definition, with a provenance link (`copied_from`), empty progress | Separate progress in Area and Track. The learner chooses whether to move or copy | The curriculum can drift: an edit to one copy doesn't reach the other. Topic guide sections: copy or not? | No copy endpoint exists today; the importer already "produces a second roadmap" (Roadmap docstring) |
| **M-3 Template + enrolment** | The definition (phases, topics, criteria, resources) is separate from per-context progress (status, %, dates, demonstrations) | One definition, any number of independent progresses | Every roadmap query and URL gains "which enrolment". The docstring's additive migration moves five progress columns. **Guide sections must be split**: AI/course text is curriculum, but `read_at` and learner edits are activity | `Roadmap` and `TopicGuideSection` in `models/roadmap.py` |
| **M-0 No Area progress** | Area roadmaps are read-only previews; progress starts only in a track | The simplest separation | Contradicts R1 if "use" includes working through it | — |

**[Inference]**
- Roadmaps are rows in the learner's database (imported or created by them), not versioned repo
  content like packs. So drift between copies (M-2) is a smaller risk than for packs. Whether every
  one of the 6 came from a workbook (`source_filename`) was not checked.
- M-3's cost is mostly the guide-section split, which is a product question: is an AI-drafted guide
  section the roadmap's or the learner's?
- **[Fact]** No topic has progress today (§1), so any of M-1 to M-3 could be introduced without
  migrating progress.

**Roadmap choice (all architectures).** The review asks to separate *available*, *selected*,
*recently opened* and *the one used for the next topic*. **[Fact]** Today one function,
`chooseRoadmap` (`roadmapChoice.ts`), collapses all four into one ranked pick.
**[Proposal]** Keep "available" as a list. "Selected" is set explicitly by the learner. Allow several
"active" roadmaps, and name the next topic per active roadmap rather than forcing one primary. Never
present an unassigned roadmap as active.

---

## 6. Learner scenarios: the same nine, under each architecture

Each row: **what the learner does → where material comes from → where activity is recorded → what
happens as the objective changes → the confusion risk.**

### S1. "I want to learn Azure," then Azure Data Engineering

| | Walkthrough |
|---|---|
| **A** | Creates Area "Azure". Area-owned resources: imports a general Azure roadmap into it, and the guides and scenarios are owned by the Area. Practises a scenario, which is recorded on the Area. Creates the track "Azure Data Engineering" in Azure; it sees the Area's resources by inheritance. Scenario attempts made from the track are recorded on the track. **Risk:** the roadmap works from the Area or the track (M-1 moves it, M-2 copies). Packs for ADF and ADLS would have to be "owned" by Azure, which conflicts with an ADF track also wanting them as its own → copies or inheritance only. |
| **B** | No Area. The learner creates a Skill "Azure" (an objective in disguise) or nothing. Browses the guide catalogue. **Fails R1** as the PO defines it. |
| **C** | Creates Area "Azure" and associates the `adf` and `adls` packs and a general roadmap with it. Reads guides; runs scenarios and labs, recorded on the Area. Creates the track "Azure Data Engineering", which sees Azure's associations. The learner may also associate `adf` with the track directly; it is one definition either way. Activity in the track is recorded on the track. **Risk:** the same scenario shows "done in Azure" but "not started in Azure Data Engineering". The UI must label "your progress here" and show "also practised in Azure" (a read, not a merge). |

### S2. ADF Skill Development with several roadmaps

| | Walkthrough |
|---|---|
| **A** | The ADF track owns its roadmaps; any Azure-owned roadmap is visible by inheritance. The learner explicitly selects which are active (§5). |
| **B** | As today, plus explicit selection. |
| **C** | Same as A for roadmaps the track owns or copied. A roadmap associated only with the Area is offered with "use in this track" (M-1 or M-2). |

### S3. Apache Kafka skill, later CCDAK

| | Walkthrough |
|---|---|
| **A** | Area "Apache Kafka" owns the `kafka` pack material. Tracks: "Kafka Development" (skill) and CCDAK (certification, with its own 312 questions, mocks and readiness). A scenario done from CCDAK is recorded on CCDAK. **D1 is changed in effect:** the certification practises pack material (§7). |
| **B** | Skill "Apache Kafka" with the pack, plus the standalone CCDAK; a guide link from CCDAK to the pack (read only). To practise, the learner switches preparation. |
| **C** | Area "Apache Kafka" with `kafka` associated. Both tracks see it, and each records its own scenario and lab activity (like `adf` / `adf_twin` today). CCDAK's readiness stays from mocks only. **D1 is changed in effect** (§7). |

### S4. Databricks: one skill, two certifications

| | Walkthrough |
|---|---|
| **A** | Area "Databricks" owns the guide, scenarios and the Databricks Lab. Three tracks inherit them. The Lakehouse Lab is tied to the `databricks` slug (D11), so in A it either stays on the skill track or D11 moves to the Area. |
| **B** | As today, plus links. The two certifications read the guide; practice happens in the skill. |
| **C** | Area "Databricks" with the pack associated. Three tracks each with their own activity. The 61 Professional questions on notes §25 still have no chapter (a content gap whatever the architecture). D11 is the same question as in A. |

### S5. Certification only

All three support it: a standalone Track with no Area (R3). A and C must not *require* an Area at
creation. **Risk in A and C:** a standalone certification gets no shared material unless it joins an
Area, so the creation screen should offer "Add to an Area" without forcing it.

### S6. Interview preparation for Azure Data Engineering

| | Walkthrough |
|---|---|
| **A / C** | Either an Interview Preparation track inside Azure (a new track type; its own objectives and recordings, with the interview questions recorded on it), or a Role (D8, job-specific), which stays separate. The review distinguishes "a job" (Role) from "interview performance for a technology" (a possible track type). **[Unknown]** whether the second needs anything a Skill track's Interview hub doesn't already give. **[Fact]** A new track type costs the same kind comparisons as §4 (ii). |
| **B** | The Interview hub of each skill, or a Role. |

### S7. General resources first, then a track

The review's full journey, per resource type, under **C** (A is the same except the Area *owns*
rather than *associates*; B has no Area step):

| Step | Guide | Scenario | Lab | Roadmap |
|---|---|---|---|---|
| 1. Open from the Area | Read (no progress, D6) | Opens in Area context | Eligible through the Area's pack | Visible |
| 2. Start activity | — | Attempt with the Area's scope | Run with the Area's scope | Topic progress on the Area's roadmap row |
| 3. Create a track later | Track sees the Area's guides | Track sees the scenario, with "not started here" | Same | Offered: keep in Area, move (M-1) or copy (M-2) |
| 4. Reuse in the track | Same text, same pinned version (the Area's pin, or the track's own) | New attempts under the track | New runs under the track | Progress per the chosen mechanism |
| 5. Wants separate progress | n/a | Already separate | Already separate | Only M-2 / M-3 give it |
| History | — | Area attempts stay in the Area (they can't move: `learning_service.py:136`) | Same | M-1 carries progress; M-2 starts empty |

**Version question (A and C) [Unknown]:** if the Area pins `kafka` v2 and the track separately pins
v3, the learner sees two versions of "the same" guide. Either a track always uses its Area's pin, or
pins are per context with a visible version label.

### S8. Azure, Kafka, Databricks and Agentic AI

- **A / C:** the picker shows four Areas, each expanding to its tracks, plus standalone tracks (PSM I,
  System Design). Selecting an Area *is* a context (an Area Home); selecting a track is a context.
  **Risk:** two levels of "where am I". The header must always show Area › Track.
- **B:** group headings, with every entry still a Subject.

### S9. Lifecycle

| Event | A | B | C |
|---|---|---|---|
| Archive a track | Hidden; data kept (as today) | Same | Same |
| Move a track to another Area | Its own data moves; inherited resources change | Change the display group | Its own data moves; the associations it sees change; its activity stays its own |
| Delete an Area | Area-owned resources: delete or unlink (a roadmap → the "not linked" group, as on subject delete); Area activity → unlinked (SET NULL, like `learning_attempts`). Tracks become standalone | Remove the group | Associations deleted; definitions untouched; Area activity unlinked; tracks standalone |
| Delete a track | As today (`subject_service.delete`) | Same | Same |
| SQLite id reuse | A new Area id must not inherit a deleted one's rows (the same hazard as subjects; the matrix has `test_a_deleted_preparations_reused_id_inherits_nothing`) | n/a | Same as A |

---

## 7. D1 under each architecture

- **[Decision]** D1: "Each technology is a Skill preparation … No new 'technology' table." Content
  packs attach only to skills (`content_pack_service.attach`, lines 85-92).
- **B** keeps D1 exactly.
- **A and C both change D1 in substance**, in two ways:
  - they add a "technology" container, which D1 said no to;
  - a certification practises pack material through its Area.
- **[Proposal]** If A or C is chosen, record a new decision that *replaces* D1 rather than working
  around it: "Packs are associated with Areas and Skill tracks. A certification sees its Area's packs
  and never attaches one directly." The parked note's objection to lifting D1 was three drifting copies
  of a guide. C avoids that, because there is one definition and a pin per association.

---

## 8. Comparison

| Criterion | A. Area-first | B. Track-first | C. Hybrid grouping |
|---|---|---|---|
| R1 broad Area with usable resources | Yes | **No** | Yes |
| R2 several objectives per Area | Yes | Grouping only | Yes |
| R3 standalone track | Yes, if the Area is optional | Yes | Yes, if the Area is optional |
| R4 content reuse without shared progress | Partly: single ownership pushes towards copies or inheritance | Yes (separate attachments) | **Yes by construction** (as packs already work) |
| R5 isolation | Needs an Area scope | Unchanged | Needs an Area scope |
| A certification drawing on several skills | Through the Area | No | Through the Area or its own associations |
| Learner comprehension [Inference] | Two levels; "who owns this" visible | One level | Two levels; "available here" vs "your progress here" must be explained |
| Roadmap lifecycle | Needs M-1/M-2/M-3 | Unchanged | Needs M-1/M-2/M-3 |
| Fit with the existing patterns | New ownership pattern | Unchanged | **Generalises the existing pack pattern** (`subject_content_packs`) to Areas |
| Engineering effort | Large | Small | Large (similar to A; associations replace ownership columns) |
| Migration | Additive; the learner creates Areas and assigns tracks | None | Same as A |
| Changes D1 | Yes | No | Yes |

---

## 9. Provisional leaning (not a recommendation)

- **B fails R1, which the PO has confirmed.** It stays useful as a set of improvements valid in any
  model: a guide catalogue, explicit roadmap selection, never treating an unassigned roadmap as active,
  and picker grouping. It is not the target architecture.
- **Between A and C, the evidence leans towards C.**
  - PrepBench's one shared-content mechanism, packs, already separates definition, availability and
    activity, and the isolation matrix pins that separation (`adf` / `adf_twin`). C extends it to
    Areas. A introduces a single-owner rule that collides with "the same guide is the Area's *and* the
    ADF track's".
  - A's advantage is a simpler mental model ("this belongs to Azure"). Its cost shows in S1 and S3,
    where the same pack is wanted in two places.
- **What C should *not* become:** a generic many-to-many resource library. Associations should cover
  only what has a definition separate from the learner's activity: packs today, and roadmaps only if
  M-3 is chosen. Under M-2, roadmaps stay single-owner rows that can be copied.

**What would change this leaning:**
- the PO preferring "each resource has one home" over "available in several places" (→ A);
- the guide-section split proving undecidable (→ M-2 rather than M-3);
- an Interview Preparation track turning out to need nothing beyond a Skill's Interview hub (→ no new
  track type).

---

## 10. Decisions for the PO, in order

> **Settled (2026-11-02):** all product decisions are now settled at recommendation level. The
> record is `learning-areas-scope-and-roadmaps.md` §0. That includes the separate `learning_areas`
> entity (§4 route i). Implementation waits on its gates 2 and 3.
>
> Earlier note, kept for the record. **Preferred product directions** (preferred, not approved for
> implementation):
> - decision 1: **C, Hybrid grouping**;
> - decision 2: **the Area is an independent working context**;
> - decision 3: **M-3, a shared roadmap definition with independent progress per context**;
> - decision 4: G-1 is recommended and pending confirmation.
>
> The Area capability set is proposed and pending finalisation. The follow-up,
> `learning-areas-scope-and-roadmaps.md`, defines the Area capability set and evaluates the roadmap
> lifecycle.


| # | Decision | Options | Blocks |
|---|---|---|---|
| 1 | One home per resource (A) or available in several contexts (C)? | A / C | Everything below |
| 2 | Is an Area itself a context you can work in (activity recorded there), or only an organiser whose resources are practised in tracks? | Context / organiser | R1's meaning; the Area scope |
| 3 | Roadmap progress: move (M-1), copy on adopt (M-2) or template + enrolment (M-3)? | M-1 / M-2 / M-3 | S1, S2, S7 |
| 4 | If M-3: is an AI-drafted topic guide section curriculum or learner data? | Curriculum / learner / split | M-3 |
| 5 | Pack version in a track inside an Area: always the Area's pin, or its own? | Inherit / own | S7 |
| 6 | Replace D1 with an Area-and-skill association rule? | Yes / keep D1 (→ B) | A, C |
| 7 | Interview Preparation as a track type, separate from Roles? | Yes / no / later | S6 |
| 8 | Does the Lakehouse Lab (D11, the `databricks` slug) move to an Area? | Stay on the skill / Area | S4 |
| 9 | Can a certification join an Area without a skill track in it? | Yes / no | S5 |
| 10 | Area deletion: what happens to Area-owned or associated roadmaps and Area activity? | Unlink (as subjects do) / delete | S9 |

Engineering decisions, **after** 1-3: Area as a table (§4 i) or as a subject kind (§4 ii).

---

## 11. Corrections to the first report

Recorded here because that report stays as the original record:

- **§0 overreached.** "Just find it" answered a question about CCDAK's guide, not whether a broad
  Area is needed. It should not have demoted the Area question.
- **DR-2 ("a Skill is the Area")** is withdrawn (F1).
- **DR-5 (one `home_subject_id`)** is withdrawn as the default (F6).
- **DR-6 (record activity on the pack's owner)** is withdrawn. It contradicts the isolation matrix
  (F4).
- **DR-15 (defer template/enrolment as "single user")**: the reasoning is withdrawn. The decision is
  reopened here as decision 3.
- **Data:** besides the 7 PSM I learner mocks, there are 4 learner mocks with no subject (Appendix A).
- **Still valid, and kept in all architectures:** the guide catalogue; explicit roadmap selection;
  never presenting an unassigned roadmap as active; isolated readiness; Roles separate; no name-based
  grouping; no automatic transfer of attempts; no nesting initially; no aggregate Area percentage.
  The question-to-chapter measurement (first report §0.1) also stands: about half of CCDAK's questions
  cite no chapter-cited section, and 61 Professional questions have no chapter.

---

## Appendix A. Reproducible data queries

Run on a **copy** of `backend/data/exam_simulator.db` and its `-wal` (never the real file), with
`backend/.venv/Scripts/python.exe -I`. Results from 2026-11-02:

| Query | Result |
|---|---|
| `select count(*) from roadmap_topics` | 414 |
| `select count(*) from roadmap_topics where status <> 'NOT_STARTED'` | 0 |
| `select count(*) from topic_demonstrations` | 0 |
| `select count(*) from topic_guide_sections` | 596 |
| `select count(*) from learning_attempts` | 6 |
| `select subject_id, count(*) from exam_sessions where source='learner' group by subject_id` | (NULL, 4), (1, 7) |
| `select count(*) from roles` | 0 |
| `select subject_id, pack_id, pack_version from subject_content_packs` | (6, adf, 2), (2, databricks, 2) |
| `select subject_id, count(*) from questions group by subject_id` | (NULL, 3), (1, 709), (4, 312), (7, 300), (8, 182) |

## Appendix B. Evidence read for this document

- `backend/tests/test_phase8_isolation_matrix.py` (in full: the `KINDS`, `world` and `_surfaces`
  definitions and the tests at lines 130-222)
- `backend/app/services/learning_service.py:136` (attempt `subject_id` cannot change)
- `backend/app/api/v1/roadmaps.py` (write routes; no copy or clone)
- `backend/app/models/roadmap.py` (`Roadmap`, `TopicGuideSection`)
- The `kind` comparison count: `grep` for `SubjectKind.SKILL|CERTIFICATION`, `.kind ==` / `!=` in
  `backend/app` (excluding models), and `kind === / !== 'skill'|'certification'` in `frontend/src`
  (excluding tests)
- Everything listed in the first report's §2
