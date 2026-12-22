# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Domains phase A: the upgrade of an existing install (spec v1.0 §9.4, §10.3).

The database each test upgrades is `fixtures/schema_pre_domains.sql`: the schema of a
real install at main @ 66e82cd (create_all plus every migration), dumped from
sqlite_master rather than written by hand. Each test builds its own file in a temporary
folder and points the module engine at it, so nothing here touches the suite's shared
test database, let alone the learner's.

What phase A must guarantee:
  0. an existing install is backed up before ANY schema change, and a failed backup
     leaves the file byte-for-byte unchanged;
  1-3. the Domain tables, context columns, index and triggers arrive, as on a fresh install;
  4. every pin is copied once, exactly, under a marker, or nothing is.
"""
import sqlite3
from pathlib import Path

import pytest
from sqlalchemy import create_engine

from app.core.database import Base, register_sqlite_pragmas

FIXTURE = Path(__file__).parent / "fixtures" / "schema_pre_domains.sql"

PINS = [
    # (subject_id, pack_id, pack_version, attached_at) -- the learner's two, in shape
    (6, "adf", 2, "2026-10-21 09:00:00.000000"),
    (2, "databricks", 2, "2026-10-30 18:30:00.000000"),
]


def _build_old_install(path: Path) -> None:
    raw = sqlite3.connect(path)
    raw.executescript(FIXTURE.read_text(encoding="utf-8"))
    raw.execute("PRAGMA journal_mode=WAL")  # as a real install is
    for sid, name in ((2, "Databricks Data Platform"), (6, "Azure Data Factory"), (7, "Kafka")):
        raw.execute(
            "INSERT INTO subjects (id, name, slug, kind, display_order, is_archived) VALUES (?, ?, ?, 'SKILL', 100, 0)",
            (sid, name, name.lower().replace(" ", "-")),
        )
    raw.executemany(
        "INSERT INTO subject_content_packs (subject_id, pack_id, pack_version, attached_at) VALUES (?, ?, ?, ?)",
        PINS,
    )
    raw.execute(
        "INSERT INTO learning_attempts (attempt_uid, subject_id, challenge_id, concept_id, scenario_fingerprint, "
        "mode, started_at, explanation_mechanisms, selected_alternative_ids, rubric_coverage, hint_count, "
        "created_at, updated_at) VALUES ('ab:6:watermark:r1:predict', 6, 'c', 'k', '', 'guided', "
        "'2026-11-01 10:00:00', '[]', '[]', '{}', 0, '2026-11-01 10:00:00', '2026-11-01 10:00:00')"
    )
    raw.execute(
        "INSERT INTO interview_questions (round_type, question_text, subject_id, source_ref) "
        "VALUES ('TECHNICAL', 'Say it', 6, 'adf@2/scenario/s1/lens/po')"
    )
    raw.commit()
    raw.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    raw.close()


@pytest.fixture
def old_install(tmp_path, monkeypatch):
    """An existing install at the last release before Domains, with the module engine on it."""
    path = tmp_path / "data" / "exam_simulator.db"
    path.parent.mkdir()
    _build_old_install(path)
    engine = create_engine(f"sqlite:///{path.as_posix()}", connect_args={"check_same_thread": False})
    register_sqlite_pragmas(engine)

    import app.core.database as database_module

    monkeypatch.setattr(database_module, "engine", engine)
    yield path
    engine.dispose()


def _prepare():
    from app.core.database import prepare_database

    prepare_database()


def _rows(path: Path, sql: str, *args):
    con = sqlite3.connect(path)
    try:
        return con.execute(sql, args).fetchall()
    finally:
        con.close()


def _dispose():
    import app.core.database as database_module

    database_module.engine.dispose()


def _schema_objects(path: Path) -> dict:
    con = sqlite3.connect(path)
    try:
        objects = {(t, n) for t, n in con.execute("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'")}
        columns = {
            table: {row[1] for row in con.execute(f"PRAGMA table_info('{table}')")}
            for (kind, table) in objects if kind == "table"
        }
        return {"objects": objects, "columns": columns}
    finally:
        con.close()


# ---- step 0: the backup comes before any schema change -------------------------------------------


def test_an_existing_install_is_backed_up_before_any_schema_change(old_install):
    _prepare()
    _dispose()
    backups = sorted((old_install.parent / "backups").glob("pre-domains-pins-v1-*.db"))
    assert len(backups) == 1
    taken = _schema_objects(backups[0])
    # The backup is the old release's database: no new table, column, index or trigger.
    assert ("table", "learning_domains") not in taken["objects"]
    assert ("table", "context_pack_pins") not in taken["objects"]
    assert ("table", "schema_migrations") not in taken["objects"]
    assert not any(kind == "trigger" for kind, _ in taken["objects"])
    for table in ("subjects", "learning_attempts", "interview_questions"):
        assert "learning_domain_id" not in taken["columns"][table], table
    # ...and it holds the learner's data.
    assert _rows(backups[0], "SELECT COUNT(*) FROM subject_content_packs") == [(2,)]


def test_a_failed_backup_changes_nothing_and_stops_startup(old_install, monkeypatch):
    from app.core import sqlite_backup
    from app.core.database import MigrationFailedError

    before = old_install.read_bytes()

    def no_space(raw, destination):
        Path(destination).write_bytes(b"partial")  # what a disk-full failure leaves
        try:
            raise OSError("No space left on device")
        except BaseException:
            Path(destination).unlink(missing_ok=True)
            raise

    monkeypatch.setattr(sqlite_backup, "backup_raw_connection", no_space)
    with pytest.raises(MigrationFailedError, match="could not back up"):
        _prepare()
    _dispose()
    assert old_install.read_bytes() == before
    assert list((old_install.parent / "backups").glob("*.db")) == []
    assert ("table", "learning_domains") not in _schema_objects(old_install)["objects"]


def test_the_backup_routine_leaves_no_partial_file(tmp_path):
    from app.core.sqlite_backup import backup_raw_connection

    class Broken:
        class driver_connection:
            @staticmethod
            def backup(target):
                raise sqlite3.OperationalError("disk I/O error")

    destination = tmp_path / "copy.db"
    with pytest.raises(sqlite3.OperationalError):
        backup_raw_connection(Broken(), destination)
    assert not destination.exists()


def test_a_fresh_install_takes_no_backup_and_marks_the_step_with_zero_counts(tmp_path, monkeypatch):
    path = tmp_path / "data" / "exam_simulator.db"
    path.parent.mkdir()
    engine = create_engine(f"sqlite:///{path.as_posix()}", connect_args={"check_same_thread": False})
    register_sqlite_pragmas(engine)
    import app.core.database as database_module

    monkeypatch.setattr(database_module, "engine", engine)
    try:
        _prepare()
    finally:
        engine.dispose()
    assert not (path.parent / "backups").exists()
    assert _rows(path, "SELECT name, detail FROM schema_migrations ORDER BY applied_at, rowid") == [
        ("domains_pins_v1", '{"pins_in": 0, "pins_out": 0}'),
        ("domains_m3_v1", '{"associations": 0, "enrolments": 0, "archived_enrolments": 0, "topic_progress": 0, '
                          '"private_sections": 0, "section_reads": 0, "demonstrations": 0}'),
        ("domains_plans_v1", '{"plan_sheets_assigned": 0, "plan_sheet_copies": 0, "plan_sheets_made_reference": 0}'),
        ("domains_order_v1", '{"domains": 0, "positioned": 0}'),
    ]


# ---- steps 1-3: tables, columns, index, triggers ------------------------------------------------


def test_the_upgrade_adds_the_domain_schema_a_fresh_install_has(old_install, tmp_path):
    _prepare()
    _dispose()
    upgraded = _schema_objects(old_install)

    fresh_path = tmp_path / "fresh.db"
    fresh = create_engine(f"sqlite:///{fresh_path.as_posix()}")
    register_sqlite_pragmas(fresh)
    Base.metadata.create_all(bind=fresh)
    fresh.dispose()
    expected = _schema_objects(fresh_path)

    for table in ("learning_domains", "context_pack_pins", "schema_migrations"):
        assert upgraded["columns"][table] == expected["columns"][table], table
    for table in ("subjects", "learning_attempts", "interview_questions"):
        assert "learning_domain_id" in upgraded["columns"][table], table
    for name in (
        "uq_learning_domains_live_name",
        "uq_interview_questions_source_domain",
        "ix_subjects_learning_domain_id",
        "ix_learning_attempts_learning_domain_id",
        "ix_interview_questions_learning_domain_id",
        "trg_learning_attempts_one_context_insert",
        "trg_learning_attempts_one_context_update",
        "trg_interview_questions_one_context_insert",
        "trg_interview_questions_one_context_update",
    ):
        assert any(n == name for _, n in upgraded["objects"]), f"{name} missing after upgrade"
        assert any(n == name for _, n in expected["objects"]), f"{name} missing on a fresh install"


@pytest.mark.parametrize("table", ["learning_attempts", "interview_questions"])
def test_a_row_can_never_belong_to_a_track_and_a_domain(old_install, table):
    _prepare()
    _dispose()
    con = sqlite3.connect(old_install)
    con.execute("PRAGMA foreign_keys=ON")
    try:
        con.execute("INSERT INTO learning_domains (name, display_order, created_at) VALUES ('Azure', 100, '2026-12-08')")
        domain_id = con.execute("SELECT id FROM learning_domains").fetchone()[0]
        # Update: the migrated Track row can't gain a Domain as well.
        with pytest.raises(sqlite3.IntegrityError, match="never both"):
            con.execute(f"UPDATE {table} SET learning_domain_id = ? WHERE subject_id = 6", (domain_id,))
        # Insert: refused too, through the same trigger on the other path.
        row = con.execute(f"SELECT * FROM {table} WHERE subject_id = 6").fetchone()
        names = [d[0] for d in con.execute(f"SELECT * FROM {table} LIMIT 0").description]
        values = dict(zip(names, row))
        values.pop("id")
        values["learning_domain_id"] = domain_id
        if table == "learning_attempts":
            values["attempt_uid"] = "another"
        else:
            values["source_ref"] = "another"
        cols = ", ".join(values)
        marks = ", ".join("?" for _ in values)
        with pytest.raises(sqlite3.IntegrityError, match="never both"):
            con.execute(f"INSERT INTO {table} ({cols}) VALUES ({marks})", list(values.values()))
        # A Domain's row on its own is fine; so is the Track's row on its own.
        con.execute(f"UPDATE {table} SET subject_id = NULL, learning_domain_id = ? WHERE subject_id = 6", (domain_id,))
        con.rollback()
    finally:
        con.close()


def test_the_upgrade_leaves_every_attempt_and_interview_question_as_it_was(old_install):
    before = (
        _rows(old_install, "SELECT * FROM learning_attempts"),
        _rows(old_install, "SELECT * FROM interview_questions"),
    )
    _prepare()
    _dispose()
    after_attempts = _rows(old_install, "SELECT * FROM learning_attempts")
    after_questions = _rows(old_install, "SELECT * FROM interview_questions")
    # The new column is appended, NULL; every old value is untouched (§9.1).
    assert [row[:-1] for row in after_attempts] == before[0]
    assert [row[:-1] for row in after_questions] == before[1]
    assert {row[-1] for row in after_attempts + after_questions} == {None}


# ---- step 4: the pins, once, exactly ---------------------------------------------------------------


def test_every_pin_is_copied_exactly_with_its_marker(old_install):
    _prepare()
    _dispose()
    copied = _rows(
        old_install,
        "SELECT subject_id, learning_domain_id, pack_id, pack_version, origin, attached_at "
        "FROM context_pack_pins ORDER BY id",
    )
    assert copied == [(sid, None, pack, version, "migrated", at) for sid, pack, version, at in PINS]
    assert _rows(old_install, "SELECT name, detail FROM schema_migrations WHERE name = 'domains_pins_v1'") == [
        ("domains_pins_v1", '{"pins_in": 2, "pins_out": 2}')
    ]
    # The old table is kept, unread, for one release (§4.1).
    assert _rows(old_install, "SELECT COUNT(*) FROM subject_content_packs") == [(2,)]


def test_a_second_start_changes_nothing_and_takes_no_second_backup(old_install):
    _prepare()
    _dispose()
    once = (
        _rows(old_install, "SELECT * FROM context_pack_pins ORDER BY id"),
        _rows(old_install, "SELECT * FROM schema_migrations"),
    )
    _prepare()
    _dispose()
    assert (
        _rows(old_install, "SELECT * FROM context_pack_pins ORDER BY id"),
        _rows(old_install, "SELECT * FROM schema_migrations"),
    ) == once
    assert len(list((old_install.parent / "backups").glob("*.db"))) == 1


def test_the_app_reads_the_copied_pins(old_install):
    from sqlalchemy.orm import sessionmaker

    from app.services import content_pack_service

    _prepare()
    import app.core.database as database_module

    db = sessionmaker(bind=database_module.engine)()
    try:
        assert [(p.pack_id, p.pack_version) for p in content_pack_service.content_packs_for(db, 6)] == [("adf", 2)]
        assert [(p.pack_id, p.pack_version) for p in content_pack_service.content_packs_for(db, 2)] == [("databricks", 2)]
        assert content_pack_service.content_packs_for(db, 7) == []
    finally:
        db.close()
        _dispose()


def test_a_step_that_cannot_verify_rolls_back_and_a_retry_backs_up_again(old_install):
    """Atomic: a pin whose preparation is gone fails the foreign key check, so nothing is
    copied, no marker is written and startup refuses. The next start backs up again and
    keeps the first backup: the attempt's first, taken before anything changed, which is the one
    recovery restores (§9.6), never the retry's."""
    from app.core.database import MigrationFailedError

    con = sqlite3.connect(old_install)
    con.execute("INSERT INTO subject_content_packs (subject_id, pack_id, pack_version, attached_at) "
                "VALUES (99, 'kafka', 2, '2026-11-01 00:00:00')")  # foreign keys off: an orphan
    con.commit()
    con.close()

    with pytest.raises(MigrationFailedError, match="domains_pins_v1"):
        _prepare()
    _dispose()
    assert _rows(old_install, "SELECT COUNT(*) FROM context_pack_pins") == [(0,)]
    # Nor any later data step's: they run in order, so domains_m3_v1 waits for this one.
    assert _rows(old_install, "SELECT COUNT(*) FROM schema_migrations") == [(0,)]
    # Steps 1-3 stay (additive, idempotent); every old row is as it was.
    assert _rows(old_install, "SELECT COUNT(*) FROM subject_content_packs") == [(3,)]

    with pytest.raises(MigrationFailedError):
        _prepare()
    _dispose()
    backups = sorted((old_install.parent / "backups").glob("pre-domains-pins-v1-*.db"))
    assert len(backups) == 2
    first = _schema_objects(backups[0])  # the attempt's first backup: before any schema change
    assert ("table", "learning_domains") not in first["objects"]


# ---- the resolver ------------------------------------------------------------------------------------


def test_the_resolver_refuses_both_and_says_unknown_like_an_unknown_preparation():
    from fastapi import HTTPException

    from app.services.context_resolver import resolve
    from tests.conftest import TestingSessionLocal

    db = TestingSessionLocal()
    try:
        with pytest.raises(HTTPException) as both:
            resolve(db, 1, 1)
        assert both.value.status_code == 400
        with pytest.raises(HTTPException) as unknown:
            resolve(db, None, 987654)
        assert unknown.value.status_code == 404
        assert resolve(db, None, None) is None  # no context, never "all"
    finally:
        db.close()


def test_a_tombstoned_domain_is_read_only():
    from datetime import datetime

    from fastapi import HTTPException

    from app.models.learning_domain import LearningDomain
    from app.services.context_resolver import require_writable, resolve
    from tests.conftest import TestingSessionLocal

    db = TestingSessionLocal()
    try:
        live = LearningDomain(name="Resolver live domain")
        gone = LearningDomain(name="Resolver tombstone", deleted_at=datetime(2026, 12, 8))
        db.add_all([live, gone])
        db.commit()
        require_writable(resolve(db, None, live.id))
        with pytest.raises(HTTPException) as refused:
            require_writable(resolve(db, None, gone.id))
        assert refused.value.status_code == 409
        db.delete(live)
        db.delete(gone)
        db.commit()
    finally:
        db.close()


def test_two_live_domains_cannot_share_a_name_but_a_tombstone_frees_it():
    from datetime import datetime

    from sqlalchemy.exc import IntegrityError

    from app.models.learning_domain import LearningDomain
    from tests.conftest import TestingSessionLocal

    db = TestingSessionLocal()
    try:
        first = LearningDomain(name="Unique Domain Name")
        db.add(first)
        db.commit()
        db.add(LearningDomain(name="unique domain name"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        first.deleted_at = datetime(2026, 12, 8)
        db.commit()
        again = LearningDomain(name="Unique Domain Name")
        db.add(again)
        db.commit()
        db.delete(again)
        db.delete(db.get(LearningDomain, first.id))
        db.commit()
    finally:
        db.close()


def test_a_pin_has_exactly_one_owner():
    from sqlalchemy.exc import IntegrityError

    from app.models.context_pack_pin import ContextPackPin
    from tests.conftest import TestingSessionLocal

    db = TestingSessionLocal()
    try:
        db.add(ContextPackPin(pack_id="adf", pack_version=3))  # neither
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
    finally:
        db.close()


def test_app_main_creates_no_tables_at_import_time():
    """create_all moved from import time into the startup path, after the backup (§9.4 step 0)."""
    import app.main

    source = Path(app.main.__file__).read_text(encoding="utf-8")
    code = "\n".join(line for line in source.splitlines() if not line.lstrip().startswith("#"))
    assert "create_all" not in code
    assert "prepare_database()" in code
