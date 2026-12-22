# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Exam sittings are append-only, and the database holds them so (Domain navigation
Phase 3, plan §5.2).

Every rule is checked here with raw SQL on a temporary FILE database built by
`prepare_database()`, with `foreign_keys=ON`, so a rule only the API kept would fail:
  - no update, ever; no delete while the preparation exists;
  - a correction names an existing sitting of the same preparation, at most once;
  - only a certification has sittings;
  - valid_until only with a pass, and after the date sat;
  - deleting the preparation removes its sittings (the cascade), whether or not the
    ORM session has them loaded, and the delete preview counts them.
Nothing here touches the suite's shared test database, let alone the learner's.
"""
import sqlite3
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.core.database import register_sqlite_pragmas

PRE_DOMAINS_SCHEMA = Path(__file__).parent / "fixtures" / "schema_pre_domains.sql"
SITTING_TRIGGERS = {
    "trg_exam_sittings_no_update",
    "trg_exam_sittings_no_delete",
    "trg_exam_sittings_supersedes_existing",
    "trg_exam_sittings_certification_only",
    "trg_exam_sittings_never_replaced",
    "trg_exam_sittings_keep_certification",
}


def _point_engine_at(path: Path, monkeypatch):
    engine = create_engine(f"sqlite:///{path.as_posix()}", connect_args={"check_same_thread": False})
    register_sqlite_pragmas(engine)
    import app.core.database as database_module

    monkeypatch.setattr(database_module, "engine", engine)
    return engine


@pytest.fixture
def db_file(tmp_path, monkeypatch):
    """A fresh install on a file, with the module engine on it."""
    path = tmp_path / "data" / "exam_simulator.db"
    path.parent.mkdir()
    engine = _point_engine_at(path, monkeypatch)
    from app.core.database import prepare_database

    prepare_database()
    yield engine
    engine.dispose()


@pytest.fixture
def session(db_file):
    db = sessionmaker(bind=db_file)()
    yield db
    db.close()


def _preparation(db, name: str, kind: str = "certification") -> int:
    from app.models.subject import Subject, SubjectKind

    subject = Subject(
        name=name,
        slug=name.lower().replace(" ", "-"),
        kind=SubjectKind.CERTIFICATION if kind == "certification" else SubjectKind.SKILL,
        certification=name if kind == "certification" else None,
    )
    db.add(subject)
    db.commit()
    return subject.id


def _sql(engine, statement: str, **params):
    with engine.begin() as conn:
        return conn.execute(text(statement), params)


def _sit(engine, subject_id: int, *, id=None, sat_on="2026-11-01", result="passed",
         valid_until=None, supersedes_id=None):
    _sql(
        engine,
        "INSERT INTO exam_sittings (id, subject_id, sat_on, result, valid_until, supersedes_id, created_at) "
        "VALUES (:id, :sid, :sat_on, :result, :valid_until, :sup, '2026-11-02 10:00:00')",
        id=id, sid=subject_id, sat_on=sat_on, result=result, valid_until=valid_until, sup=supersedes_id,
    )


def _count(engine, subject_id=None) -> int:
    if subject_id is None:
        return _sql(engine, "SELECT COUNT(*) FROM exam_sittings").scalar()
    return _sql(engine, "SELECT COUNT(*) FROM exam_sittings WHERE subject_id = :s", s=subject_id).scalar()


def test_the_stored_certification_kind_is_what_the_trigger_reads(db_file, session):
    cert = _preparation(session, "Cert Kind")
    skill = _preparation(session, "Skill Kind", kind="skill")
    kinds = dict(_sql(db_file, "SELECT id, kind FROM subjects WHERE id IN (:a, :b)", a=cert, b=skill).fetchall())
    # SQLAlchemy stores the enum member's NAME; the certification-only trigger compares this.
    assert kinds == {cert: "CERTIFICATION", skill: "SKILL"}


def test_an_update_of_any_sitting_is_refused(db_file, session):
    cert = _preparation(session, "Cert Update")
    _sit(db_file, cert, id=1)
    for change in ("note = 'edited'", "result = 'failed'", "supersedes_id = NULL", "sat_on = '2026-10-01'"):
        with pytest.raises(IntegrityError, match="a sitting is never changed"):
            _sql(db_file, f"UPDATE exam_sittings SET {change} WHERE id = 1")
    assert _sql(db_file, "SELECT result, note FROM exam_sittings WHERE id = 1").fetchone() == ("passed", None)


def test_deleting_one_sitting_is_refused_while_its_preparation_exists(db_file, session):
    cert = _preparation(session, "Cert Delete")
    _sit(db_file, cert, id=1)
    with pytest.raises(IntegrityError, match="a sitting is deleted only with its preparation"):
        _sql(db_file, "DELETE FROM exam_sittings WHERE id = 1")
    assert _count(db_file) == 1


def test_a_sitting_naming_itself_is_refused(db_file, session):
    cert = _preparation(session, "Cert Self")
    with pytest.raises(IntegrityError, match="a correction names an existing sitting"):
        _sit(db_file, cert, id=5, supersedes_id=5)
    assert _count(db_file) == 0


def test_a_two_row_mutual_correction_in_one_statement_is_refused(db_file, session):
    cert = _preparation(session, "Cert Mutual")
    with pytest.raises(IntegrityError, match="a correction names an existing sitting"):
        _sql(
            db_file,
            "INSERT INTO exam_sittings (id, subject_id, sat_on, result, supersedes_id, created_at) VALUES "
            "(10, :s, '2026-11-01', 'passed', 11, '2026-11-02'), (11, :s, '2026-11-01', 'failed', 10, '2026-11-02')",
            s=cert,
        )
    assert _count(db_file) == 0


def test_a_chain_a_b_c_inserted_in_one_statement_is_accepted(db_file, session):
    cert = _preparation(session, "Cert Chain")
    _sql(
        db_file,
        "INSERT INTO exam_sittings (id, subject_id, sat_on, result, supersedes_id, created_at) VALUES "
        "(20, :s, '2026-11-01', 'failed', NULL, '2026-11-02'), "
        "(21, :s, '2026-11-01', 'passed', 20, '2026-11-03'), "
        "(22, :s, '2026-11-02', 'passed', 21, '2026-11-04')",
        s=cert,
    )
    assert _sql(db_file, "SELECT id, supersedes_id FROM exam_sittings ORDER BY id").fetchall() == [
        (20, None), (21, 20), (22, 21),
    ]


def test_a_correction_naming_another_preparations_sitting_fails_in_the_database(db_file, session):
    a = _preparation(session, "Cert A")
    b = _preparation(session, "Cert B")
    _sit(db_file, a, id=30)
    with pytest.raises(IntegrityError, match="a correction names an existing sitting of the same preparation"):
        _sit(db_file, b, id=31, supersedes_id=30)
    assert _count(db_file, b) == 0


def test_a_second_correction_of_one_entry_is_refused(db_file, session):
    """Refused by the never-replaced trigger, which runs first; the unique key on
    supersedes_id stays behind it."""
    cert = _preparation(session, "Cert Twice")
    _sit(db_file, cert, id=40)
    _sit(db_file, cert, id=41, supersedes_id=40)
    with pytest.raises(IntegrityError, match="a sitting is never replaced"):
        _sit(db_file, cert, id=42, supersedes_id=40)
    assert _count(db_file) == 2


def test_insert_or_replace_cannot_rewrite_or_replace_a_sitting(db_file, session):
    """SQLite's REPLACE deletes the conflicting row without firing delete triggers
    (recursive_triggers is off), so the no-update and no-delete triggers alone let it
    rewrite a sitting or swap a correction out (Checkpoint 1, Important 1). A BEFORE
    INSERT trigger runs before conflict resolution, so it refuses both."""
    cert = _preparation(session, "Cert Replace")
    _sit(db_file, cert, id=1, result="passed")
    _sit(db_file, cert, id=2, result="failed", supersedes_id=1)
    replace = (
        "INSERT OR REPLACE INTO exam_sittings (id, subject_id, sat_on, result, supersedes_id, created_at) "
        "VALUES (:id, :sid, '2026-12-01', 'passed', 1, '2026-12-01 10:00:00')"
    )
    with pytest.raises(IntegrityError, match="a sitting is never replaced"):
        _sql(db_file, replace, id=2, sid=cert)
    with pytest.raises(IntegrityError, match="a sitting is never replaced"):
        _sql(db_file, replace, id=3, sid=cert)
    rows = _sql(db_file, "SELECT id, result, supersedes_id FROM exam_sittings ORDER BY id").fetchall()
    assert [tuple(r) for r in rows] == [(1, "passed", None), (2, "failed", 1)]


def test_a_certification_with_sittings_cannot_become_a_skill(db_file, session):
    """Audit N4: no route changes a preparation's kind, but a direct UPDATE could have left a
    skill holding sittings, which only a certification may have."""
    cert = _preparation(session, "Cert Keep Kind")
    bare = _preparation(session, "Cert No Sittings")
    _sit(db_file, cert)
    with pytest.raises(IntegrityError, match="a preparation with exam sittings stays a certification"):
        _sql(db_file, "UPDATE subjects SET kind = 'SKILL' WHERE id = :id", id=cert)
    _sql(db_file, "UPDATE subjects SET kind = 'SKILL' WHERE id = :id", id=bare)
    kinds = dict(_sql(db_file, "SELECT id, kind FROM subjects WHERE id IN (:a, :b)", a=cert, b=bare).fetchall())
    assert kinds == {cert: "CERTIFICATION", bare: "SKILL"}


def test_a_skills_sitting_is_refused(db_file, session):
    skill = _preparation(session, "Skill Sitting", kind="skill")
    with pytest.raises(IntegrityError, match="only a certification has exam sittings"):
        _sit(db_file, skill)
    assert _count(db_file) == 0


def test_a_result_other_than_passed_or_failed_is_refused_by_the_database(db_file, session):
    cert = _preparation(session, "Cert Result")
    for result in ("pending", "PASSED", "pass"):
        with pytest.raises(IntegrityError, match="CHECK constraint failed: ck_exam_sittings_result"):
            _sit(db_file, cert, result=result)
    assert _count(db_file) == 0


def test_a_failed_sitting_cannot_have_valid_until(db_file, session):
    cert = _preparation(session, "Cert Failed Valid")
    with pytest.raises(IntegrityError, match="ck_exam_sittings_valid_until"):
        _sit(db_file, cert, result="failed", valid_until="2028-11-01")
    _sit(db_file, cert, result="failed")
    assert _count(db_file) == 1


def test_valid_until_must_be_after_sat_on(db_file, session):
    cert = _preparation(session, "Cert Valid After")
    for valid_until in ("2026-11-01", "2026-10-31"):
        with pytest.raises(IntegrityError, match="ck_exam_sittings_valid_until"):
            _sit(db_file, cert, sat_on="2026-11-01", valid_until=valid_until)
    _sit(db_file, cert, sat_on="2026-11-01", valid_until="2026-11-02")
    assert _count(db_file) == 1


def _chain_of_three(engine, subject_id: int) -> None:
    _sit(engine, subject_id, id=50, result="failed")
    _sit(engine, subject_id, id=51, supersedes_id=50)
    _sit(engine, subject_id, id=52, supersedes_id=51, valid_until="2028-11-01")


def _delete(session, subject_id: int):
    from app.services.subject_service import SubjectService

    service = SubjectService(session)
    preview = service.delete_preview(subject_id)
    return service.delete(subject_id, confirm_name=preview.subject_name, preview_token=preview.preview_token)


def test_deleting_the_preparation_removes_its_chain_with_sittings_unloaded(db_file, session):
    cert = _preparation(session, "Cert Gone")
    other = _preparation(session, "Cert Stays")
    _chain_of_three(db_file, cert)
    _sit(db_file, other, id=60)

    result = _delete(session, cert)

    assert result.exam_sittings == 3
    assert _count(db_file, cert) == 0
    assert _count(db_file, other) == 1


def test_deleting_the_preparation_removes_its_chain_with_sittings_loaded_in_the_session(db_file, session):
    from app.models.exam_sitting import ExamSitting

    cert = _preparation(session, "Cert Loaded")
    _chain_of_three(db_file, cert)
    loaded = session.query(ExamSitting).filter(ExamSitting.subject_id == cert).all()
    assert len(loaded) == 3

    result = _delete(session, cert)

    assert result.exam_sittings == 3
    assert _count(db_file) == 0


def test_the_delete_preview_counts_sittings_and_a_new_one_changes_the_token(db_file, session):
    from app.services.subject_service import SubjectService

    cert = _preparation(session, "Cert Preview")
    _sit(db_file, cert, id=70)
    service = SubjectService(session)
    first = service.delete_preview(cert)
    assert first.exam_sittings == 1

    _sit(db_file, cert, id=71, supersedes_id=70)
    second = service.delete_preview(cert)
    assert second.exam_sittings == 2
    assert second.preview_token != first.preview_token


def test_the_upgrade_creates_the_triggers_on_an_existing_install(tmp_path, monkeypatch):
    path = tmp_path / "data" / "exam_simulator.db"
    path.parent.mkdir()
    raw = sqlite3.connect(path)
    raw.executescript(PRE_DOMAINS_SCHEMA.read_text(encoding="utf-8"))
    raw.commit()
    names_before = {n for (n,) in raw.execute("SELECT name FROM sqlite_master")}
    raw.close()
    assert "exam_sittings" not in names_before

    engine = _point_engine_at(path, monkeypatch)
    try:
        from app.core.database import prepare_database

        prepare_database()
    finally:
        engine.dispose()

    con = sqlite3.connect(path)
    try:
        triggers = {n for (n,) in con.execute(
            "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'trg\\_exam\\_sittings\\_%' ESCAPE '\\'"
        )}
    finally:
        con.close()
    assert triggers == SITTING_TRIGGERS


def _sitting_schema(engine) -> list:
    """Every trigger and index on exam_sittings, and the table itself, as SQLite stores them, with
    the sittings trigger kept on `subjects` (it guards a preparation's kind)."""
    return _sql(
        engine,
        "SELECT type, name, sql FROM sqlite_master WHERE tbl_name = 'exam_sittings' "
        "OR name = 'trg_exam_sittings_keep_certification' ORDER BY type, name",
    ).fetchall()


def test_startup_recreates_missing_triggers_on_an_existing_table_and_a_second_start_changes_nothing(
    db_file, session
):
    """The startup step, not create_all: `create_all` leaves an existing table alone, so a
    table whose triggers were lost gets them back only from the migration step."""
    from app.core.database import prepare_database

    cert = _preparation(session, "Cert Recovery")
    _sit(db_file, cert, id=80)
    expected = {
        name: sql for (kind, name, sql) in _sitting_schema(db_file) if kind == "trigger"
    }
    assert set(expected) == SITTING_TRIGGERS

    for name in SITTING_TRIGGERS:
        _sql(db_file, f"DROP TRIGGER {name}")
    assert not [row for row in _sitting_schema(db_file) if row[0] == "trigger"]

    prepare_database()

    recovered = {name: sql for (kind, name, sql) in _sitting_schema(db_file) if kind == "trigger"}
    assert recovered == expected
    with pytest.raises(IntegrityError, match="a sitting is never changed"):
        _sql(db_file, "UPDATE exam_sittings SET note = 'edited' WHERE id = 80")

    schema_after_first = _sitting_schema(db_file)
    rows_after_first = _sql(db_file, "SELECT * FROM exam_sittings ORDER BY id").fetchall()

    prepare_database()

    assert _sitting_schema(db_file) == schema_after_first
    assert _sql(db_file, "SELECT * FROM exam_sittings ORDER BY id").fetchall() == rows_after_first
