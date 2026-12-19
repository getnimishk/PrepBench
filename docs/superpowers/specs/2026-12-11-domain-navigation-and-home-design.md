# Domain navigation and Domain Home: design

Status: **approved by the learner on 2026-12-11, for Phase 0 only** (the two-route navigation spike: the resolver,
`withPrep`, the breadcrumb and preparation switcher, Preparation Home at `/?prep=<id>`, Question Bank with `?prep`, and
standalone compatibility; proof of refresh, Back/Forward, copied links, new tabs and standalone navigation). Phases 1-3
(navigation migration, full link migration, Domain Home and the schema) each need their own approval after the spike's
implementation, test results and deviations from this document are reviewed. Nothing here is built yet.
Sources: the learner's two reviews in the 2026-12-11 brainstorm (approved with corrections), the throwaway prototype at
`prototypes/domains-v2/#/dh/<id>` (not in git) and its notes `prototypes/domains-v2/DOMAIN-HOME-BRAINSTORM.md`.
Frozen rules this must keep: `docs/product/learning-areas-scope-and-roadmaps.md` §0 (decisions 2, 6, 12) and CLAUDE.md
hard rule 12 (never switch the learner silently).

## 1. Why

PrepBench has one Home address (`/`) that shows three different pages depending on what the header picker holds:
"Choose Your Focus Area" (nothing), Domain Home (a Domain) and a preparation's Home (a preparation). Since PR #133, every
button on Domain Home first switches the header to the preparation, so Home turns into that preparation's Home, and that
page has no way back to the Domain. A normal day is three hops (Landing → Databricks → Associate) and getting back is a
fourth trip through the picker. The learner wants it simplified.

The cause is that one variable (the header's chosen context) means three things: where I am working, which page I am
on, and which preparation my work is recorded under. This design separates them.

## 2. Goals, non-goals, anti-goals

Goals
- One Home per thing the learner picks: a Domain's Home, or a standalone preparation's Home.
- Working on a preparation inside a Domain never leaves the Domain.
- Refresh, Back, Forward, a copied link and a new tab all land on the same page for the same preparation.
- A Domain Home that answers: where am I, what do I do next, what have I proven (phase 3).

Non-goals
- No change to who owns a learning record. A mock started from Databricks Home is still the Associate's mock.
- No change to readiness, evidence levels, capabilities, `roadmapNext` or any grading rule.
- No new route structure (no `/d/2/p/7/...`).
- No Windows or iOS work.

Anti-goals (failure even if it works)
- The app picks a context for the learner after a deletion or a bad link.
- A page opens one preparation while the header or the breadcrumb says another.
- Domain Home shows a percentage, readiness or mock score across preparations (decision 12).
- Two ways to decide the active preparation: one resolver, consumed everywhere; no page reconstructs it.

## 3. The three principles (learner, locked)

1. **Header = working context**: a Domain, or a standalone preparation.
2. **Address = current page and active preparation**: the pathname, plus `?prep=<id>` inside a Domain.
3. **Preparation = owner of learning records**: unchanged from today.

## 4. Approaches

| | How a page knows its preparation | Trade-off | Verdict |
|---|---|---|---|
| A | `?prep=<id>` in the address, read by the existing provider | Small migration: the 48 files that read the chosen preparation keep their interface; standalone preparations' addresses don't change. Links that leave a preparation page must carry it (one helper). | **Chosen** by the learner |
| B | A path segment, `/d/2/p/7/question-bank` | Clearest addresses and breadcrumbs, but rewrites all 74 routes, most of ~340 links and the browser tests, and changes standalone preparations' addresses. | Rejected for this iteration |
| C | Remember the focused preparation in app memory or session storage | Least code, but a refresh, new tab or copied link loses or misplaces it. | Dropped |

## 5. The design

### 5.1 State and the one resolver

`PreparationProvider` (`frontend/src/context/PreparationContext.tsx`, already inside `BrowserRouter`) becomes the single
resolver. It reads the stored header context (`prepbench.selectedContext`) and the address (`useSearchParams`).

What it exposes, and what changes:

| Field | Today | After |
|---|---|---|
| `context` | the header choice | unchanged meaning: the header choice. A Track **inside a Domain is never a header choice** (5.6). |
| `domain` | the chosen Domain, null when a Track is chosen | the header Domain, **still set while a preparation inside it is active** |
| `selected` / `selectedId` | the chosen Track | the **active preparation**: the header's standalone preparation, or the validated `?prep` inside the header Domain; null otherwise |
| `scope`, `active`, `capabilities` | from the chosen context | from the active preparation when there is one, else from the header Domain (so a Domain's own guides, scenarios, labs and Say-it keep working with no preparation) |
| new `prepState` | — | `'none' \| 'ok' \| 'unknown' \| 'elsewhere'` (5.2), so screens can show the right state without guessing |
| new `openPreparation(id, path?)` | — | the one navigation entry point for opening a preparation. It only navigates, to `path` (default its Home) with `?prep=<id>`, and **never changes the header itself**; the resolver (5.2) then decides: the preparation belongs to the header → the page opens directly; it belongs elsewhere → the `'elsewhere'` prompt, and only the learner's click on its button changes the header (and the page stays the requested one); nothing in the header → its home context is adopted (an explicit address, call 8) |
| new `confirmElsewhere()` | — | the `'elsewhere'` prompt's button: sets the header to the active `prep`'s home context and keeps the address. The header changes only here, in the header picker, after creating a preparation (below), and in the resolver's own two cases: following a stored preparation that moved (5.2 table) and adopting an explicit address when the header is empty |
| `select(id)` | sets the header to a Track | **removed**. Its callers move to `openPreparation`: Preparations "Switch to" (`PreparationsPage.tsx`), `RoadmapOwnerNotice`, the Certification and Interview hubs' `adoptTarget`, `DomainSayItPage`, `RolePreparationPage`, Domain Home. `PreparationNewPage` instead calls a separate `selectCreatedPreparation(id)` (it is created standalone, and creating it is the learner's choice of it), so the learner isn't asked to confirm what they just made. `selectContext` itself is called only by the header picker, `confirmElsewhere`, `selectCreatedPreparation` and the resolver; a test fails on any other caller. |

Every existing consumer keeps reading `selected`, `selectedId`, `scope` and `capabilities` as today. That is the point of
approach A: the 33 screens that read the chosen preparation need no logic change, because the meaning of "chosen
preparation" moves from the header to the resolver.

### 5.2 Resolution rules

Resolution runs in two steps, always in this order: first the header (the fallback table below), then the address
against the resolved header. Resolving the header never rewrites the address.

```
step 1: header = stored context, resolved by the fallback table below
step 2: prep   = ?prep (else ?subject, see 5.5), resolved against that header:

if prep is present:
    if prep is not a live preparation              -> prepState 'unknown': "This preparation no longer exists",
                                                      with the focus-area list. Nothing is chosen for the learner.
    if the header is empty                         -> the header becomes prep's home context and active = prep:
                                                      an explicit address is the learner's choice, as `?subject=`
                                                      on exam setup is today (CLAUDE.md, Phase 4 stabilization)
    if prep's home context == header               -> active = prep, prepState 'ok'
       (its Domain, or itself when standalone)
    else                                           -> prepState 'elsewhere', a prompt that changes nothing until
                                                      clicked; its button (confirmElsewhere) sets the header to prep's
                                                      home context and keeps the address. Wording:
                                                        prep in a Domain: "This page is for <prep>, in <Domain>.
                                                          [Open it in <Domain>]"
                                                        prep standalone:  "This page is for <prep>, which you work on
                                                          on its own. [Open <prep>]"
else if header is a standalone preparation         -> active = header, prepState 'ok'
else if header is a Domain:
    page needs a preparation (5.4)                 -> prepState 'none': "Which preparation?" with the switcher
    page doesn't (Domain Home, Domain guides ...)  -> no active preparation; the page works in the Domain
else (no header)                                   -> focus-area list
```

Header fallback on load (learner's table, with the no-silent-switch rule):

| Situation | Behaviour |
|---|---|
| First launch | Focus-area list |
| Returning learner | Restore the stored context |
| Stored Domain deleted (or a tombstone) | Focus-area list; nothing picked |
| Stored standalone preparation deleted or archived | Focus-area list; nothing picked |
| Stored preparation has since joined a Domain | Header becomes that Domain (the same preparation, followed). Then step 2 as usual: **no `prep` in the address** → the page asked for opens in the Domain (at `/`, Domain Home); **`?prep=<that preparation>`** → it stays the active preparation and the requested page opens in the Domain (at `/?prep=<id>`, its Preparation Home) |
| Stored preparation moved to another Domain | Same: follow it to its new Domain, then step 2 |
| No Domains and no preparations | Today's setup state ("Nothing to measure yet") |
| Learner picks another context in the header | Its Home opens; any `?prep` is dropped |

The table runs on load **and on every `refresh()`** (after a create, edit, move or delete on the Domains or
Preparations screens), so a move made mid-session is followed the same way. An open page whose `prep` has just left the
header Domain shows `'elsewhere'` the next time it resolves; nothing changes the header by itself.

Ownership checks stay where they are: PrepBench has no accounts, and the server already answers 404 for another
preparation's rows. The resolver's checks are about not showing the wrong context, not about security.

### 5.3 Links: one helper

`services/prepLinks.ts` (new): `withPrep(to, prepId)` returns `to` with `prep` set, keeping its other query parameters
and its fragment; `usePrepLink()` returns a function bound to the current active preparation when the header is a
Domain (and the identity when the header is standalone, so standalone addresses stay as they are). Every link that can
be followed from a preparation page goes through it:

- the sidebar (`components/common/Sidebar.tsx`, `navigation.ts` entries);
- Domain Home's step actions (replacing PR #133's select-then-navigate `onOpenTrack`);
- the preparation Home's buttons and the Certification hub, Question Bank, exam setup, exam runner and review, practice,
  spaced review, labs, scenarios, guides and import screens.

Links that don't go through it, followed inside a Domain, land on `prepState 'none'` ("Which preparation?"), never on
another preparation. A test (5.9) walks every sidebar entry and preparation-Home button and fails on a dropped `prep`.

### 5.4 Which pages need a preparation

A page needs one when it reads `selected` / `selectedId` for its data (Question Bank, exam setup, practice, readiness,
Insights, Agile Metrics, the Certification hub, the preparation Home, a Track-only roadmap view ...). Pages that work in
either context (they read `scope` / `active`: guides, scenarios, labs, roadmaps, Workspace, Evidence, Say-it) work in the
Domain with no `prep` and in the preparation with one. The flag lives with the route's entry in `navigation.ts`
(`needsPreparation`), so the sidebar, the resolver and the "Which preparation?" state read one list. Builder: derive the
first list from the 33 files that read `selected`/`selectedId`.

### 5.5 `?subject=` becomes a compatibility input

- `prep` is canonical. `subject` is read only when `prep` is absent, accepted as an id (and as a slug on the
  Certification hub, as today), and the address is rewritten in place (`replace`, no extra history entry) to `prep`.
- Phase 2 rewrites every internal `?subject=` link (Certification hub, Home, Analytics) to `withPrep`.
- The compatibility read stays for one release after that and is then removed; `docs/wiki` and CLAUDE.md say so.
- **Exam setup's precedence flips.** Today the header wins over the address (pinned by the test "follows the
  preparation picked in the header, not the address"). After: the active preparation from the resolver wins, which is the
  address inside a Domain. That test is replaced, not deleted.

### 5.6 The header picker

`PreparationPicker` lists Domains, then standalone preparations (today: System Design, Agentic AI). Preparations inside
a Domain are no longer listed beneath it and can't be picked there. Choosing an entry opens its Home and drops any
`prep`. The button's accessible name changes from "Preparation: …" to "Working in: …"; the e2e helper
`pickPreparation()` gains a `pickContext()` sibling, and specs that pick a preparation inside a Domain open it from
Domain Home instead (the e2e template database has no Domains today, so most specs are unaffected).

### 5.7 Pages, breadcrumb and switcher

Three kinds of page, named consistently: **Domain Home**, **Preparation Home**, **Activity**.

- **Domain Home** is `/` with a Domain in the header and no `prep`.
- **Preparation Home** is `/?prep=<id>`: today's preparation Home, unchanged in content (readiness, roadmap, question
  bank, labs). A standalone preparation's Home stays `/`.
- **Activity**: any other page with an active preparation.

The bar under the header on Preparation Home and Activities, inside a Domain:

```
Databricks  ›  [ Data Engineer Associate ▾ ]  ›  Question bank
```

- "Databricks" goes to Domain Home. The sidebar's Home goes there too.
- The middle part is the **preparation switcher**: the Domain's preparations in the learner's order. Switching changes
  `prep` and the page together: it keeps the pathname when the new preparation supports that page
  (`isNavKeySupported` for the route's nav key) and otherwise opens the new preparation's Home. On a page tied to one
  record (a mock's review, a lab run, a scenario attempt) it opens the new preparation's Home. It never changes the
  header.
- Standalone preparations show only `Agentic AI › Page`, with no switcher.
- **Focus modes** (exam runner, interview studio, system design answer page) show the bar as plain text with no links
  and no switcher, so nothing can leave an exam in progress (hard rule 13). Leaving the exam keeps `prep` on the review
  page it navigates to.

The sidebar follows the active preparation: with `prep`, it shows that preparation's items by its capabilities, each
link carrying `prep`. With none (on Domain Home or a Domain page), it shows the Domain's own items **plus** the
preparation-only items (`needsPreparation`) that at least one of the Domain's preparations supports. Such an item goes
straight to that page with `?prep` when exactly one preparation supports it (Question Bank in Apache Kafka opens CCDAK's),
and asks "Which preparation?", listing only the ones that support it, when several do (Associate and Professional in
Databricks). So a single-preparation Domain has no extra hop, and nothing done on the Domain's own pages moves to the
preparation: a Domain's own chapter marks, scenario attempts and Say-it answers stay the Domain's.

The Certification and Interview hubs' "show another preparation, adopt it on click" mode becomes the same thing: a link
with `?prep` that opens directly when it belongs to the header, and otherwise shows `'elsewhere'`.

### 5.8 Domain Home (phase 3)

Built from the prototype (`prototypes/domains-v2/src/pages/DomainHomeV3.tsx`), as revised in the brainstorm notes.
Domain Home may show each preparation's own work, each item labelled with its preparation: presentation, never
performance. No combined completion, readiness or mock score.

1. **Header**: name, description (or "No description yet"), counts of preparations, guides and roadmaps in use, Change
   order, Domain settings.
2. **Your path**: the Domain's own roadmap once at the top if it has one, then the preparations in the learner's order.
   Each step shows its own progress and exactly **one** next action:
   - skill: `roadmapNext`'s topic ("Resume: …" when in progress, else "Start: …"); no active roadmap → "Start a roadmap";
   - certification, the first that applies: no questions → import the bank; no exam format or pass mark → add it; a mock
     in progress → finish it; no full mock → take a diagnostic mock; unreviewed misses (`/review/counts`) → review them;
     review cards due → do them; else another mock. A recorded pass → no action. The ladder takes precedence over the
     certification's roadmap: an in-progress topic never replaces it (it appears under Pick up here). "Take a
     diagnostic mock" is worded as a baseline of what the learner already knows, never as a readiness verdict.
   - **You are here** marks the first certification without a current recorded pass. Skills never carry it. A READY
     verdict never records a pass. A pass whose `valid_until` has gone by no longer counts: the step returns to the
     path, showing "Passed <date> · expired <date>", and its ladder runs again. A failed sitting is shown in the step's
     history and doesn't change the ladder.
   - Single-preparation Domains (Azure, Apache Kafka, Agile today) show that preparation's next action on Domain Home;
     nothing needs opening first.
   - Every action is a link through `withPrep`, so it opens the Activity inside the Domain.
3. **Pick up here**: unfinished work that is not already a step's action. For topics that means: a **certification's**
   in-progress roadmap topic (its ladder takes precedence, so the topic is never its action: CCDAK today), and a skill's
   in-progress topic only on a second active roadmap whose topic isn't the step's action. A skill's in-progress topic
   that is its step's action ("Resume: …") is never repeated here. Button "Resume topic". Also: a lab run or Lakehouse
   challenge left open, a scenario with unanswered checks (a mock in progress is the ladder's "Finish your mock", so not
   here). Never a duplicate,
   and never dropped: anything unfinished is either a step's action or here. Each item shows its preparation and since
   when, e.g. "Event Streaming Fundamentals · CCDAK · in progress since 16 November".
4. **Study**: guides in effect (the Domain's pins, then each skill's own pin, labelled), with chapters marked read in
   that version, scenarios and lab; "v<n> available · preview" when newer. One-line gaps, marked Needed or Optional
   (e.g. "Associate and Professional read no guide: pin Databricks on Azure to Databricks").
5. **Proven**: evidence from `GET /evidence` per preparation and for the Domain itself, with the levels that service
   gives (never re-derived on the page; the prototype's own level rule was a shortcut), strongest first, then most
   recent; each with its preparation, date, who assessed it and a link. Shows the top five, then "All evidence".
6. **Recent**: collapsed; learning events only (mocks sat, topics started or demonstrated, checks, Say-it answers, lab
   runs, recorded sittings), never imports.
7. **Thin Domains**: no preparations → a set-up checklist in place of the path; no guide and no roadmap anywhere → the
   checklist in place of Study (it says plainly when PrepBench has no guide for the subject, e.g. Agile).

Data: Domain Home composes existing reads in the frontend, one per preparation (Domains hold two or three):
subjects, roadmaps and enrolments, `roadmapNext`, `/review/counts`, `/evidence`, learning attempts (open = no
`completed_at`), mocks in progress, pins and chapter reads. My call: no new read model, because `roadmapNext` and the
capability rules live in the frontend and every read is already scoped. Builder may add a backend read model if the
request count proves slow; it must give the same answers.

New storage (phase 3, the only schema change in this design; OpenAPI and TypeScript types regenerated, CLAUDE.md rule 10):
- **Order of preparations in a Domain**: `subjects.learning_domain_position` (integer; null exactly when the preparation
  is in no Domain), set by `PUT /learning-domains/{id}/order` with the full list of the Domain's preparation ids (a
  list that isn't exactly that set is a 422). Joining appends (max + 1); leaving clears it.
  - Added by an idempotent ALTER step, then filled once by a data step under the marker `domains_order_v1` (after
    `domains_plans_v1`, with the usual pre-step backup): within each Domain, positions 1, 2, 3 … by `subjects.created_at`,
    ties broken by `subjects.id`.
  - On the learner's data (file copy, 2026-12-11) that gives Databricks: Data Platform, Associate, Professional. Associate
    comes before Professional; where the skill sits is the learner's to change with Change order.
  - Readers never rely on null for order: any row a reader finds in a Domain with no position (which the step and the
    join rule prevent) sorts after the positioned ones by the same `created_at`, `id` rule.
- **Exam sittings**: table `exam_sittings` (id, subject_id, sat_on date, result `passed|failed`, valid_until date
  null, supersedes_id null, note text null, created_at). **Append-only**: there is no update and no delete endpoint.
  A mistaken entry is corrected by recording a new entry with `supersedes_id` naming it (and an optional note, e.g.
  "wrong date"); the superseded entry stays in the history, shown struck through as "corrected on <date>", and every
  rule (You are here, the ladder, expiry) reads only **effective** entries: those that nothing supersedes.
  `GET/POST /subjects/{id}/sittings`. Only certifications. A sitting never feeds readiness or evidence. The one way
  sittings leave the database is deleting their preparation (or the whole-app reset); its delete-preview lists them.

  Enforced in the database, not only in the API, so concurrent requests and future code paths can't break it
  (`PRAGMA foreign_keys=ON` is already set on every engine, `core/database.py`):
  - `UNIQUE (id, subject_id)` on `exam_sittings`, and a **composite foreign key** `(supersedes_id, subject_id)` →
    `exam_sittings (id, subject_id)`: a correction can only name an entry of the same preparation.
  - `UNIQUE (supersedes_id)`: an entry is corrected at most once. A second correction is an `IntegrityError`, returned as
    a 409 ("already corrected: correct the newer entry"), after a rollback (CLAUDE.md check 5); two simultaneous
    corrections of one entry end as one row and one 409.
  - A trigger in `core/context_triggers.py` refuses every `UPDATE` of `exam_sittings`.
  - A second trigger refuses a `DELETE` of a sitting **while its preparation still exists**
    (`BEFORE DELETE ... WHEN EXISTS (SELECT 1 FROM subjects WHERE id = OLD.subject_id)`), so a direct delete of one
    sitting fails, while the cascade from deleting the preparation passes (by then the parent row is gone).
  - `exam_sittings.subject_id` is therefore `ON DELETE CASCADE`. This is a deliberate exception to the house rule that a
    preparation's rows are deleted explicitly by `SubjectService.delete` (every other `subject_id` is `SET NULL`):
    the guard can only tell the cascade from a direct delete by the parent being gone. So `SubjectService.delete` does
    not delete sittings itself; its preview and result still count them.
  - **The ORM must leave sitting deletion to the database cascade.** `Subject` has no relationship to `ExamSitting`
    (preferred), or one with `passive_deletes="all"` or `viewonly=True`. `passive_deletes=True` is **not** enough:
    tested on 2026-12-11 (SQLAlchemy, in-memory SQLite) with the sittings already loaded in the session, it either
    deleted each sitting itself (with `cascade="all, delete-orphan"`; the guard refused) or tried to set their
    `subject_id` to null (with the default cascade; NOT NULL refused). No relationship, `passive_deletes="all"` and
    `viewonly=True` all let the cascade remove the chain. `ExamSitting` → `Subject` (many-to-one) is fine.
  - The whole-app reset (`SettingsRepository`, which empties tables children-first) skips `exam_sittings`, which the
    `subjects` delete then empties by cascade; a test checks it is empty after a reset.
  - Checked on 2026-12-11 against an in-memory SQLite with `foreign_keys=ON` (the backend venv's Python): direct
    delete refused, `UPDATE` refused, a correction naming another preparation's entry refused by the composite key, a
    second correction refused by the unique key, and deleting the preparation removed its whole chain.
  - **A third trigger stops correction cycles.** SQLite checks an immediate foreign key at the end of the statement,
    so the composite key alone accepts a row naming itself and a single multi-row `INSERT` of A → B and B → A
    (reproduced on 2026-12-11; a cycle leaves no effective sitting). So a `BEFORE INSERT` trigger refuses a non-null
    `supersedes_id` unless a sitting with that id **and the same `subject_id`** already exists before the new row goes
    in: `WHEN NEW.supersedes_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM exam_sittings WHERE id = NEW.supersedes_id
    AND subject_id = NEW.subject_id)`. The composite key and the unique key stay. With the trigger, the self-reference
    and the two-row loop are refused, and A → B → C, even inserted in one statement, is accepted. Since rows only ever
    name rows already present and none is ever updated, no cycle can form.

  **Correction chains**: an original A corrected by B, then B corrected by C, leaves C as the one effective entry; A and B
  stay in the history, each shown as corrected. Correcting A again after B exists is the 409 above (the learner corrects
  the newest entry, C).

### 5.9 Phases (one PR each, each on the learner's go-ahead)

0. **Spike** (the learner's condition): the resolver, `withPrep`, the breadcrumb and switcher, migrated for two routes,
   Preparation Home (`/?prep=`) and Question Bank. Prove refresh, Back/Forward, a copied link, a new tab and a standalone
   preparation. Reviewed with the learner before phase 1 continues; may be thrown away.
1. **Navigation foundation**: the resolver and `prepState`, the picker change, `withPrep` and `usePrepLink`, breadcrumb
   and switcher, the sidebar, `needsPreparation`, the `?subject=` compatibility read, the header fallback table, Domain
   Home's existing buttons moved to `withPrep` (PR #133's select-first behaviour replaced).
2. **Migration and regression**: every link that can be followed from a preparation page, the internal `?subject=`
   links, exam setup's precedence, focus modes, the e2e helpers, CLAUDE.md and `docs/wiki/Domains.md`.
3. **Domain Home**: 5.8, with the two new storage pieces.
4. **Release check**: the four real Domains on a file copy of the learner's database (`scripts/upgrade_check.py`
   extended), records' ownership unchanged, Domain deletion and preparation moves.

### 5.10 Acceptance tests

Navigation (unit tests on the resolver and helper, plus Playwright):
- The header lists Domains and standalone preparations only; a preparation inside a Domain can't be picked there.
- Picking a Domain opens Domain Home; Details opens the Preparation Home; the breadcrumb returns to Domain Home.
- An Activity started from Domain Home records under its preparation (mock session `subject_id`, attempt uid prefix,
  chapter mark) exactly as it does today when that preparation is the header choice.
- The switcher changes `prep` and the page together; an unsupported page goes to the new preparation's Home; the header
  never changes.
- A copied Associate mock-review link, opened in the same tab or a new one, shows the Associate's review; refresh keeps
  it; Back and Forward walk Domain Home → Associate → mock → review and back.
- `?prep` of a preparation in another Domain shows "This page is for …, in <Domain>. [Open it in <Domain>]" and changes
  nothing until clicked; then the header changes and the requested page opens. A standalone preparation's prompt reads
  "…, which you work on on its own. [Open <prep>]".
- `openPreparation` never changes the header: called for a preparation in the header it opens the page; for one
  elsewhere it shows the prompt.
- A stored preparation that joined a Domain: reloading `/` opens that Domain's Home; reloading `/?prep=<id>` opens its
  Preparation Home inside the Domain.
- A link without `prep` to a page that needs one, inside a Domain, asks "Which preparation?".
- With no `prep`, Question Bank in the sidebar of a single-certification Domain opens that certification's bank; in
  Databricks it asks, offering Associate and Professional only.
- A `?prep` link opened with an empty header (fresh profile) opens that preparation in its home context.
- No `select(` call remains; every "Switch to / Open" button goes through `openPreparation`.
- `?subject=` is read when `prep` is absent and rewritten to `prep` without a history entry.
- Deleting the stored Domain or standalone preparation shows the focus-area list; nothing is picked.
- A stored preparation that joined or moved Domain resolves to that Domain.
- Standalone preparations: addresses, Home and every screen unchanged.
- Every sidebar entry and Preparation Home button followed from a preparation page keeps `prep` (a walking test).
- A screen that refetches when `prep` changes applies only the latest answer (CLAUDE.md check 5).

Sittings (phase 3): no update or delete route exists; a raw SQL `UPDATE` is refused by the trigger; a raw SQL
`DELETE` of one sitting is refused while its preparation exists; deleting the preparation through `SubjectService.delete`
removes its sitting history, including a correction chain A → B → C, and its result counts them, **both with the
sittings unloaded and with them already loaded in the ORM session** (queried, and through any relationship); the app
reset leaves `exam_sittings` empty; a sitting naming itself is refused; a two-row mutual correction (A → B, B → A) in
one SQL statement is refused; the legitimate chain A → B → C is accepted; a correction naming
another preparation's entry fails at the database (the composite key), not only in the API; a second correction of the
same entry is a 409; two simultaneous corrections end as one row; the chain A → B → C leaves C effective and A and B in
the history as corrected; superseded entries are ignored by You are here, the ladder and expiry; deleting the
preparation removes its sittings and its delete-preview counted them.

Order (phase 3): the data step gives each Domain positions 1..n by `created_at`, then `id` (Databricks on a file copy:
Data Platform, Associate, Professional); running it twice changes nothing; joining appends; leaving clears;
`PUT .../order` with a wrong set of ids is a 422.

Domain Home (phase 3): ADF's in-progress topic (a skill) shows on its path step and not under Pick up here; CCDAK's
shows under Pick up here and not on its path step; one action per step; no duplicate between Your path and Pick up here; You are here follows
recorded passes only; Proven uses `/evidence`'s levels; no figure across preparations; the four real Domains on a file
copy; 390px and dark mode; axe clean.

## 6. Decided by the learner (2026-12-11)

- The navigation direction: header picker of Domains and standalone preparations; Domain Home as the hub; Preparation
  Home is today's preparation Home; Activities in the preparation's context; breadcrumb back to the Domain; standalone
  preparations keep their own Home; the last context is remembered.
- Names: Domain Home, Preparation Home, Activity. No "Details Home" or "dashboard".
- A preparation switcher on Preparation Home and Activities that never changes the header.
- Single-preparation Domains show that preparation's next action on Domain Home.
- The fallback table in 5.2, with no automatic choice after a deletion.
- Back, Forward, refresh and copied links work from the address.
- Ownership of learning records doesn't change.
- Domain Home aggregates presentation, never performance.
- Approach A (`?prep`), `prep` canonical and `subject` a temporary compatibility input, exam setup's precedence flipped.
- Navigation before Domain Home content; a spike on two routes first.
- **A certification's ladder takes precedence over its roadmap.** With no mock completed, CCDAK's next action is "Take a
  diagnostic mock" even though "Event Streaming Fundamentals" is in progress; the topic stays under Pick up here with
  "Resume topic", never lost and never repeated on the path. The rule: certification progress decides a certification's
  next action; unfinished learning stays resumable on its own. A diagnostic mock establishes a baseline; it is an
  assessment, not a readiness verdict. (Learner's reasons: the certification has its own progression; starting a topic
  is learning progress, not certification progress; the mock finds the gaps that decide what to review next.)

## 7. My calls (check these)

1. **A link for a preparation in another Domain asks before changing the header** (5.2, `'elsewhere'`). The learner's
   two reviews said both "follow the preparation" and "don't silently change the header"; asking with one click keeps
   both. The same applies when the header is a standalone preparation and `prep` names a different one: the address is
   never overridden silently. `openPreparation` follows the same rule (call 9). Exception: creating a preparation makes
   it the header directly.
2. **A stored preparation that has joined a Domain resolves to that Domain on load**, since it is the same preparation.
   The address then decides the page: no `prep` → Domain Home; a valid `prep` → that page in the Domain (5.2).
3. **Preparation Home is `/?prep=<id>`**, not a new route.
4. **The switcher stays out of focus modes**, and goes to the new preparation's Home from a page tied to one record.
5. **Domain Home composes existing reads in the frontend**, no new read model.
6. **The picker button is renamed "Working in: …"**.
7. **Sittings stay append-only, as established in the brainstorm**: no edit and no delete; a correction is a new entry
   that supersedes the mistaken one, which stays visible as corrected. (The first draft allowed deletion; the learner's
   review caught that it broke the append-only guarantee; a second review asked for the delete guard that still lets
   the preparation's cascade through; a third caught that the keys alone allowed correction cycles, and that
   `passive_deletes=True` does not keep the ORM from deleting loaded sittings itself.) Order is stored on `subjects`, backfilled by creation date.
8. **An address with `prep` and an empty header adopts the preparation's home context** (a copied link on a fresh
   profile, the hubs' track pickers): an explicit address is a choice, as `?subject=` already is on exam setup.
9. **`select(id)` is removed**; every "Switch to / Open" button uses `openPreparation`, which only navigates. For a
   preparation outside the header it leads to the `'elsewhere'` prompt (call 1), so a cross-Domain "Switch to" takes
   two clicks. (The first draft let the click change the header directly; the learner's review caught the
   contradiction with call 1.)
10. **In a Domain with no `prep`, preparation-only sidebar items open the only preparation that supports them**, or ask
    when several do. No preparation becomes active by default, so the Domain's own work keeps its owner.
11. **The fallback table also runs on `refresh()`**, so a move during a session is followed like one at load.
12. **An expired pass puts the certification back on the path**; a failed sitting doesn't change its ladder.

## 8. Still open for the learner

Nothing. (The CCDAK topic-versus-mock question was decided on 2026-12-11: see §6.)

## 9. Left to the builder

- The exact list of `needsPreparation` routes, from the 33 files that read `selected` / `selectedId`.
- Where the breadcrumb bar sits in `AppLayout` and how it collapses at 390px.
- Component names and file layout, within the design system (primitives, tokens, `pxToRem`).
- Whether the spike's code is kept or rewritten for phase 1.
