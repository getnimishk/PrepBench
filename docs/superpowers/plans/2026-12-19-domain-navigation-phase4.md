# Domain navigation Phase 4: the release check

**Status:** run on 2026-12-19, under the learner's autonomous completion mandate (local work and commits; no push, PR,
merge, release or deployment; the learner's database never modified).

**Spec:** `docs/superpowers/specs/2026-12-11-domain-navigation-and-home-design.md` §5.9, phase 4: "the four real
Domains on a file copy of the learner's database (`scripts/upgrade_check.py` extended), records' ownership unchanged,
Domain deletion and preparation moves."

**Further requirements carried from the Phase 3 plan** (`2026-12-17-domain-navigation-phase3.md`):
- §3 "Out of scope": the four real Domains on a file copy, extending `scripts/upgrade_check.py`, existing records'
  ownership, Domain deletion and preparation moves on real data, and an upgrade rehearsal;
- §3.2: "The Databricks backfill order (Data Platform, Associate, Professional) holds on the learner's data ...
  re-checked in Phase 4";
- §11 Rollback: "the previous release ignores the extra column and table ... asserted in Phase 4's rehearsal";
- §13 R2: the recovery wording, "Phase 4 rehearses it on a file copy";
- the Phase 3 report, section D and audit N3: `domains_order_v1` may change a Domain's displayed order once; "Phase 4
  must check this against real data before the learner upgrades."

Phase 4 adds no feature and no schema change.

## Safety rules (CLAUDE.md hard rule 1, Phase E)

- The learner's `backend/data/exam_simulator.db`, `-wal` and `-shm` are only **read as bytes** to make a file copy,
  never opened through SQLite (even `mode=ro` maps the `-shm`). The copy is made twice and the hashes compared; the
  original's hashes are taken before and after.
- Every SQLite connection, upgrade and recovery runs on a copy outside the repository (the session scratchpad).
- Output names no Domain or preparation: Domains are numbered, members are labelled by the place they had in the
  previous release's order.
- No database copy, log or personal record goes into git.

## Tasks

### Task 1: extend `scripts/upgrade_check.py` (spec §5.9 step 4)

Added to the existing check (which already compares rows, schema, integrity, orphans, the data steps' markers and the
served endpoints):
- **Order backfill:** each Domain's members in the previous release's order (`display_order`, then `name`) against the
  stored order after the upgrade, printed anonymously; membership unchanged; positions exactly 1..n; numbered by
  `created_at`, then `id`; the Domain list served in the stored order.
- **Ownership:** every row's `subject_id`, `learning_domain_id` and `enrolment_id`, by table and rowid, identical
  before and after the upgrade.
- **Delete previews:** every live Domain's `delete-preview` answers 200.
- **Moves and deletion, on the copy, last:** reverse each multi-member Domain's order; one member leaves (its position
  cleared, the others keep their order and a gap, as designed) and joins again (last: highest position + 1); then
  every Domain is deleted, its members become standalone with no position, and every other record keeps its owner
  (a deletion removes the Domain's pins and roadmap associations by design).

Acceptance: a control copy whose previous display order is reversed reports `CHANGED` and still passes (the change is
the approved rule); the learner's copy passes.

### Task 2: the real-data rehearsal (A to D)

Report: `docs/superpowers/reports/2026-12-19-domain-migration-rehearsal.md`.
- A: snapshot and baseline (schema, markers, membership, previous order, creation dates, counts, integrity).
- B: the upgrade, by `scripts/upgrade_check.py` (a real start of this release through its lifespan).
- C: recovery: a failed first start (the order step made to raise: the only injected part), the retry, then the
  documented Recovery steps; the previous release (`main` at `d9c235f`, extracted with `git archive`) started on the
  restored database and on an upgraded one; the no-backup cases.
- D: results and risks.

### Task 3: Phase 3 close-out

The Phase 3 report's historical sections marked as such, and every deferred finding classified (release blocker,
important technical risk, accepted minor, documentation-only).

## Decisions and deviations (2026-12-19)

- **No unit test for the script's new checks.** Importing `upgrade_check.py` rewrites `os.environ` and makes a temp
  folder at import, which would disturb the test suite's redirection. Verified instead by the control run above (a
  positive control for the order report) and by the learner's copy. Cost if wrong: a future edit to the script could
  break a check silently until the next rehearsal.
- **My first move check was stricter than the design.** It required 1..n after a member left; the approved behaviour
  keeps a gap (plan §6, `test_moving_leaves_a_gap_behind_and_appends_in_the_new_domain`). The check was corrected, not
  the app.
- **One Phase 3 minor fixed** (inside Phase 3's own dialog): Change order said "Your path, the switcher and the
  sidebar follow this order"; the sidebar lists no preparations. It now says "Your path and the switcher follow this
  order." Test first.
