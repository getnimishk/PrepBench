# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import declarative_base, sessionmaker
from app.core import schema_steps
from app.core.config import settings

engine = create_engine(
    settings.SQLALCHEMY_DATABASE_URI,
    connect_args={"check_same_thread": False},
    echo=False
)

# Enable foreign key constraints and WAL mode in SQLite for reliability & speed.
# busy_timeout makes a connection wait (up to 10s) and retry on a locked database
# instead of raising OperationalError immediately on any write contention.
def set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA busy_timeout=10000")
    cursor.close()


def register_sqlite_pragmas(target_engine) -> None:
    """
    Attach the SQLite pragma listener above to `target_engine`.

    Exposed as a function rather than a bare `@event.listens_for(engine, ...)`
    decorator because the listener binds to one specific Engine instance. The
    test suite builds its own isolated engine (tests/conftest.py), which meant
    it silently ran with foreign_keys=OFF -- so `ondelete="CASCADE"` never
    fired there. Bulk deletes that bypass the ORM (Query.delete()) left
    orphaned child rows behind in tests while behaving correctly in the real
    app, and SQLite's rowid reuse could then re-attach those orphans to a
    newly inserted parent. Any engine that talks to this schema must call
    this.
    """
    event.listens_for(target_engine, "connect")(set_sqlite_pragma)


register_sqlite_pragmas(engine)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

class MigrationFailedError(RuntimeError):
    """Raised at startup when the database is left partially upgraded."""


# Collected rather than raised at the point of failure, so that one broken
# step does not hide the state of the others: the operator gets the whole
# list in a single message instead of fixing them one restart at a time.
_migration_failures: list = []


def _log_migration_failure(step: str, exc: Exception) -> None:
    """
    Record a failed migration step and keep going.

    Continuing is deliberate -- the remaining steps are independent, and
    running them turns "the schema is broken somewhere" into a complete list.
    What must NOT happen is the application then serving requests against a
    half-upgraded database, which is how a schema problem reappears later as
    a baffling "no such column" a long way from its cause.
    _raise_if_migrations_failed() closes that gap at the end of the run.
    """
    # Imported lazily: logging_config configures handlers at import time, and
    # this module is imported early enough that a module-level import would
    # risk an import cycle through app.core.config.
    from app.core.logging_config import logger
    logger.error(f"Lightweight migration step '{step}' failed: {exc}")
    _migration_failures.append((step, exc))


def _raise_if_migrations_failed() -> None:
    """Refuse to start on a partially upgraded database.

    A migration that fails halfway leaves some columns present and others
    missing. Starting anyway means the first learner action hits the gap, and
    a product whose whole argument is that its numbers are trustworthy should
    not serve numbers it cannot compute.
    """
    if not _migration_failures:
        return
    steps = _migration_failures[:]
    _migration_failures.clear()
    detail = "; ".join(f"{step}: {exc}" for step, exc in steps)
    raise MigrationFailedError(
        f"{len(steps)} database migration step(s) failed, so the schema is only "
        f"partially upgraded and PrepBench will not start on it. To go back, follow the "
        f"Recovery steps in docs/wiki/Domains.md: stop PrepBench, move exam_simulator.db, "
        f"-wal and -shm aside, and copy to exam_simulator.db, from backups/ (the folder next "
        f"to it), the backup this upgrade took before its first start tried the migration. "
        f"Select the earliest backup from the current upgrade attempt named after this "
        f"upgrade's first data step: pre-, the step's name with hyphens for underscores, then "
        f"the UTC time, for example pre-domains-pins-v1-<UTC timestamp>.db for the upgrade to "
        f"Domains, or pre-domains-order-v1-<UTC timestamp>.db for the upgrade to Domain Home's "
        f"release. Do not select "
        f"a later backup with the same prefix merely because it is newer; a backup made by a "
        f"retry may contain partial changes from the failed start. Never use a backup named "
        f"after another step. If you can't identify that backup, stop and do not guess. Once "
        f"it is restored, start the release you had before this upgrade. If this upgrade took "
        f"no backup at all "
        f"(PrepBench takes one only when a Domains data step is still to run), there is "
        f"nothing of it to restore: restore nothing and read the Details. Details -- {detail}"
    )


def _migration_steps() -> list:
    """Every step of a start, in order: (name, what it runs on the connection).

    Built on each call, so a data step replaced in this module (a test, or the recovery
    rehearsal) is the one that runs.
    """
    return [
        *schema_steps.BEFORE_PINS,
        # §9.4 step 4, phase A's part: every pin copied into context_pack_pins. The backup was
        # taken before any of this (prepare_database, step 0). Each data step runs once, under
        # its marker.
        (DOMAINS_PINS_STEP, lambda conn: _domains_pins_v1(engine)),
        *schema_steps.BEFORE_ROADMAP_ENROLMENTS,
        # Phase B's part: roadmaps' owners become associations and enrolments, progress moves
        # onto them, learner sections become private, demonstrations keep their criterion.
        (DOMAINS_M3_STEP, lambda conn: _domains_m3_v1(engine)),
        *schema_steps.BEFORE_PLAN_SHEETS,
        # Plan sheets, which had no owner, each go to an enrolment.
        (DOMAINS_PLANS_STEP, lambda conn: _domains_plans_v1(engine)),
        *schema_steps.BEFORE_DOMAIN_ORDER,
        # Each Domain's members numbered 1..n.
        (DOMAINS_ORDER_STEP, lambda conn: _domains_order_v1(engine)),
        *schema_steps.AFTER_DATA_STEPS,
    ]


def apply_lightweight_migrations():
    """Bring an existing database up to the schema the models declare, and move its data once."""
    _migration_failures.clear()
    with engine.connect() as conn:
        for step, run in _migration_steps():
            try:
                run(conn)
            except Exception as exc:
                _log_migration_failure(step, exc)

    _raise_if_migrations_failed()


# ---- Domains: data steps that run once, and the backup taken before them ------------------
#
# docs/product/domains-architecture-spec-v1.md §9.3-§9.6. Each data step runs only while
# its row is absent from schema_migrations, inside one BEGIN IMMEDIATE transaction that
# verifies its counts and writes the row before committing. One step per phase, so each
# release's recovery restores the backup taken just before it (§9.3).

DOMAINS_PINS_STEP = "domains_pins_v1"
DOMAINS_M3_STEP = "domains_m3_v1"
DOMAINS_PLANS_STEP = "domains_plans_v1"
DOMAINS_ORDER_STEP = "domains_order_v1"
DOMAINS_DATA_STEPS = (DOMAINS_PINS_STEP, DOMAINS_M3_STEP, DOMAINS_PLANS_STEP, DOMAINS_ORDER_STEP)


class _StepPreconditionFailed(RuntimeError):
    """A data step found something it must not move, and moved nothing."""


def _domains_pins_v1(target_engine) -> None:
    """Copy every `subject_content_packs` pin into `context_pack_pins`, unchanged.

    Same subject, pack, version and attached_at; `origin = 'migrated'`. Nothing is
    upgraded, removed or guessed (§9.1). The old table stays, unread, for one release.
    """
    raw = target_engine.raw_connection()
    dbapi = getattr(raw, "driver_connection", None) or raw.connection
    previous_isolation = dbapi.isolation_level
    dbapi.isolation_level = None  # explicit BEGIN / COMMIT below
    try:
        cursor = dbapi.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        try:
            done = cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_PINS_STEP,)
            ).fetchone()
            # A database without preparations (a partial schema some tests build) has
            # no pins to move and no owner a pin could point at: nothing to do yet.
            has_subjects = cursor.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'subjects'"
            ).fetchone() is not None
            if done or not has_subjects:
                cursor.execute("ROLLBACK")
                return

            has_legacy = cursor.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'subject_content_packs'"
            ).fetchone() is not None
            pins_in = (
                cursor.execute("SELECT COUNT(*) FROM subject_content_packs").fetchone()[0]
                if has_legacy else 0
            )

            # The marker is what stops a second copy. A pin the app wrote here before
            # this step ran (only possible on a database built by create_all and
            # never started, as the test suite's is) is left as it is; a copy that
            # collides with one fails on the unique constraint and rolls back.
            if has_legacy:
                cursor.execute(
                    "INSERT INTO context_pack_pins "
                    "(subject_id, learning_domain_id, pack_id, pack_version, origin, attached_at) "
                    "SELECT subject_id, NULL, pack_id, pack_version, 'migrated', attached_at "
                    "FROM subject_content_packs ORDER BY id"
                )

            # Verify before commit: every pin arrived, each one exactly as it was.
            pins_out = cursor.execute(
                "SELECT COUNT(*) FROM context_pack_pins WHERE origin = 'migrated'"
            ).fetchone()[0]
            unmatched = cursor.execute(
                "SELECT COUNT(*) FROM subject_content_packs s WHERE NOT EXISTS ("
                "  SELECT 1 FROM context_pack_pins p WHERE p.subject_id = s.subject_id"
                "  AND p.learning_domain_id IS NULL AND p.pack_id = s.pack_id"
                "  AND p.pack_version = s.pack_version AND p.attached_at IS s.attached_at)"
            ).fetchone()[0] if has_legacy else 0
            broken = cursor.execute("PRAGMA foreign_key_check(context_pack_pins)").fetchall()
            if pins_out != pins_in or unmatched or broken:
                raise _StepPreconditionFailed(
                    f"{DOMAINS_PINS_STEP} did not verify: {pins_in} pin(s) in, {pins_out} out, "
                    f"{unmatched} changed, {len(broken)} foreign key problem(s). Nothing was changed."
                )

            import json
            from datetime import datetime, UTC

            cursor.execute(
                "INSERT INTO schema_migrations (name, applied_at, detail) VALUES (?, ?, ?)",
                (
                    DOMAINS_PINS_STEP,
                    datetime.now(UTC).replace(tzinfo=None).isoformat(sep=" "),
                    json.dumps({"pins_in": pins_in, "pins_out": pins_out}),
                ),
            )
            cursor.execute("COMMIT")
        except BaseException:
            cursor.execute("ROLLBACK")
            raise
    finally:
        dbapi.isolation_level = previous_isolation
        raw.close()


# Legacy progress that differs from a topic that was never opened. Only these topics get a
# topic_progress row: a missing row already means "not started, 0%" (§4.2).
_LEGACY_PROGRESS = (
    "(t.status <> 'NOT_STARTED' OR t.progress_percentage <> 0 OR t.started_at IS NOT NULL "
    "OR t.completed_at IS NOT NULL OR t.evidence_notes IS NOT NULL)"
)


def _m3_stranded_message(stranded) -> str:
    """Why the m3 step stopped, and the one backup that takes the learner back (Recovery in
    docs/wiki/Domains.md). Decidable from the files in backups/ alone: the pins backup if this
    attempt took one, else the m3 one; never another step's (222f0f7 minors)."""
    names = "; ".join(f"roadmap {rid} ({title!r})" for rid, title in stranded)
    several = len(stranded) > 1
    return (
        f"{DOMAINS_M3_STEP} stopped before changing anything: {names} {'have' if several else 'has'} progress, "
        f"demonstrations, reads or sections you wrote, but {'belong' if several else 'belongs'} to no preparation, so "
        f"there is no context to move them to. To link {'them' if several else 'it'}, go back to the previous release "
        "as the Recovery steps in docs/wiki/Domains.md say: stop PrepBench and restore to "
        "exam_simulator.db the first backup this upgrade took, from backups/ (the folder next to "
        "it). That is the earliest backup of the current upgrade attempt named "
        "pre-domains-pins-v1-<UTC timestamp>.db; if backups/ holds none of that name from this "
        "attempt, the earliest named pre-domains-m3-v1-<UTC timestamp>.db. Never a backup named "
        "after another step (pre-domains-order-v1 runs after this one), and never a later backup "
        "with the same prefix merely because it is newer: a backup made by a retry may contain "
        "partial changes from the failed start. If you can't identify that backup, stop and do "
        "not guess. Start the release you had before this upgrade, link "
        f"{'the roadmaps to their preparations' if several else 'the roadmap to its preparation'} there, "
        "then upgrade again."
    )


def _domains_m3_v1(target_engine) -> None:
    """M-3 (spec §9.4 step 4, sub-steps 2-8): a roadmap's owner becomes an association
    and an enrolment, and what the roadmap held for that owner moves onto the enrolment.

    In one BEGIN IMMEDIATE transaction, verified before commit, recorded by its marker:
      - each roadmap with a preparation: an association, and an enrolment (archived if
        the roadmap was archived) carrying its start date and weekly budget;
      - each of those roadmaps' topics whose progress isn't the default: a
        topic_progress row, the five values copied exactly;
      - learner-written sections on those roadmaps become private to the enrolment;
        a section marked read becomes a section_reads row;
      - topic_demonstrations is rebuilt (SQLite can't add a NOT NULL column or change
        a foreign key in place): each row gets its enrolment and the topic's current
        criterion, revision 1.

    Before any of it, progress, demonstrations, reads or learner sections on a roadmap
    with no preparation stop the step: they would have no context to go to, and
    nothing guesses one (§9.1). The legacy columns are left as they were.
    """
    raw = target_engine.raw_connection()
    dbapi = getattr(raw, "driver_connection", None) or raw.connection
    previous_isolation = dbapi.isolation_level
    dbapi.isolation_level = None  # explicit BEGIN / COMMIT below
    try:
        cursor = dbapi.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        try:
            tables = {row[0] for row in cursor.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            done = "schema_migrations" in tables and cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_M3_STEP,)
            ).fetchone()
            needed = {
                "subjects", "roadmaps", "roadmap_topics", "roadmap_associations", "roadmap_enrolments",
                "topic_progress", "section_reads", "topic_demonstrations", "topic_guide_sections",
                "schema_migrations",
            }
            # A partial schema (some tests build one) has nothing to move yet.
            if done or not needed <= tables:
                cursor.execute("ROLLBACK")
                return
            # Data steps run in order: while an earlier one is still to do (it failed
            # this start), this one waits, so a retry starts from where it stopped.
            if not cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_PINS_STEP,)
            ).fetchone():
                cursor.execute("ROLLBACK")
                return

            def count(sql: str, *args) -> int:
                return cursor.execute(sql, args).fetchone()[0]

            # ---- preconditions: nothing on a roadmap that has no owner to move it to
            stranded = cursor.execute(
                "SELECT r.id, r.title FROM roadmaps r WHERE r.subject_id IS NULL AND ("
                f"  EXISTS (SELECT 1 FROM roadmap_topics t WHERE t.roadmap_id = r.id AND {_LEGACY_PROGRESS})"
                "  OR EXISTS (SELECT 1 FROM topic_demonstrations d JOIN roadmap_topics t ON t.id = d.topic_id"
                "             WHERE t.roadmap_id = r.id)"
                "  OR EXISTS (SELECT 1 FROM topic_guide_sections g JOIN roadmap_topics t ON t.id = g.topic_id"
                "             WHERE t.roadmap_id = r.id AND (g.read_at IS NOT NULL OR g.source = 'learner'))"
                ") ORDER BY r.id"
            ).fetchall()
            if stranded:
                raise _StepPreconditionFailed(_m3_stranded_message(stranded))

            from datetime import datetime, UTC

            now = datetime.now(UTC).replace(tzinfo=None).isoformat(sep=" ")
            owned = count("SELECT COUNT(*) FROM roadmaps WHERE subject_id IS NOT NULL")
            owned_archived = count("SELECT COUNT(*) FROM roadmaps WHERE subject_id IS NOT NULL AND is_archived")
            legacy_progress = count(
                "SELECT COUNT(*) FROM roadmap_topics t JOIN roadmaps r ON r.id = t.roadmap_id "
                f"WHERE r.subject_id IS NOT NULL AND {_LEGACY_PROGRESS}"
            )
            learner_sections = count(
                "SELECT COUNT(*) FROM topic_guide_sections g JOIN roadmap_topics t ON t.id = g.topic_id "
                "JOIN roadmaps r ON r.id = t.roadmap_id WHERE r.subject_id IS NOT NULL AND g.source = 'learner'"
            )
            legacy_reads = count(
                "SELECT COUNT(*) FROM topic_guide_sections g JOIN roadmap_topics t ON t.id = g.topic_id "
                "JOIN roadmaps r ON r.id = t.roadmap_id WHERE r.subject_id IS NOT NULL AND g.read_at IS NOT NULL"
            )
            demonstrations_in = count("SELECT COUNT(*) FROM topic_demonstrations")
            status_before = cursor.execute(
                "SELECT t.roadmap_id, t.status, COUNT(*) FROM roadmap_topics t JOIN roadmaps r ON r.id = t.roadmap_id "
                "WHERE r.subject_id IS NOT NULL GROUP BY t.roadmap_id, t.status"
            ).fetchall()

            # ---- associations and enrolments
            cursor.execute(
                "INSERT INTO roadmap_associations (roadmap_id, subject_id, learning_domain_id, created_at) "
                "SELECT id, subject_id, NULL, COALESCE(created_at, ?) FROM roadmaps "
                "WHERE subject_id IS NOT NULL ORDER BY id",
                (now,),
            )
            cursor.execute(
                "INSERT INTO roadmap_enrolments (roadmap_id, subject_id, learning_domain_id, archived_at, "
                "start_date, weekly_hours_budget, created_at, updated_at) "
                "SELECT id, subject_id, NULL, CASE WHEN is_archived THEN ? ELSE NULL END, "
                "start_date, weekly_hours_budget, COALESCE(created_at, ?), ? FROM roadmaps "
                "WHERE subject_id IS NOT NULL ORDER BY id",
                (now, now, now),
            )

            # ---- progress, exactly as the topic held it
            cursor.execute(
                "INSERT INTO topic_progress (enrolment_id, topic_id, status, progress_percentage, started_at, "
                "completed_at, evidence_notes, updated_at) "
                "SELECT e.id, t.id, t.status, t.progress_percentage, t.started_at, t.completed_at, "
                "t.evidence_notes, COALESCE(t.updated_at, ?) "
                "FROM roadmap_topics t JOIN roadmap_enrolments e ON e.roadmap_id = t.roadmap_id "
                f"WHERE {_LEGACY_PROGRESS} ORDER BY t.id",
                (now,),
            )

            # ---- sections: learner-written ones become private; reads become rows
            cursor.execute(
                "UPDATE topic_guide_sections SET enrolment_id = ("
                "  SELECT e.id FROM roadmap_topics t JOIN roadmap_enrolments e ON e.roadmap_id = t.roadmap_id"
                "  WHERE t.id = topic_guide_sections.topic_id"
                ") WHERE source = 'learner' AND topic_id IN ("
                "  SELECT t.id FROM roadmap_topics t JOIN roadmap_enrolments e ON e.roadmap_id = t.roadmap_id)"
            )
            cursor.execute(
                "INSERT INTO section_reads (enrolment_id, section_id, read_at) "
                "SELECT e.id, g.id, g.read_at FROM topic_guide_sections g "
                "JOIN roadmap_topics t ON t.id = g.topic_id JOIN roadmap_enrolments e ON e.roadmap_id = t.roadmap_id "
                "WHERE g.read_at IS NOT NULL ORDER BY g.id"
            )

            # ---- demonstrations: rebuilt into the new shape (a fresh install already has it)
            demo_columns = {row[1] for row in cursor.execute("PRAGMA table_info(topic_demonstrations)")}
            if "enrolment_id" not in demo_columns:
                from sqlalchemy.dialects import sqlite as sqlite_dialect
                from sqlalchemy.schema import CreateIndex, CreateTable

                from app.models.roadmap import TopicDemonstration

                table = TopicDemonstration.__table__
                dialect = sqlite_dialect.dialect()
                create = str(CreateTable(table).compile(dialect=dialect)).strip()
                cursor.execute(create.replace(
                    "CREATE TABLE topic_demonstrations ", "CREATE TABLE topic_demonstrations_m3 ", 1,
                ))
                cursor.execute(
                    "INSERT INTO topic_demonstrations_m3 (id, enrolment_id, topic_id, response_text, self_grade, "
                    "criterion_text, criterion_revision, repetition, interval_days, ease_factor, "
                    "next_recheck_at, created_at) "
                    "SELECT d.id, e.id, d.topic_id, d.response_text, d.self_grade, COALESCE(t.success_criteria, ''), "
                    "1, d.repetition, d.interval_days, d.ease_factor, d.next_recheck_at, d.created_at "
                    "FROM topic_demonstrations d JOIN roadmap_topics t ON t.id = d.topic_id "
                    "JOIN roadmap_enrolments e ON e.roadmap_id = t.roadmap_id ORDER BY d.id"
                )
                cursor.execute("DROP TABLE topic_demonstrations")
                cursor.execute("ALTER TABLE topic_demonstrations_m3 RENAME TO topic_demonstrations")
                for index in table.indexes:
                    cursor.execute(str(CreateIndex(index, if_not_exists=True).compile(dialect=dialect)))

            # ---- verify before commit
            problems = []

            def expect(label: str, got: int, want: int) -> None:
                if got != want:
                    problems.append(f"{label}: {got}, expected {want}")

            associations = count("SELECT COUNT(*) FROM roadmap_associations")
            enrolments = count("SELECT COUNT(*) FROM roadmap_enrolments")
            archived = count("SELECT COUNT(*) FROM roadmap_enrolments WHERE archived_at IS NOT NULL")
            progress_rows = count("SELECT COUNT(*) FROM topic_progress")
            private = count("SELECT COUNT(*) FROM topic_guide_sections WHERE enrolment_id IS NOT NULL")
            reads = count("SELECT COUNT(*) FROM section_reads")
            demonstrations_out = count("SELECT COUNT(*) FROM topic_demonstrations")
            expect("associations", associations, owned)
            expect("enrolments", enrolments, owned)
            expect("archived enrolments", archived, owned_archived)
            expect("topic_progress rows", progress_rows, legacy_progress)
            expect("private sections", private, learner_sections)
            expect("section reads", reads, legacy_reads)
            expect("demonstrations", demonstrations_out, demonstrations_in)
            expect("schedules changed", count(
                "SELECT COUNT(*) FROM roadmap_enrolments e JOIN roadmaps r ON r.id = e.roadmap_id "
                "WHERE e.subject_id IS NOT r.subject_id OR e.start_date IS NOT r.start_date "
                "OR e.weekly_hours_budget IS NOT r.weekly_hours_budget"
            ), 0)
            expect("progress changed", count(
                "SELECT COUNT(*) FROM topic_progress p JOIN roadmap_topics t ON t.id = p.topic_id "
                "JOIN roadmap_enrolments e ON e.id = p.enrolment_id "
                "WHERE e.roadmap_id <> t.roadmap_id OR p.status IS NOT t.status "
                "OR p.progress_percentage IS NOT t.progress_percentage OR p.started_at IS NOT t.started_at "
                "OR p.completed_at IS NOT t.completed_at OR p.evidence_notes IS NOT t.evidence_notes"
            ), 0)
            expect("demonstrations on the wrong enrolment", count(
                "SELECT COUNT(*) FROM topic_demonstrations d JOIN roadmap_topics t ON t.id = d.topic_id "
                "JOIN roadmap_enrolments e ON e.id = d.enrolment_id WHERE e.roadmap_id <> t.roadmap_id"
            ), 0)
            status_after = cursor.execute(
                "SELECT t.roadmap_id, COALESCE(p.status, 'NOT_STARTED'), COUNT(*) FROM roadmap_topics t "
                "JOIN roadmap_enrolments e ON e.roadmap_id = t.roadmap_id "
                "LEFT JOIN topic_progress p ON p.enrolment_id = e.id AND p.topic_id = t.id "
                "GROUP BY t.roadmap_id, COALESCE(p.status, 'NOT_STARTED')"
            ).fetchall()
            if sorted(status_before) != sorted(status_after):
                problems.append(f"status counts per roadmap changed: {sorted(status_before)} -> {sorted(status_after)}")
            for checked in ("roadmap_associations", "roadmap_enrolments", "topic_progress", "section_reads",
                            "topic_demonstrations", "topic_guide_sections"):
                broken = cursor.execute(f"PRAGMA foreign_key_check({checked})").fetchall()
                if broken:
                    problems.append(f"{len(broken)} foreign key problem(s) in {checked}")
            if problems:
                raise _StepPreconditionFailed(
                    f"{DOMAINS_M3_STEP} did not verify, so nothing was changed: " + "; ".join(problems)
                )

            import json

            cursor.execute(
                "INSERT INTO schema_migrations (name, applied_at, detail) VALUES (?, ?, ?)",
                (
                    DOMAINS_M3_STEP,
                    now,
                    json.dumps({
                        "associations": associations,
                        "enrolments": enrolments,
                        "archived_enrolments": archived,
                        "topic_progress": progress_rows,
                        "private_sections": private,
                        "section_reads": reads,
                        "demonstrations": demonstrations_out,
                    }),
                ),
            )
            cursor.execute("COMMIT")
        except BaseException:
            cursor.execute("ROLLBACK")
            raise
    finally:
        dbapi.isolation_level = previous_isolation
        raw.close()


def _domains_plans_v1(target_engine) -> None:
    """Plan sheets become per enrolment (spec §4.3, decision 18; phase B part 2).

    Before Domains a plan sheet (a roadmap's extra sheet with planning columns) had no
    owner. Its hours, status and dates are one context's, so each now belongs to an
    enrolment. In one BEGIN IMMEDIATE transaction, verified before commit, recorded by
    its marker, for each plan sheet with no enrolment:
      - the roadmap has enrolments: the sheet goes to the first (active before
        archived, then oldest), and each other enrolment gets its own copy, so no
        context loses the plan it could see;
      - it has none: no context could own it, so it becomes a reference sheet, kept
        and shared, and the learner can make it a plan again from a preparation.
    Nothing is deleted. Waits for the M-3 step, which makes the enrolments.
    """
    raw = target_engine.raw_connection()
    dbapi = getattr(raw, "driver_connection", None) or raw.connection
    previous_isolation = dbapi.isolation_level
    dbapi.isolation_level = None  # explicit BEGIN / COMMIT below
    try:
        cursor = dbapi.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        try:
            tables = {row[0] for row in cursor.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            if not {"roadmap_resources", "roadmap_enrolments", "schema_migrations"} <= tables:
                cursor.execute("ROLLBACK")
                return
            columns = {row[1] for row in cursor.execute("PRAGMA table_info(roadmap_resources)")}
            done = cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_PLANS_STEP,)
            ).fetchone()
            m3_done = cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_M3_STEP,)
            ).fetchone()
            if done or not m3_done or "enrolment_id" not in columns:
                cursor.execute("ROLLBACK")
                return

            from datetime import datetime, UTC

            sheets_before = cursor.execute("SELECT COUNT(*) FROM roadmap_resources").fetchone()[0]
            orphans = cursor.execute(
                "SELECT id, roadmap_id, title, order_index, columns, rows, created_at FROM roadmap_resources "
                "WHERE purpose = 'plan' AND enrolment_id IS NULL ORDER BY id"
            ).fetchall()
            assigned = copies = to_reference = 0
            for sheet_id, roadmap_id, title, order_index, cols, rows, created_at in orphans:
                enrolments = [eid for (eid,) in cursor.execute(
                    "SELECT id FROM roadmap_enrolments WHERE roadmap_id = ? "
                    "ORDER BY archived_at IS NOT NULL, id", (roadmap_id,)
                )]
                if not enrolments:
                    cursor.execute("UPDATE roadmap_resources SET purpose = 'reference' WHERE id = ?", (sheet_id,))
                    to_reference += 1
                    continue
                cursor.execute("UPDATE roadmap_resources SET enrolment_id = ? WHERE id = ?", (enrolments[0], sheet_id))
                assigned += 1
                for eid in enrolments[1:]:
                    cursor.execute(
                        "INSERT INTO roadmap_resources "
                        "(roadmap_id, title, order_index, columns, rows, purpose, enrolment_id, created_at) "
                        "VALUES (?, ?, ?, ?, ?, 'plan', ?, ?)",
                        (roadmap_id, title, order_index, cols, rows, eid, created_at),
                    )
                    copies += 1

            problems = []
            left = cursor.execute(
                "SELECT COUNT(*) FROM roadmap_resources WHERE (purpose = 'plan') <> (enrolment_id IS NOT NULL)"
            ).fetchone()[0]
            if left:
                problems.append(f"{left} sheet(s) still with a plan/owner mismatch")
            sheets_after = cursor.execute("SELECT COUNT(*) FROM roadmap_resources").fetchone()[0]
            if sheets_after != sheets_before + copies:
                problems.append(f"sheets {sheets_before} + {copies} copies != {sheets_after}")
            broken = cursor.execute("PRAGMA foreign_key_check(roadmap_resources)").fetchall()
            if broken:
                problems.append(f"{len(broken)} foreign key problem(s) in roadmap_resources")
            if problems:
                raise _StepPreconditionFailed(
                    f"{DOMAINS_PLANS_STEP} did not verify, so nothing was changed: " + "; ".join(problems)
                )

            import json

            cursor.execute(
                "INSERT INTO schema_migrations (name, applied_at, detail) VALUES (?, ?, ?)",
                (
                    DOMAINS_PLANS_STEP,
                    datetime.now(UTC).replace(tzinfo=None).isoformat(sep=" "),
                    json.dumps({
                        "plan_sheets_assigned": assigned,
                        "plan_sheet_copies": copies,
                        "plan_sheets_made_reference": to_reference,
                    }),
                ),
            )
            cursor.execute("COMMIT")
        except BaseException:
            cursor.execute("ROLLBACK")
            raise
    finally:
        dbapi.isolation_level = previous_isolation
        raw.close()


def _verify_domain_order(cursor) -> list:
    """What is wrong with the positions, if anything: every member numbered, each
    Domain exactly 1..n, and no position without a Domain."""
    problems = []
    unnumbered = cursor.execute(
        "SELECT COUNT(*) FROM subjects WHERE learning_domain_id IS NOT NULL AND learning_domain_position IS NULL"
    ).fetchone()[0]
    if unnumbered:
        problems.append(f"{unnumbered} member(s) without a position")
    stray = cursor.execute(
        "SELECT COUNT(*) FROM subjects WHERE learning_domain_id IS NULL AND learning_domain_position IS NOT NULL"
    ).fetchone()[0]
    if stray:
        problems.append(f"{stray} preparation(s) with a position and no Domain")
    for domain_id, count, low, high, distinct in cursor.execute(
        "SELECT learning_domain_id, COUNT(*), MIN(learning_domain_position), MAX(learning_domain_position), "
        "COUNT(DISTINCT learning_domain_position) FROM subjects WHERE learning_domain_id IS NOT NULL "
        "GROUP BY learning_domain_id"
    ).fetchall():
        if (low, high, distinct) != (1, count, count):
            problems.append(f"Domain {domain_id}'s positions are not 1..{count}")
    return problems


def _domains_order_v1(target_engine) -> None:
    """Number each Domain's members 1..n (Domain navigation Phase 3, plan §5.1).

    Before this release a Domain listed its members by display order and name. Now
    the learner's order is stored. In one BEGIN IMMEDIATE transaction, verified before
    commit, recorded by its marker: within each Domain, positions 1..n by `created_at`
    (NULLs first, SQLite's ascending order), then `id`; no position for a preparation
    with no Domain. Nothing else changes. Waits for the plan-sheet step, so the data
    steps run in order.
    """
    raw = target_engine.raw_connection()
    dbapi = getattr(raw, "driver_connection", None) or raw.connection
    previous_isolation = dbapi.isolation_level
    dbapi.isolation_level = None  # explicit BEGIN / COMMIT below
    try:
        cursor = dbapi.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        try:
            tables = {row[0] for row in cursor.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            if not {"subjects", "schema_migrations"} <= tables:
                cursor.execute("ROLLBACK")
                return
            columns = {row[1] for row in cursor.execute("PRAGMA table_info(subjects)")}
            done = cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_ORDER_STEP,)
            ).fetchone()
            plans_done = cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_PLANS_STEP,)
            ).fetchone()
            if done or not plans_done or "learning_domain_position" not in columns:
                cursor.execute("ROLLBACK")
                return

            from datetime import datetime, UTC
            import json

            cursor.execute("UPDATE subjects SET learning_domain_position = NULL WHERE learning_domain_id IS NULL")
            members = cursor.execute(
                "SELECT id, learning_domain_id FROM subjects WHERE learning_domain_id IS NOT NULL "
                "ORDER BY learning_domain_id, created_at, id"
            ).fetchall()
            next_position: dict = {}
            for subject_id, domain_id in members:
                next_position[domain_id] = next_position.get(domain_id, 0) + 1
                cursor.execute(
                    "UPDATE subjects SET learning_domain_position = ? WHERE id = ?",
                    (next_position[domain_id], subject_id),
                )

            problems = _verify_domain_order(cursor)
            if problems:
                raise _StepPreconditionFailed(
                    f"{DOMAINS_ORDER_STEP} did not verify, so nothing was changed: " + "; ".join(problems)
                )

            cursor.execute(
                "INSERT INTO schema_migrations (name, applied_at, detail) VALUES (?, ?, ?)",
                (
                    DOMAINS_ORDER_STEP,
                    datetime.now(UTC).replace(tzinfo=None).isoformat(sep=" "),
                    json.dumps({"domains": len(next_position), "positioned": len(members)}),
                ),
            )
            cursor.execute("COMMIT")
        except BaseException:
            cursor.execute("ROLLBACK")
            raise
    finally:
        dbapi.isolation_level = previous_isolation
        raw.close()


def pending_data_steps(target_engine) -> list:
    """The Domains data steps an existing install has still to run, in order.

    A fresh database (no file yet, or no `subjects` table) has none: there is
    nothing in it to move or to back up.
    """
    from app.core.sqlite_backup import sqlite_file_path

    path = sqlite_file_path(target_engine)
    if path is None or not path.exists():
        return []
    with target_engine.connect() as conn:
        tables = {row[0] for row in conn.execute(
            text("SELECT name FROM sqlite_master WHERE type = 'table'")
        ).fetchall()}
        if "subjects" not in tables:
            return []
        applied = set()
        if "schema_migrations" in tables:
            applied = {row[0] for row in conn.execute(text("SELECT name FROM schema_migrations")).fetchall()}
    return [step for step in DOMAINS_DATA_STEPS if step not in applied]


def backup_before_data_steps(target_engine=None):
    """§9.4 step 0: back up an existing install before any schema change, when a
    Domains data step has still to run. Returns the backup's path, or None.

    Written to `backups/` next to the database file in use, never a hard-coded
    path, so tests and the upgrade rehearsal write into their own temporary
    folders (CLAUDE.md rule 1). Named after the first pending step: recovery from an
    upgrade restores the first backup named after that upgrade's first data step in
    the current attempt, taken before anything changed; never a later retry's (a
    failed or interrupted start's changes stay: a failed step is logged and the
    remaining steps still run before startup refuses) nor another step's; if that
    backup can't be identified, stop rather than guess (§9.6, docs/wiki/Domains.md).
    If the backup can't
    be written, startup stops here, before any table, column, trigger or row has
    changed, and no partial file is left.
    """
    from datetime import datetime, UTC

    from app.core.logging_config import logger
    from app.core.sqlite_backup import backup_raw_connection, sqlite_file_path

    target_engine = target_engine if target_engine is not None else engine
    pending = pending_data_steps(target_engine)
    if not pending:
        return None
    path = sqlite_file_path(target_engine)
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
    destination = path.parent / "backups" / f"pre-{pending[0].replace('_', '-')}-{stamp}.db"
    try:
        destination.parent.mkdir(parents=True, exist_ok=True)
        raw = target_engine.raw_connection()
        try:
            backup_raw_connection(raw, destination)
        finally:
            raw.close()
    except Exception as exc:
        raise MigrationFailedError(
            f"PrepBench could not back up the database before upgrading it, so it "
            f"changed nothing and will not start. The backup was to be written to "
            f"{destination}. Free some disk space or fix the folder's permissions, then "
            f"start again. Details -- {exc}"
        ) from exc
    logger.info(f"Backed up the database to {destination} before the {pending[0]} upgrade.")
    return destination


def prepare_database() -> None:
    """Everything a start does to the database, in the order §9.4 requires:

    0. back up an existing install that has a Domains data step still to run;
    1. create_all (new tables);
    2-5. apply_lightweight_migrations (columns, triggers, data steps, indexes).

    The backup comes first so that a failed backup really leaves nothing changed.
    """
    import app.models  # noqa: F401 -- every table registered before create_all

    backup_before_data_steps(engine)
    Base.metadata.create_all(bind=engine)
    apply_lightweight_migrations()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
