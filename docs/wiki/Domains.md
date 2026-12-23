# Domains

A **Domain** is a learning area that groups preparations, such as an "Azure Data Engineering" Domain holding an ADF skill and a certification. It is also a context of its own: you can choose it in the header picker and learn in it, and its work is kept apart from its preparations' work.

Code calls it `learning_domains` / `learning_domain_id`, because "domain" already means an exam domain (a section of an exam, see [Readiness](Readiness#domain-readiness)). The approved design is `docs/product/domains-architecture-spec-v1.md`, and the decisions behind it are in `docs/product/learning-areas-scope-and-roadmaps.md` §0.

## The three contexts

Everything you do belongs to exactly one context:

| Context | What it is | Asked for with |
|---|---|---|
| A preparation (a Track) | A certification or a skill, as before | `subject_id` |
| A Domain | A group of preparations, and a context of its own | `learning_domain_id` |
| No context | Work that belongs to nothing, such as the Chart Sandbox's | neither |

A request never names both (a 400). Leaving both out means **no context**, never "all". A Domain never sees its preparations' rows, and they never see its rows. The rules are enforced in one place, `app/services/context_resolver.py`, and checked pair by pair in `backend/tests/test_phase8_isolation_matrix.py`.

## Making and choosing a Domain

The **Domains** screen (`/domains`, reached from My Preparations) is where you:
- create a Domain, rename it, or delete it;
- put a preparation in it, or make a preparation standalone again;
- pin guides to it, and move them to a newer version.

A Domain's name is never another live Domain's or a preparation's, ignoring case. Nothing moves by itself: every preparation starts standalone, and creating a Domain moves nothing.

The header picker ("Working in") lists the Domains, then the standalone preparations. A preparation inside a Domain isn't listed: you open it from its Domain's Home, and the address then names it (`?prep=<id>`), so a refresh, Back or a copied link opens the same page for the same preparation. Picking in the header opens that Domain's or preparation's Home. Your choice is remembered as `prepbench.selectedContext`.

Under the header, a bar says where you are: the Domain, the open preparation (a switcher to the Domain's other preparations, which never changes the header) and the page. Every link inside a preparation keeps it. A link to another preparation's page names that preparation. If it is in another Domain, or stands alone, the page asks before opening it, and the header changes only when you click. An address naming an archived preparation says it is archived, and one naming a deleted preparation's overview says it no longer exists. If your Domains can't be read, the header picker says its list may be missing some, with **Try again**. A mock review, a preparation's overview or a linked question that belongs to another preparation isn't shown under the open one: the page names whose it is, with **Open it there**. During a sitting or a recording, the bar is plain text with nothing to click.

## What a Domain has

- **Its own Home.** See [Domain Home](#domain-home) below. Nothing is added up across preparations: a Domain has no percentage and no readiness.
- **Guides.** A guide (content pack) is pinned by a skill or by a Domain. A certification has no pins of its own and reads the guides its Domain pins; a skill reads its own pin, otherwise its Domain's. Upgrading a Domain's pin first shows who moves with it and who keeps their own version.
- **Roadmaps.** A roadmap is one shared definition. It is *available* where it is associated, and each context that starts it (Start here) gets its own enrolment, holding its own progress, section reads, private sections, demonstrations and plan sheets. A roadmap associated with a Domain is available to every preparation in it (`inherited`), and each one starts it separately, with its own progress. A roadmap made or imported while a Domain is chosen is the Domain's, and is started there.
- **Practice.** Scenario checks and lab runs done in a Domain are the Domain's. Their ids say so: a Domain's scenario attempts start `d<id>:` (a preparation's start `s<id>:`), and its lab runs `ab:d<id>:`, `kb:d<id>:` or `dbl:d<id>:`.
- **Say-it answers.** Answers written in a Domain's scenarios are listed on its **Say-it answers** screen (`/say-it`). They never join the shared interview library or a preparation's. Rehearsing them out loud happens in a preparation's Interview hub.
- **Workspace and Evidence.** Both show a Domain only its own work.

## What a Domain does not have

A Domain has no question bank, no mock exams, no readiness and no Insights. Insights and Agile Metrics are disabled in the sidebar while a Domain is chosen. A certification's readiness stays its own, computed from its own mocks.

Adding a preparation to a Domain moves nothing into the Domain: its questions, mocks, verdict, roadmaps and guides stay its own. To reach a certification's practice from the Domain, use its card on the Domain's Home. The card shows how many questions and mocks it has, and buttons for its **Question bank**, **Mock exam** (once it has questions and an exam format) and, for Scrum, **Agile Metrics**. Each button opens that screen for the certification inside the Domain: the header stays the Domain, and the screen is the certification's own.

## Domain Home

Picking a Domain in the header opens its Home. It answers "what next?" for the whole Domain without merging anything:

- **Your path.** One step per preparation, in your order. A skill's step is its roadmap's next topic. A certification's step is the first of: import its question bank, add its exam format, finish your mock (or **Submit your timed-out mock**), take a diagnostic mock, review missed answers, do review cards, take another mock. **You are here** marks the first certification without a current pass. Each step links to that preparation's own page (`?prep=<id>`) and to its Preparation Home (**Open <name>**); a certification's step also has its practice buttons and its sittings.
- **Pick up here.** Everything else left unfinished, in any preparation or the Domain itself: topics in progress, lab runs, scenarios with unanswered checks and unfinished papers, newest first, each with whose it is. Anything unfinished is either a step's action or here, once. A paper that names no preparation is listed as **Ownership unclear**; **Open…** says which preparations it could belong to and opens it as no one's.
- **Study.** The guides in effect (the Domain's pins and each skill's own pin), chapters marked read in that version, scenarios and labs, a newer version's preview, and gaps marked **Needed** or **Optional**. A skill's own guide opens its lab as that skill; the Domain's guides open theirs as the Domain's.
- **Proven.** The strongest evidence of each preparation and of the Domain, as Evidence grades it, with whose it is and a link that opens it under its owner.
- **Recent.** Learning events, collapsed until you open it.

A Domain with no preparations shows a set-up checklist instead of the path; one with no guide and no roadmap shows a checklist in place of Study.

**Order.** **Change order** (on Domain Home, with two or more preparations) moves preparations up or down; the order is saved for the Domain, archived preparations included. A preparation that joins a Domain goes last. **Domain settings** opens the Domains screen at this Domain's panel.

**Exam sittings.** On a certification's step, **Record a sitting** keeps the real exam you sat: the date (never after today), passed or not, and for a pass an optional "valid until". Entries are never edited or deleted: **Correct this entry** records a correction, and the old entry stays, struck through, "corrected on" its date. A current pass moves **You are here** to the next certification. Sittings never change readiness or evidence.

**Timed papers.** Domain Home watches the clock: a timed paper turns into **Submit your timed-out mock** (or **Submit saved answers**) at its deadline, without a reload, and opening one first checks the time left with the server. A paper opened from Domain Home after its time ran out is never submitted by opening it: the page says how many answers the server holds and asks first (**Submit saved answers** or **Not now**). Answers kept on this device and not yet sent go first when you submit, and the server decides by its own time limit whether they still count. Nothing is submitted while the server can't be reached. An answer that came too late stays on this device and is listed with the paper's results as **Answers not in the score**, until you remove it.

**If the server is running but can't save an answer.** Before the time is up, PrepBench keeps the answer on this device and sends it with your next saved answer, when you submit, or when you reopen the paper. After the time is up it keeps trying every few seconds until about 36 seconds past the limit, which is just after the server stops taking late answers (30 seconds). Then the paper is submitted without the answers that couldn't be saved. They don't count towards the score, and they are listed as **Answers not in the score**. If you had cleared an answer and that couldn't be saved, the earlier answer is scored, and the time-up message says so. If you chose **Submit saved answers** yourself, each press is one try, and no answer is left out in those first 35 seconds.

**One paper in two tabs.** Use one tab for a paper. Answers waiting on this device are shared between the tabs, but a tab doesn't show what you picked in the other one, and moving between questions saves what that tab shows.

## Leaving and deleting

- **Leaving a Domain.** A preparation that leaves its Domain stops (archives) the roadmaps it had only through the Domain. Joining again makes them available again, and Start here brings back the same enrolment with its progress.
- **Deleting a Domain.** The confirmation lists what happens first. A Domain with history of its own (an enrolment, an attempt, a Say-it answer, a chapter mark or a change-log row) becomes a read-only **tombstone**, listed under "Deleted Domains" on the Domains, Workspace and Evidence screens. Its work stays readable, and nothing new can be written to it. A Domain with no history is removed. Either way, its preparations become standalone with all their own history, and its pins and associations are removed.

## Upgrading to Domains

The first start of a Domains release on an existing install:
1. copies the database to `backups/pre-<first pending step>-<time>.db`, next to the database, before any schema change. From an install older than Domains this is `backups/pre-domains-pins-v1-<time>.db`; from a Domains install upgrading to Domain Home's release it is `backups/pre-domains-order-v1-<time>.db`;
2. adds the new tables, columns and triggers;
3. runs the data steps, each once, recorded in `schema_migrations`:
   - `domains_pins_v1` copies each preparation's attached packs into `context_pack_pins`;
   - `domains_m3_v1` turns each roadmap's owner and progress into an association and an enrolment for that preparation;
   - `domains_plans_v1` gives each plan sheet to the enrolment it belongs to;
   - `domains_order_v1` (Domain Home's release) numbers each Domain's preparations in the order they were made.

Nothing is put in a Domain by the upgrade. The old `subject_content_packs` table and the old progress columns are kept, unread, until a later clean-up release.

### Recovery

There are no reverse steps, so going back means restoring the backup:
1. Stop PrepBench.
2. Move `exam_simulator.db`, `exam_simulator.db-wal` and `exam_simulator.db-shm` out of `backend/data/`, to somewhere safe.
3. Copy the **first** backup **the upgrade you are undoing** took to `backend/data/exam_simulator.db`. Its name says which upgrade took it, by the first step that upgrade ran (`pre-`, the step's name with hyphens for underscores, then the time in UTC): `pre-domains-pins-v1-<time>.db` for the upgrade to Domains, `pre-domains-order-v1-<time>.db` for the upgrade to Domain Home's release, and for an upgrade from a release in between, the first step it still had to run (`pre-domains-m3-v1-<time>.db`, for instance). If there are several of that name, take the **earliest one from this upgrade**: the one taken the first time you started the new release.
   - Never a later one because it is newest. It was taken after a start that failed or was interrupted, and it may already hold part of that start's changes: restoring it can bring the problem back.
   - If you restored once before and then upgraded again, this upgrade's first backup is the earliest of that name dated after that restore. The time in the name is UTC, not your local time.
   - Never a backup named after another step: an older one would also undo every upgrade since.
   - If you can't tell which backup is this upgrade's first, stop. Don't guess: restore nothing until you know.
4. Start the release you had **before that upgrade**.

This upgrade's first backup was taken before it changed anything, so it is the previous release's database as it was when you started the upgrade. A later backup of the same name is not: it was taken after a start that failed or was interrupted. Work done after the upgrade is in neither. Backups are kept until you delete them.

## See also

- [Architecture](Architecture): the tables, the startup order and the scope rules
- [Readiness](Readiness): why a Domain has no verdict of its own
