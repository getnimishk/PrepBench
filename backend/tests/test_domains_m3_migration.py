# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Domains phase B: the M-3 upgrade of an existing install (spec v1.0 §9.4 step 4, §10.3).

The database each test upgrades is `fixtures/schema_post_domains_a.sql`: the schema of a
real install at main @ 726cedd (phase A merged), dumped from sqlite_master, with its
pins step already marked done. Each test builds its own file in a temporary folder and
points the module engine at it: nothing here touches the suite's shared test database,
let alone the learner's.

What the step must guarantee:
  - a roadmap's preparation becomes an association and an enrolment (archived if the
    roadmap was), carrying its schedule;
  - every topic's non-default progress is copied exactly, once, onto that enrolment;
  - learner sections become private to it, a read becomes a section_reads row;
  - demonstrations are rebuilt with their enrolment and the criterion as it reads;
  - the legacy columns are left as they were;
  - all of it in one transaction, verified first, under a marker, or none of it;
  - work on a roadmap with no preparation stops the step, naming the roadmap.
"""
import sqlite3
from pathlib import Path

import pytest
from sqlalchemy import create_engine

from app.core.database import register_sqlite_pragmas

FIXTURE = Path(__file__).parent / "fixtures" / "schema_post_domains_a.sql"

# (id, title, subject_id, start_date, weekly_hours_budget, is_archived)
ROADMAPS = [
    (1, "ADF roadmap", 6, "2026-10-01", 6.0, 0),
    (2, "Old Kafka plan", 7, None, 3.0, 1),
    (3, "Loose", None, None, None, 0),
]
# (id, roadmap_id, phase_id, title, success_criteria, status, progress, started_at, completed_at, notes)
TOPICS = [
    (1, 1, 1, "Pipelines", "Explain a pipeline.", "IN_PROGRESS", 40, "2026-10-02 09:00:00.000000", None, "A note"),
    (2, 1, 1, "Triggers", "Explain it.", "COMPLETED", 100, "2026-10-03 09:00:00.000000",
     "2026-10-04 09:00:00.000000", None),
    (3, 1, 1, "Not begun", None, "NOT_STARTED", 0, None, None, None),
    (4, 1, 1, "Known already", None, "SKIPPED", 0, None, None, None),
    (5, 1, 1, "Notes only", None, "NOT_STARTED", 0, None, None, "Thinking about it"),
    (6, 2, 2, "Partitions", None, "IN_PROGRESS", 10, "2026-09-01 09:00:00.000000", None, None),
    (7, 3, 3, "Loose topic", None, "NOT_STARTED", 0, None, None, None),
]
# (id, topic_id, title, source, read_at)
SECTIONS = [
    (1, 1, "My pipeline notes", "learner", "2026-10-05 09:00:00.000000"),
    (2, 1, "AI draft", "ai", None),
    (3, 6, "My partition notes", "learner", None),
    (4, 7, "Loose AI draft", "ai", None),
    (5, 1, "Course lesson", "course", "2026-10-06 09:00:00.000000"),
]
DEMONSTRATION = (1, 2, "Triggers start pipelines on a schedule or an event.", "yes")

PROGRESS_COLUMNS = "status, progress_percentage, started_at, completed_at, evidence_notes"


def _build(path: Path) -> None:
    raw = sqlite3.connect(path)
    raw.executescript(FIXTURE.read_text(encoding="utf-8"))
    raw.execute("PRAGMA journal_mode=WAL")
    for sid, name in ((2, "Databricks Data Platform"), (6, "Azure Data Factory"), (7, "Kafka")):
        raw.execute(
            "INSERT INTO subjects (id, name, slug, kind, display_order, is_archived) VALUES (?, ?, ?, 'SKILL', 100, 0)",
            (sid, name, name.lower().replace(" ", "-")),
        )
    raw.execute("INSERT INTO schema_migrations (name, applied_at, detail) "
                "VALUES ('domains_pins_v1', '2026-12-08 09:00:00', '{\"pins_in\": 0, \"pins_out\": 0}')")
    for rid, title, sid, start, weekly, archived in ROADMAPS:
        raw.execute(
            "INSERT INTO roadmaps (id, title, subject_id, start_date, weekly_hours_budget, is_archived, "
            "created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, '2026-09-01', '2026-09-01')",
            (rid, title, sid, start, weekly, archived),
        )
        raw.execute("INSERT INTO roadmap_phases (id, roadmap_id, name, order_index) VALUES (?, ?, 'Phase', 0)",
                    (rid, rid))
    for tid, rid, phase, title, criterion, status, pct, started, completed, notes in TOPICS:
        raw.execute(
            "INSERT INTO roadmap_topics (id, roadmap_id, phase_id, order_index, title, success_criteria, status, "
            "progress_percentage, started_at, completed_at, evidence_notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (tid, rid, phase, tid, title, criterion, status, pct, started, completed, notes),
        )
    for sid_, tid, title, source, read_at in SECTIONS:
        raw.execute(
            "INSERT INTO topic_guide_sections (id, topic_id, order_index, title, body, source, read_at, created_at, "
            "updated_at) VALUES (?, ?, ?, ?, 'Body', ?, ?, '2026-10-01', '2026-10-01')",
            (sid_, tid, sid_, title, source, read_at),
        )
    did, tid, text, grade = DEMONSTRATION
    raw.execute(
        "INSERT INTO topic_demonstrations (id, topic_id, response_text, self_grade, repetition, interval_days, "
        "ease_factor, next_recheck_at, created_at) VALUES (?, ?, ?, ?, 1, 1, 2.5, '2026-10-05', '2026-10-04')",
        (did, tid, text, grade),
    )
    raw.commit()
    raw.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    raw.close()


@pytest.fixture
def install(tmp_path, monkeypatch):
    """An existing install at the phase A release, with the module engine on it."""
    path = tmp_path / "data" / "exam_simulator.db"
    path.parent.mkdir()
    _build(path)
    engine = create_engine(f"sqlite:///{path.as_posix()}", connect_args={"check_same_thread": False})
    register_sqlite_pragmas(engine)

    import app.core.database as database_module

    monkeypatch.setattr(database_module, "engine", engine)
    yield path
    engine.dispose()


def _prepare():
    from app.core.database import prepare_database

    prepare_database()


def _dispose():
    import app.core.database as database_module

    database_module.engine.dispose()


def _rows(path: Path, sql: str, *args):
    con = sqlite3.connect(path)
    try:
        return con.execute(sql, args).fetchall()
    finally:
        con.close()


def _columns(path: Path, table: str) -> set:
    return {row[1] for row in _rows(path, f"PRAGMA table_info('{table}')")}


def _legacy(path: Path):
    """Every row the step must leave as it was, in the old tables' own columns."""
    return (
        _rows(path, "SELECT id, title, subject_id, start_date, weekly_hours_budget, is_archived FROM roadmaps ORDER BY id"),
        _rows(path, f"SELECT id, title, success_criteria, {PROGRESS_COLUMNS} FROM roadmap_topics ORDER BY id"),
        _rows(path, "SELECT id, topic_id, title, source, read_at FROM topic_guide_sections ORDER BY id"),
        _rows(path, "SELECT id, topic_id, response_text, self_grade, repetition, interval_days, ease_factor, "
                    "next_recheck_at, created_at FROM topic_demonstrations ORDER BY id"),
    )


def _enrolment(path: Path, roadmap_id: int) -> int:
    return _rows(path, "SELECT id FROM roadmap_enrolments WHERE roadmap_id = ?", roadmap_id)[0][0]


# ---- the result ----------------------------------------------------------------------------------


def test_each_owned_roadmap_becomes_an_association_and_an_enrolment_with_its_schedule(install):
    _prepare()
    _dispose()
    assert _rows(install, "SELECT roadmap_id, subject_id, learning_domain_id FROM roadmap_associations "
                          "ORDER BY roadmap_id") == [(1, 6, None), (2, 7, None)]
    enrolments = _rows(install, "SELECT roadmap_id, subject_id, learning_domain_id, archived_at IS NOT NULL, "
                                "start_date, weekly_hours_budget FROM roadmap_enrolments ORDER BY roadmap_id")
    assert enrolments == [(1, 6, None, 0, "2026-10-01", 6.0), (2, 7, None, 1, None, 3.0)]
    # The roadmap with no preparation stays a definition only.
    assert _rows(install, "SELECT COUNT(*) FROM roadmap_associations WHERE roadmap_id = 3") == [(0,)]


def test_non_default_progress_is_copied_exactly_onto_the_enrolment(install):
    _prepare()
    _dispose()
    copied = _rows(install, f"SELECT enrolment_id, topic_id, {PROGRESS_COLUMNS} FROM topic_progress ORDER BY topic_id")
    first, second = _enrolment(install, 1), _enrolment(install, 2)
    assert copied == [
        (first, 1, "IN_PROGRESS", 40, "2026-10-02 09:00:00.000000", None, "A note"),
        (first, 2, "COMPLETED", 100, "2026-10-03 09:00:00.000000", "2026-10-04 09:00:00.000000", None),
        (first, 4, "SKIPPED", 0, None, None, None),
        (first, 5, "NOT_STARTED", 0, None, None, "Thinking about it"),
        (second, 6, "IN_PROGRESS", 10, "2026-09-01 09:00:00.000000", None, None),
    ]  # topic 3 is at the default: no row, read as not started


def test_learner_sections_become_private_and_reads_become_rows(install):
    _prepare()
    _dispose()
    first, second = _enrolment(install, 1), _enrolment(install, 2)
    assert _rows(install, "SELECT id, enrolment_id FROM topic_guide_sections ORDER BY id") == [
        (1, first), (2, None), (3, second), (4, None), (5, None),
    ]
    assert _rows(install, "SELECT enrolment_id, section_id, read_at FROM section_reads ORDER BY section_id") == [
        (first, 1, "2026-10-05 09:00:00.000000"), (first, 5, "2026-10-06 09:00:00.000000"),
    ]


def test_demonstrations_are_rebuilt_with_their_enrolment_and_criterion(install):
    _prepare()
    _dispose()
    assert {"enrolment_id", "criterion_text", "criterion_revision"} <= _columns(install, "topic_demonstrations")
    assert _rows(install, "SELECT id, enrolment_id, topic_id, response_text, self_grade, criterion_text, "
                          "criterion_revision, repetition FROM topic_demonstrations") == [
        (1, _enrolment(install, 1), 2, DEMONSTRATION[2], "yes", "Explain it.", 1, 1),
    ]
    # The rebuilt table is the model's: enrolment required, topic and enrolment RESTRICT, indexes back.
    keys = {(row[2], row[3], row[6]) for row in _rows(install, "PRAGMA foreign_key_list('topic_demonstrations')")}
    assert keys == {("roadmap_enrolments", "enrolment_id", "RESTRICT"), ("roadmap_topics", "topic_id", "RESTRICT")}
    notnull = {row[1]: row[3] for row in _rows(install, "PRAGMA table_info('topic_demonstrations')")}
    assert notnull["enrolment_id"] == 1 and notnull["criterion_text"] == 1
    indexes = {row[1] for row in _rows(install, "PRAGMA index_list('topic_demonstrations')")}
    assert {"ix_topic_demonstrations_topic_id", "ix_topic_demonstrations_enrolment_id"} <= indexes
    assert _rows(install, "SELECT name FROM sqlite_master WHERE name = 'topic_demonstrations_m3'") == []


def test_the_legacy_columns_are_left_as_they_were_and_the_marker_holds_the_counts(install):
    before = _legacy(install)
    _prepare()
    _dispose()
    assert _legacy(install) == before
    assert _rows(install, "SELECT detail FROM schema_migrations WHERE name = 'domains_m3_v1'") == [(
        '{"associations": 2, "enrolments": 2, "archived_enrolments": 1, "topic_progress": 5, '
        '"private_sections": 2, "section_reads": 2, "demonstrations": 1}',
    )]


def test_the_app_reads_the_migrated_progress(install):
    from sqlalchemy.orm import sessionmaker

    import app.core.database as database_module
    from app.services.context_resolver import ContextRef
    from app.services.roadmap_service import RoadmapService

    _prepare()
    db = sessionmaker(bind=database_module.engine)()
    try:
        detail = RoadmapService(db).get_detail(1, ContextRef.track(6))
        by_id = {t.id: t for p in detail.phases for t in p.topics}
        assert (by_id[1].status.value, by_id[1].progress_percentage, by_id[1].evidence_notes) == (
            "in_progress", 40, "A note")
        assert by_id[3].status.value == "not_started"
        assert detail.weekly_hours_budget == 6.0 and detail.status_here == "active"
        # Another preparation sees the definition, with none of ADF's progress.
        other = RoadmapService(db).get_detail(1, ContextRef.track(2))
        assert all(t.status.value == "not_started" for p in other.phases for t in p.topics)
        archived = [s for s in RoadmapService(db).list_roadmaps(ContextRef.track(7), include_archived=True)
                    if s.id == 2]
        assert archived[0].status_here == "archived"
    finally:
        db.close()
        _dispose()


# ---- once, and backed up first ------------------------------------------------------------------


def test_it_is_backed_up_first_under_the_steps_name(install):
    _prepare()
    _dispose()
    backups = list((install.parent / "backups").glob("*.db"))
    assert [b.name.startswith("pre-domains-m3-v1-") for b in backups] == [True]
    # Taken before any phase B change: no enrolment table, no new column.
    assert _rows(backups[0], "SELECT name FROM sqlite_master WHERE name = 'roadmap_enrolments'") == []
    assert "enrolment_id" not in _columns(backups[0], "topic_guide_sections")
    assert "criterion_revision" not in _columns(backups[0], "roadmap_topics")


def test_a_second_start_changes_nothing_and_takes_no_second_backup(install):
    _prepare()
    _dispose()
    tables = ("roadmap_associations", "roadmap_enrolments", "topic_progress", "section_reads",
              "topic_demonstrations", "topic_guide_sections", "schema_migrations")
    once = [_rows(install, f"SELECT * FROM {t} ORDER BY 1") for t in tables]
    _prepare()
    _dispose()
    assert [_rows(install, f"SELECT * FROM {t} ORDER BY 1") for t in tables] == once
    assert len(list((install.parent / "backups").glob("*.db"))) == 1


# ---- all or nothing -----------------------------------------------------------------------------


class _Cursor:
    """A cursor that fails the first statement starting with `prefix`."""

    def __init__(self, cursor, prefix):
        self._cursor, self._prefix = cursor, prefix

    def execute(self, sql, *args):
        if sql.lstrip().startswith(self._prefix):
            raise sqlite3.OperationalError(f"injected failure at {self._prefix!r}")
        return self._cursor.execute(sql, *args)

    def __getattr__(self, name):
        return getattr(self._cursor, name)


class _Connection:
    def __init__(self, connection, prefix):
        object.__setattr__(self, "_connection", connection)
        object.__setattr__(self, "_prefix", prefix)

    def cursor(self):
        return _Cursor(self._connection.cursor(), self._prefix)

    def __getattr__(self, name):
        return getattr(self._connection, name)

    def __setattr__(self, name, value):
        setattr(self._connection, name, value)


class _Raw:
    def __init__(self, raw, prefix):
        self._raw, self._prefix = raw, prefix

    @property
    def driver_connection(self):
        return _Connection(self._raw.driver_connection, self._prefix)

    def __getattr__(self, name):
        return getattr(self._raw, name)


SUB_STEPS = [
    "INSERT INTO roadmap_associations",
    "INSERT INTO roadmap_enrolments",
    "INSERT INTO topic_progress",
    "UPDATE topic_guide_sections",
    "INSERT INTO section_reads",
    "INSERT INTO topic_demonstrations_m3",
    "DROP TABLE topic_demonstrations",
    "ALTER TABLE topic_demonstrations_m3",
    "INSERT INTO schema_migrations",
]


@pytest.mark.parametrize("prefix", SUB_STEPS)
def test_a_failure_at_any_sub_step_changes_no_row_and_a_retry_completes(install, monkeypatch, prefix):
    """Atomic (§10.3): the failure leaves every row as steps 1-3 left it and no marker;
    the next start backs up again, keeps the first backup, and completes."""
    import app.core.database as database_module
    from app.core.database import MigrationFailedError

    before = _legacy(install)
    engine = database_module.engine
    real = engine.raw_connection

    def failing_once():
        return _Raw(real(), prefix)

    # Only the data step's own connection fails; the backup and steps 1-3 are untouched.
    original_step = database_module._domains_m3_v1

    def step(target_engine):
        monkeypatch.setattr(target_engine, "raw_connection", failing_once)
        try:
            return original_step(target_engine)
        finally:
            monkeypatch.setattr(target_engine, "raw_connection", real)

    monkeypatch.setattr(database_module, "_domains_m3_v1", step)
    with pytest.raises(MigrationFailedError, match="domains_m3_v1"):
        _prepare()
    _dispose()
    assert _legacy(install) == before
    for table in ("roadmap_associations", "roadmap_enrolments", "topic_progress", "section_reads"):
        assert _rows(install, f"SELECT COUNT(*) FROM {table}") == [(0,)], table
    assert _rows(install, "SELECT COUNT(*) FROM topic_guide_sections WHERE enrolment_id IS NOT NULL") == [(0,)]
    assert "enrolment_id" not in _columns(install, "topic_demonstrations")
    assert _rows(install, "SELECT COUNT(*) FROM schema_migrations WHERE name = 'domains_m3_v1'") == [(0,)]

    monkeypatch.setattr(database_module, "_domains_m3_v1", original_step)
    _prepare()
    _dispose()
    assert _rows(install, "SELECT COUNT(*) FROM topic_progress") == [(5,)]
    backups = sorted((install.parent / "backups").glob("pre-domains-m3-v1-*.db"))
    assert len(backups) == 2
    assert _rows(backups[0], "SELECT name FROM sqlite_master WHERE name = 'roadmap_enrolments'") == []


# ---- preconditions ------------------------------------------------------------------------------


@pytest.mark.parametrize("work", [
    "UPDATE roadmap_topics SET status = 'IN_PROGRESS', progress_percentage = 20 WHERE id = 7",
    "UPDATE roadmap_topics SET evidence_notes = 'mine' WHERE id = 7",
    "INSERT INTO topic_guide_sections (topic_id, order_index, title, body, source, created_at, updated_at) "
    "VALUES (7, 9, 'Mine', 'Body', 'learner', '2026-10-01', '2026-10-01')",
    "UPDATE topic_guide_sections SET read_at = '2026-10-01' WHERE id = 4",
    "INSERT INTO topic_demonstrations (topic_id, response_text, self_grade, repetition, interval_days, ease_factor, "
    "next_recheck_at, created_at) VALUES (7, 'An answer long enough.', 'yes', 1, 1, 2.5, '2026-10-05', '2026-10-04')",
])
def test_work_on_a_roadmap_with_no_preparation_stops_the_step_and_names_it(install, work):
    from app.core.database import MigrationFailedError

    con = sqlite3.connect(install)
    con.execute(work)
    con.commit()
    con.close()
    before = _legacy(install)

    with pytest.raises(MigrationFailedError, match=r"roadmap 3 \('Loose'\)"):
        _prepare()
    _dispose()
    assert _legacy(install) == before
    assert _rows(install, "SELECT COUNT(*) FROM roadmap_enrolments") == [(0,)]
    assert _rows(install, "SELECT COUNT(*) FROM schema_migrations WHERE name = 'domains_m3_v1'") == [(0,)]


def test_the_stopped_step_says_which_backup_takes_you_back(install):
    """
    It used to say "restore the backup in backups/", with no word on which one. Going
    back means this upgrade's first backup, never the newest retry's, and stopping
    when it can't be told (the learner's decision of 2026-12-18).
    """
    from app.core.database import MigrationFailedError

    con = sqlite3.connect(install)
    con.execute("UPDATE roadmap_topics SET evidence_notes = 'mine' WHERE id = 7")
    con.commit()
    con.close()

    with pytest.raises(MigrationFailedError) as raised:
        _prepare()
    _dispose()
    message = str(raised.value)
    assert "restore the backup in backups/" not in message
    assert "its first data step" not in message
    assert "because it is newest" not in message
    assert "Do not choose the newest backup" not in message
    assert (
        "domains_m3_v1 stopped before changing anything: roadmap 3 ('Loose') has progress, "
        "demonstrations, reads or sections you wrote, but belongs to no preparation, so there "
        "is no context to move them to. To link it, go back to the previous release as the "
        "Recovery steps in docs/wiki/Domains.md say: stop PrepBench and restore to "
        "exam_simulator.db the first backup this upgrade took, from backups/ (the folder next to "
        "it). That is the earliest backup of the current upgrade attempt named "
        "pre-domains-pins-v1-<UTC timestamp>.db; if backups/ holds none of that name from this "
        "attempt, the earliest named pre-domains-m3-v1-<UTC timestamp>.db. Never a backup named "
        "after another step (pre-domains-order-v1 runs after this one), and never a later backup "
        "with the same prefix merely because it is newer: a backup made by a retry may contain "
        "partial changes from the failed start. If you can't identify that backup, stop and do "
        "not guess. Start the release you had before this upgrade, link the roadmap to its "
        "preparation there, then upgrade again."
    ) in message


# ---- plan sheets per enrolment (phase B part 2, domains_plans_v1) ----------------------------------


def _add_plan_sheet(path: Path, sheet_id: int, roadmap_id: int, purpose: str = "plan") -> None:
    con = sqlite3.connect(path)
    try:
        con.execute(
            "INSERT INTO roadmap_resources (id, roadmap_id, title, order_index, columns, rows, purpose, created_at) "
            "VALUES (?, ?, ?, 0, '[\"Hours\"]', '[[\"3\"]]', ?, '2026-10-01')",
            (sheet_id, roadmap_id, f"Sheet {sheet_id}", purpose),
        )
        con.commit()
    finally:
        con.close()


def test_a_plan_sheet_goes_to_its_roadmaps_enrolment_or_becomes_a_reference_sheet(install):
    _add_plan_sheet(install, 1, 1)           # an owned roadmap: its enrolment's plan
    _add_plan_sheet(install, 2, 3)           # a roadmap no preparation owns: kept, shared
    _add_plan_sheet(install, 3, 1, "reference")
    _prepare()
    _dispose()
    assert _rows(install, "SELECT id, purpose, enrolment_id FROM roadmap_resources ORDER BY id") == [
        (1, "plan", _enrolment(install, 1)), (2, "reference", None), (3, "reference", None),
    ]
    assert _rows(install, "SELECT detail FROM schema_migrations WHERE name = 'domains_plans_v1'") == [(
        '{"plan_sheets_assigned": 1, "plan_sheet_copies": 0, "plan_sheets_made_reference": 1}',
    )]
    # The database keeps it that way: no plan sheet without an enrolment.
    con = sqlite3.connect(install)
    try:
        with pytest.raises(sqlite3.IntegrityError):
            con.execute("UPDATE roadmap_resources SET enrolment_id = NULL WHERE id = 1")
    finally:
        con.close()


def test_with_several_enrolments_each_gets_its_own_copy_of_the_plan(install):
    _prepare()
    _dispose()
    # As a part-1 install might hold it: a second enrolment, and a plan sheet with no owner.
    con = sqlite3.connect(install)
    try:
        con.execute("DROP TRIGGER trg_roadmap_resources_plan_insert")
        con.execute("INSERT INTO roadmap_enrolments (roadmap_id, subject_id, created_at, updated_at) "
                    "VALUES (1, 2, '2026-12-08', '2026-12-08')")
        con.execute("DELETE FROM schema_migrations WHERE name = 'domains_plans_v1'")
        con.commit()
    finally:
        con.close()
    _add_plan_sheet(install, 7, 1)
    _prepare()
    _dispose()
    enrolments = [eid for (eid,) in _rows(install, "SELECT id FROM roadmap_enrolments WHERE roadmap_id = 1 ORDER BY id")]
    assert sorted(eid for (eid,) in _rows(
        install, "SELECT enrolment_id FROM roadmap_resources WHERE title = 'Sheet 7' AND purpose = 'plan'")
    ) == enrolments
    assert _rows(install, "SELECT name FROM sqlite_master WHERE name = 'trg_roadmap_resources_plan_insert'") != []


def test_an_upgraded_install_refuses_a_domain_and_a_preparation_sharing_a_name(install):
    """Phase D: the name triggers reach an existing install, not only a fresh one."""
    _prepare()
    _dispose()
    names = {n for (n,) in _rows(install, "SELECT name FROM sqlite_master WHERE type = 'trigger'")}
    assert {
        "trg_learning_domains_name_insert", "trg_learning_domains_name_update",
        "trg_subjects_domain_name_insert", "trg_subjects_domain_name_update",
    } <= names
    con = sqlite3.connect(install)
    try:
        with pytest.raises(sqlite3.IntegrityError):
            con.execute("INSERT INTO learning_domains (name, display_order, created_at) "
                        "VALUES ('kafka', 100, '2026-12-09')")
    finally:
        con.close()



def test_the_stop_names_several_roadmaps_in_the_plural():
    """Two stranded roadmaps: "have", "belong", "them" and "their" (222f0f7 minor)."""
    from app.core.database import _m3_stranded_message

    one = _m3_stranded_message([(3, "Loose")])
    assert "roadmap 3 ('Loose') has progress" in one and "but belongs to no preparation" in one
    assert "To link it," in one and "link the roadmap to its preparation" in one
    two = _m3_stranded_message([(3, "Loose"), (5, "Other")])
    assert "roadmap 3 ('Loose'); roadmap 5 ('Other') have progress" in two
    assert "but belong to no preparation" in two
    assert "To link them," in two and "link the roadmaps to their preparations" in two
