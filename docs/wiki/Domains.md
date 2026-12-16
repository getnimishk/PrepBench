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

Under the header, a bar says where you are: the Domain, the open preparation (a switcher to the Domain's other preparations, which never changes the header) and the page. Every link inside a preparation keeps it. A link to another preparation's page names that preparation. If it is in another Domain, or stands alone, the page asks before opening it, and the header changes only when you click. A mock review, a preparation's overview or a linked question that belongs to another preparation isn't shown under the open one: the page names whose it is, with **Open it there**. During a sitting or a recording, the bar is plain text with nothing to click.

## What a Domain has

- **Its own Home.** It shows the Domain's roadmaps with its own progress and next topic, the guides it pins with the scenarios, labs and Say-it answers they open, and each preparation as itself: its own roadmap progress, and a certification's own readiness verdict. Nothing is added up across preparations: a Domain has no percentage and no readiness.
- **Guides.** A guide (content pack) is pinned by a skill or by a Domain. A certification has no pins of its own and reads the guides its Domain pins; a skill reads its own pin, otherwise its Domain's. Upgrading a Domain's pin first shows who moves with it and who keeps their own version.
- **Roadmaps.** A roadmap is one shared definition. It is *available* where it is associated, and each context that starts it (Start here) gets its own enrolment, holding its own progress, section reads, private sections, demonstrations and plan sheets. A roadmap associated with a Domain is available to every preparation in it (`inherited`), and each one starts it separately, with its own progress. A roadmap made or imported while a Domain is chosen is the Domain's, and is started there.
- **Practice.** Scenario checks and lab runs done in a Domain are the Domain's. Their ids say so: a Domain's scenario attempts start `d<id>:` (a preparation's start `s<id>:`), and its lab runs `ab:d<id>:`, `kb:d<id>:` or `dbl:d<id>:`.
- **Say-it answers.** Answers written in a Domain's scenarios are listed on its **Say-it answers** screen (`/say-it`). They never join the shared interview library or a preparation's. Rehearsing them out loud happens in a preparation's Interview hub.
- **Workspace and Evidence.** Both show a Domain only its own work.

## What a Domain does not have

A Domain has no question bank, no mock exams, no readiness and no Insights. Insights and Agile Metrics are disabled in the sidebar while a Domain is chosen. A certification's readiness stays its own, computed from its own mocks.

Adding a preparation to a Domain moves nothing into the Domain: its questions, mocks, verdict, roadmaps and guides stay its own. To reach a certification's practice from the Domain, use its card on the Domain's Home. The card shows how many questions and mocks it has, and buttons for its **Question bank**, **Mock exam** (once it has questions and an exam format) and, for Scrum, **Agile Metrics**. Each button opens that screen for the certification inside the Domain: the header stays the Domain, and the screen is the certification's own.

## Leaving and deleting

- **Leaving a Domain.** A preparation that leaves its Domain stops (archives) the roadmaps it had only through the Domain. Joining again makes them available again, and Start here brings back the same enrolment with its progress.
- **Deleting a Domain.** The confirmation lists what happens first. A Domain with history of its own (an enrolment, an attempt, a Say-it answer, a chapter mark or a change-log row) becomes a read-only **tombstone**, listed under "Deleted Domains" on the Domains, Workspace and Evidence screens. Its work stays readable, and nothing new can be written to it. A Domain with no history is removed. Either way, its preparations become standalone with all their own history, and its pins and associations are removed.

## Upgrading to Domains

The first start of a Domains release on an existing install:
1. copies the database to `backups/pre-<first pending step>-<time>.db`, next to the database, before any schema change. From an install older than Domains this is `backups/pre-domains-pins-v1-<time>.db`;
2. adds the new tables, columns and triggers;
3. runs three data steps, each once, recorded in `schema_migrations`:
   - `domains_pins_v1` copies each preparation's attached packs into `context_pack_pins`;
   - `domains_m3_v1` turns each roadmap's owner and progress into an association and an enrolment for that preparation;
   - `domains_plans_v1` gives each plan sheet to the enrolment it belongs to.

Nothing is put in a Domain by the upgrade. The old `subject_content_packs` table and the old progress columns are kept, unread, until a later clean-up release.

### Recovery

There are no reverse steps, so going back means restoring the backup:
1. Stop PrepBench.
2. Move `exam_simulator.db`, `exam_simulator.db-wal` and `exam_simulator.db-shm` out of `backend/data/`, to somewhere safe.
3. Copy the **oldest** `backend/data/backups/pre-domains-*.db` to `backend/data/exam_simulator.db`.
4. Start the **previous** release of PrepBench.

The backup was taken before any Domains change, so it is exactly the previous release's database. Work done after the upgrade is not in it. The backup is kept until you delete it.

## See also

- [Architecture](Architecture): the tables, the startup order and the scope rules
- [Readiness](Readiness): why a Domain has no verdict of its own
