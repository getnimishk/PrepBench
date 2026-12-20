# Domain navigation Phase 4: the migration rehearsal on the learner's data

Run on 2026-12-19 and 2026-12-20 (IST), on branch `feat/domain-nav-phase3` after `6614610`, with the tools committed
alongside this report (`backend/scripts/rehearsal/`, `backend/scripts/upgrade_check.py`). Plan: `docs/superpowers/plans/2026-12-19-domain-navigation-phase4.md`.

**Privacy.** No Domain or preparation is named here. Domains are D1 to D4 (the previous release's listing order);
members are labelled by their place in the previous release's order. No database copy, record or log is in git; the
copies lived in the session's scratch folder outside every git checkout and were deleted once the report was written.
The scripts' own console output also carries the app's log lines (which can name a certification); only filtered,
anonymous lines are quoted here.

## Summary

- **Order:** the upgrade's backfill leaves **every Domain's order as the learner sees it today.** Nothing moves.
- **Data:** no rows lost (9540 → 9541, the one new row being the step's marker); the schema matches a fresh install;
  integrity and foreign keys clean; **no record's owner changes** (2197 owner-bearing rows in 18 tables).
- **Moves and deletion** on the upgraded copy: a reorder, a leave and rejoin, and a move between two Domains each give
  the designed positions and change no other record's owner; deleting every Domain changes no other record's owner.
- **Recovery:** the documented steps restore a database **identical** to the pre-upgrade one; the previous release
  starts on it and on an upgraded database. A retry's backup is shown to hold the failed start's changes, which is why
  the rule never restores it.
- **Unexpected changes or data-loss risks found:** none in the upgrade or the documented recovery. One accepted risk
  outside the documented procedure is described under "Risks".

## Method

1. **Snapshot** (`backend/scripts/rehearsal/snapshot.py <data folder> <work folder>`). The configured database is
   `backend/data/exam_simulator.db` (`app/core/config.py`, `DATABASE_PATH`), in the main checkout. PrepBench was not
   running (no listener on its ports, no `uvicorn` process); the database was last written on 2026-12-10. The `.db`
   and `-wal` were copied as bytes, twice; SQLite never opened the learner's files (CLAUDE.md hard rule 1, Phase E).
2. **Baseline** (`baseline.py <snapshot> <baseline.db>`): the copy consolidated into one file with SQLite's backup API
   (on the copy), then read-only queries on what membership and order need.
3. **Upgrade** (`scripts/upgrade_check.py <baseline.db>`): a real start of this release (its lifespan:
   `prepare_database`, the seeders), twice, on a copy of the baseline, then the checks extended in Phase 4.
4. **Recovery** (`recovery.py <work> <python> <this backend> <previous backend> <baseline.db>`): real starts in fresh
   processes (`start_once.py`). The previous release is `main` at `d9c235f` (the learner's checkout), extracted with
   `git archive main backend` into the work folder. The only thing not from a release's own code is the failure
   injected into the order step for the first start.
5. A **control** copy whose previous display order was reversed in one Domain showed the order report working: it
   printed `CHANGED` for that Domain and still passed (a change is the approved rule, not a failure).

The tools were first run from the scratch folder, then copied into the repository and run again from there (and once
more after the independent review tightened two checks); every run gave the same results.

## A. Starting state

| | |
|---|---|
| Original files | `.db` 4,853,760 bytes, `-wal` 4,223,032, `-shm` 32,768; hashes identical before and after the copy, and again after the last upgrade and recovery run; the two copies identical to each other and to the original |
| `integrity_check` / foreign keys | ok / 0 problems |
| Tables | 44 (a fresh install of this release has 42, including `exam_sittings`, which this database doesn't have yet: so 3 tables a fresh install doesn't create) |
| Markers | `domains_pins_v1`, `domains_m3_v1`, `domains_plans_v1` (all 2026-12-10); `domains_order_v1` not run |
| `subjects.learning_domain_position` / `exam_sittings` | absent / absent (the previous release) |
| Preparations | 8, of which 6 in a Domain; none with a missing `created_at` |
| Domains | 4 live, none deleted; members 1, 1, 1 and 3; none archived |
| Exam sessions | 14; none with a missing `start_time` |
| Backups next to the learner's database | one `pre-domains-pins-v1-<time>.db` (from the Domains upgrade; names listed only) |

## B. The upgrade

| Check | Result |
|---|---|
| Start | started; running the migrations a second time in the same process changed nothing (a real later start is in C: no backup, nothing pending) |
| Backup taken | one, `pre-domains-order-v1-<time>.db` (the first pending step) |
| Rows | 9540 → 9541 (the order step's marker); none lost |
| Schema | 0 differences from a fresh install |
| `integrity_check` / foreign keys / orphans | ok / 0 / none |
| Marker | `domains_order_v1`: `{"domains": 4, "positioned": 6}` |
| Positions | each Domain exactly 1..n; no position without a Domain; served in stored order |
| Ownership | 2197 rows with `subject_id`, `learning_domain_id` or `enrolment_id` in 18 tables: none changed |
| Endpoints | every one 200, including each Domain's delete preview and every preparation's roadmaps, Workspace and Evidence |

**Order, before and after** (members labelled by the previous release's order, `display_order` then `name`):

| Domain | Members | Shown before | Stored after the backfill (`created_at`, then `id`) |
|---|---|---|---|
| D1 | 1 | 1 | 1 (unchanged) |
| D2 | 1 | 1 | 1 (unchanged) |
| D3 | 1 | 1 | 1 (unchanged) |
| D4 | 3 | 1, 2, 3 | 1, 2, 3 (unchanged) |

No two members of a Domain share a creation time, so the `id` tie-break never decides. The 3-member Domain's order
matches the one the plan recorded from a file copy on 2026-12-11 (checked by name in memory, only the result printed).
The approved rule (spec §5.8, audit N3) could change an order once; on this data it changes none.

**Moves and deletion, on the copy:** the 3-member Domain's order reversed, served reversed and stored as 1..n in the
new order; one member left (its position cleared; the others kept their order, with a gap, as designed) and joined
again last; a single-member Domain's preparation moved into the 3-member Domain (last). No record other than the moved
preparations changed owner. Then all four Domains were deleted (none had history of its own, so each was removed
rather than kept as a tombstone) and each member became standalone with no position. The deletion's owner check
skips the tables a deletion changes by design (`subjects`, `context_pack_pins`, `roadmap_associations`), so on this
data it shows that the preparations' own records were untouched; the tombstone path is covered by the existing
tests, not by this data.

## C. Recovery

| Step | Result |
|---|---|
| First start, order step made to fail | refused (`MigrationFailedError`); took `pre-domains-order-v1-T1`; the start's other changes (the new column and table) stayed, with no marker |
| The refusal message | points to the Recovery steps; earliest backup of the current attempt; names the `pre-domains-order-v1-` prefix; not a later same-prefix backup because it is newer; never another step's; stop if unsure; restore nothing when no backup was taken |
| Retry | started; took `pre-domains-order-v1-T2`; marker written |
| A further start | no backup (nothing pending) |
| T1 | identical to the pre-upgrade database (SQL dump hash); no new column, table or marker |
| T2 (the retry's) | **not** the pre-upgrade database: it holds the failed start's column and table, with no marker |
| The documented steps | database, `-wal` and `-shm` moved aside; of the three backups present (T1, T2 and a decoy named after another step, `pre-domains-pins-v1-`), only this upgrade's prefix was considered, and the earliest, T1, chosen |
| Restored database | identical to the pre-upgrade database |
| Previous release on it | started; the preparations, Domains and Home reads all 200; no backup; the database still identical afterwards |
| Previous release on an upgraded database | started; the same three reads 200; ignores the extra column and table (both still there) |
| Fresh install | started; no backup |

"Stop if the right backup can't be identified" is a rule for the person, not code: it is in the refusal message (above),
the wiki's Recovery steps and the release note. The rehearsal followed the documented steps without needing it.

## D. Risks

- **Accepted, outside the documented procedure:** running the previous release on an upgraded database (instead of
  restoring the backup) works, but the previous release doesn't know positions. If the learner then moved preparations
  between Domains in it and upgraded again, the marker is already set, so no renumbering happens; a stale position can
  tie or leave a gap. Readers order ties by `created_at`, then `id`, and Change order rewrites the positions, so
  nothing is lost or misattributed. The documented recovery restores the backup and avoids this. Remedy only if a
  downgrade path is ever supported.
- **Not exercised by this data:** a tombstone deletion and a Domain with archived members. Both are covered by the
  existing backend tests.
- **One failure mode rehearsed:** the injected failure replaces the whole order step before it writes. A failure part
  way through (the step's verify-and-roll-back path) and a failure in an earlier step are covered by unit tests
  (`test_domain_order.py`, `test_domains_migration.py`, `test_review_fixes.py`), not rehearsed on this data.
- The control run (one Domain's previous order reversed) was run once by hand and is not kept; the script itself has
  no unit test (plan, "Decisions").
- The real `backups/` folder will hold backups of two different steps after this upgrade; the rule (this upgrade's
  first step only) covers it, as the decoy showed.

## Validation of the final tree

Run on the tree committed with this report (results below are the final candidate's):

| Gate | Result |
|---|---|
| Typecheck, ESLint | 0 errors (ESLint 64 warnings, all pre-existing) |
| Vitest | 182 files, 2285 tests passed |
| Build | passed |
| Backend `pytest -q` | 1587 passed, 3 skipped |
| Focused migration, isolation and integrity tests | 294 passed |
| Full Playwright, 3 workers, once (2026-12-20) | **not clean:** 184 passed, 2 failed, 2 not run (the performance project, skipped after a failure) |
| The two failures, each run alone | both passed: accessibility part 3 (2.4 min), the navigation crawl (5.4 min) |
| Performance project alone (`--project=performance --no-deps`) | 2 passed; Domain Home settled in 889 ms (budget 1750 ms) |

The two failures were load and infrastructure, not the app: the navigation crawl recorded
`net::ERR_NETWORK_CHANGED` (the machine's network changed mid-run) on the Lakehouse page, and accessibility part 3
found `/domains` still loading its preparations ("(Loading)" in the sidebar) when the 5-second heading wait ran, in
the run's first minutes while three workers' servers started. Neither test was changed and no timeout was raised.

## Recommendation

The upgrade is safe to run on this data: no order change, no data change beyond the new column, table and marker, and
a recovery path that returns exactly to today's database.
