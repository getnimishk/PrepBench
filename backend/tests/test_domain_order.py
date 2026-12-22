# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
The learner's order of a Domain's preparations (Domain navigation Phase 3, plan §5.1, Task 3).

`subjects.learning_domain_position` numbers a Domain's members 1..n. An existing install
gets it from the `domains_order_v1` data step (backed up first, verified, once); joining
appends, leaving clears, a move is leave-then-join in one transaction, and
`PUT /learning-domains/{id}/order` rewrites the numbers. Every reader of a Domain's
members lists them in this order.

The data-step tests build their own install on a temporary file; the rest go through
the API on the suite's test database. Nothing touches the learner's database.
"""
import sqlite3
import threading
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import register_sqlite_pragmas
from app.main import app
from app.models.learning_domain import LearningDomain
from app.models.subject import Subject
from tests.conftest import TestingSessionLocal
from tests.roadmap_helpers import delete_subject

client = TestClient(app)
API = "/api/v1/learning-domains"
ORDER_STEP = "domains_order_v1"


def _tag() -> str:
    return uuid.uuid4().hex[:8]


# ---- the data step, on an install of the previous release -----------------------------------------


def _point_engine_at(path: Path, monkeypatch):
    engine = create_engine(f"sqlite:///{path.as_posix()}", connect_args={"check_same_thread": False})
    register_sqlite_pragmas(engine)
    import app.core.database as database_module

    monkeypatch.setattr(database_module, "engine", engine)
    return engine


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


# Two Domains: Databricks with three members made in the plan's order plus a fourth
# made at the same instant as the third (the tie, broken by id), and Kafka with one.
# One preparation with no Domain.
# Ids run against creation order, so numbering by id alone would come out differently.
MEMBERS = [
    # (id, name, domain_id, created_at)
    (14, "Data Platform", 1, "2026-10-01 09:00:00"),
    (12, "Associate", 1, "2026-10-05 09:00:00"),
    (13, "Professional", 1, "2026-10-09 09:00:00"),
    (11, "Professional Extra", 1, "2026-10-09 09:00:00"),
    (21, "CCDAK", 2, "2026-10-02 09:00:00"),
    (31, "Standalone", None, "2026-10-03 09:00:00"),
]


@pytest.fixture
def previous_release(tmp_path, monkeypatch):
    """An install that has run the Domains steps up to plan sheets, and not this
    release's: no position column, no order marker. Built by starting a fresh file,
    then taking this release's step back out of it."""
    path = tmp_path / "data" / "exam_simulator.db"
    path.parent.mkdir()
    engine = _point_engine_at(path, monkeypatch)
    _prepare()
    engine.dispose()

    con = sqlite3.connect(path)
    con.execute("INSERT INTO learning_domains (id, name, display_order, created_at) VALUES "
                "(1, 'Databricks', 100, '2026-10-01 08:00:00'), (2, 'Kafka', 100, '2026-10-01 08:00:00')")
    for sid, name, domain_id, created_at in MEMBERS:
        con.execute(
            "INSERT INTO subjects (id, name, slug, kind, display_order, is_archived, created_at, learning_domain_id) "
            "VALUES (?, ?, ?, 'SKILL', 100, 0, ?, ?)",
            (sid, name, name.lower().replace(" ", "-"), created_at, domain_id),
        )
    con.execute("DELETE FROM schema_migrations WHERE name = ?", (ORDER_STEP,))
    columns = {row[1] for row in con.execute("PRAGMA table_info(subjects)")}
    if "learning_domain_position" in columns:
        con.execute("ALTER TABLE subjects DROP COLUMN learning_domain_position")
    con.commit()
    con.close()
    yield path
    _dispose()


def _positions(path: Path) -> dict:
    return dict(_rows(path, "SELECT id, learning_domain_position FROM subjects WHERE id IN (11, 12, 13, 14, 21, 31)"))


def test_the_step_numbers_each_domain_by_created_at_then_id(previous_release):
    _prepare()
    _dispose()
    assert _positions(previous_release) == {14: 1, 12: 2, 11: 3, 13: 4, 21: 1, 31: None}

    from app.services.learning_domain_service import LearningDomainService

    engine = create_engine(f"sqlite:///{previous_release.as_posix()}")
    db = sessionmaker(bind=engine)()
    try:
        tracks = LearningDomainService(db).get(1).tracks
    finally:
        db.close()
        engine.dispose()
    assert [t.name for t in tracks] == ["Data Platform", "Associate", "Professional Extra", "Professional"]
    assert [t.id for t in tracks] == [14, 12, 11, 13]
    assert [t.position for t in tracks] == [1, 2, 3, 4]


def test_the_step_backs_up_first_and_names_the_backup_after_itself(previous_release):
    _prepare()
    _dispose()
    backups = sorted((previous_release.parent / "backups").glob("pre-domains-order-v1-*.db"))
    assert len(backups) == 1
    con = sqlite3.connect(backups[0])
    try:
        columns = {row[1] for row in con.execute("PRAGMA table_info(subjects)")}
        markers = {row[0] for row in con.execute("SELECT name FROM schema_migrations")}
    finally:
        con.close()
    # The backup is the previous release's file: no column, no marker, the members as they were.
    assert "learning_domain_position" not in columns
    assert ORDER_STEP not in markers and {"domains_pins_v1", "domains_m3_v1", "domains_plans_v1"} <= markers
    assert _rows(backups[0], "SELECT COUNT(*) FROM subjects WHERE learning_domain_id = 1") == [(4,)]


def test_running_the_step_twice_changes_nothing(previous_release):
    _prepare()
    _dispose()
    first = _positions(previous_release)
    marker = _rows(previous_release, "SELECT name, applied_at, detail FROM schema_migrations WHERE name = ?", ORDER_STEP)
    assert marker and marker[0][2] == '{"domains": 2, "positioned": 5}'

    _prepare()
    _dispose()

    assert _positions(previous_release) == first
    assert _rows(previous_release, "SELECT name, applied_at, detail FROM schema_migrations WHERE name = ?",
                 ORDER_STEP) == marker
    assert len(list((previous_release.parent / "backups").glob("pre-*.db"))) == 1


def test_a_standalone_preparation_has_no_position_after_the_step(previous_release):
    con = sqlite3.connect(previous_release)
    con.execute("ALTER TABLE subjects ADD COLUMN learning_domain_position INTEGER")
    con.execute("UPDATE subjects SET learning_domain_position = 7 WHERE id = 31")  # a stray value
    con.commit()
    con.close()
    _prepare()
    _dispose()
    assert _positions(previous_release)[31] is None


def test_a_step_that_cannot_verify_rolls_back(previous_release, monkeypatch):
    import app.core.database as database_module
    from app.core.database import MigrationFailedError

    monkeypatch.setattr(database_module, "_verify_domain_order", lambda cursor: ["forced to fail"])
    with pytest.raises(MigrationFailedError, match=ORDER_STEP):
        _prepare()
    _dispose()

    assert set(_positions(previous_release).values()) == {None}
    assert _rows(previous_release, "SELECT COUNT(*) FROM schema_migrations WHERE name = ?", ORDER_STEP) == [(0,)]


def test_a_fresh_install_writes_the_order_marker_with_zero_counts(tmp_path, monkeypatch):
    path = tmp_path / "data" / "exam_simulator.db"
    path.parent.mkdir()
    engine = _point_engine_at(path, monkeypatch)
    try:
        _prepare()
    finally:
        engine.dispose()
    assert _rows(path, "SELECT detail FROM schema_migrations WHERE name = ?", ORDER_STEP) == [
        ('{"domains": 0, "positioned": 0}',)
    ]
    assert not (path.parent / "backups").exists()


# ---- joining, leaving, moving, ordering -------------------------------------------------------------


def _domain(label: str = "Order") -> dict:
    made = client.post(API, json={"name": f"{label} {_tag()}"})
    assert made.status_code == 201, made.text
    return made.json()


def _skill(label: str) -> dict:
    made = client.post("/api/v1/subjects", json={"name": f"{label} {_tag()}", "kind": "skill"})
    assert made.status_code == 201, made.text
    return made.json()


def _join(subject_id: int, domain_id) -> None:
    res = client.put(f"/api/v1/subjects/{subject_id}/learning-domain", json={"learning_domain_id": domain_id})
    assert res.status_code == 200, res.text


def _tracks(domain_id: int) -> list:
    res = client.get(f"{API}/{domain_id}")
    assert res.status_code == 200, res.text
    return [(t["id"], t["position"]) for t in res.json()["tracks"]]


def _position(subject_id: int):
    db = TestingSessionLocal()
    try:
        return db.get(Subject, subject_id).learning_domain_position
    finally:
        db.close()


@pytest.fixture
def cleanup():
    subjects, domains = [], []
    yield subjects, domains
    for s in subjects:
        delete_subject(client, s["id"], s["name"])
    db = TestingSessionLocal()
    try:
        live = [d["id"] for d in domains if (row := db.get(LearningDomain, d["id"])) is not None and row.deleted_at is None]
    finally:
        db.close()
    for domain_id in live:
        client.delete(f"{API}/{domain_id}")


def test_joining_appends_after_the_last_position(cleanup):
    subjects, domains = cleanup
    domain = _domain()
    domains.append(domain)
    a, b, c = _skill("A"), _skill("B"), _skill("C")
    subjects.extend([a, b, c])
    for s in (a, b, c):
        _join(s["id"], domain["id"])
    assert _tracks(domain["id"]) == [(a["id"], 1), (b["id"], 2), (c["id"], 3)]
    subject = client.get(f"/api/v1/subjects/{b['id']}").json()
    assert subject["learning_domain_position"] == 2


def test_leaving_clears_the_position(cleanup):
    subjects, domains = cleanup
    domain = _domain()
    domains.append(domain)
    a, b = _skill("A"), _skill("B")
    subjects.extend([a, b])
    _join(a["id"], domain["id"])
    _join(b["id"], domain["id"])
    _join(a["id"], None)
    assert _position(a["id"]) is None
    assert client.get(f"/api/v1/subjects/{a['id']}").json()["learning_domain_position"] is None
    assert _tracks(domain["id"]) == [(b["id"], 2)]


def test_moving_leaves_a_gap_behind_and_appends_in_the_new_domain(cleanup):
    subjects, domains = cleanup
    first, second = _domain("First"), _domain("Second")
    domains.extend([first, second])
    a, b, c, d = _skill("A"), _skill("B"), _skill("C"), _skill("D")
    subjects.extend([a, b, c, d])
    for s in (a, b, c):
        _join(s["id"], first["id"])
    _join(d["id"], second["id"])

    _join(b["id"], second["id"])

    assert _tracks(first["id"]) == [(a["id"], 1), (c["id"], 3)]
    assert _tracks(second["id"]) == [(d["id"], 1), (b["id"], 2)]


def test_a_move_that_fails_before_commit_leaves_the_preparation_where_it_was(cleanup, monkeypatch):
    """D19: a move is leave then join in one transaction. A failure after `_leave` ran
    and before the commit leaves the preparation in its Domain, at its position, with
    its enrolments as they were."""
    from app.models.roadmap import RoadmapEnrolment
    from app.services.learning_domain_service import LearningDomainService

    subjects, domains = cleanup
    first, second = _domain("First"), _domain("Second")
    domains.extend([first, second])
    a, b, other = _skill("A"), _skill("B"), _skill("Other")
    subjects.extend([a, b, other])
    _join(a["id"], first["id"])
    _join(b["id"], first["id"])
    _join(other["id"], second["id"])

    # A roadmap B has only through the first Domain.
    roadmap = client.post("/api/v1/roadmaps",
                          json={"title": f"Through the Domain {_tag()}", "learning_domain_id": first["id"]})
    assert roadmap.status_code in (200, 201), roadmap.text
    started = client.post(f"/api/v1/roadmaps/{roadmap.json()['id']}/enrolments", params={"subject_id": b["id"]})
    assert started.status_code == 200, started.text
    enrolment_id = started.json()["id"]

    def fails(self, subject, domain_id):
        # Flushed first, so the leave's changes are in the transaction the failure must undo (CP1 M6).
        self.db.flush()
        raise RuntimeError("the join failed")

    monkeypatch.setattr(LearningDomainService, "_join", fails)
    with pytest.raises(RuntimeError, match="the join failed"):
        db = TestingSessionLocal()
        try:
            LearningDomainService(db).set_track_domain(b["id"], second["id"])
        finally:
            db.close()

    db = TestingSessionLocal()
    try:
        row = db.get(Subject, b["id"])
        assert (row.learning_domain_id, row.learning_domain_position) == (first["id"], 2)
        assert db.get(RoadmapEnrolment, enrolment_id).archived_at is None
    finally:
        db.close()
    monkeypatch.undo()
    assert _tracks(second["id"]) == [(other["id"], 1)]
    from tests.roadmap_helpers import delete_roadmap

    delete_roadmap(client, roadmap.json()["id"])


def test_deleting_a_domain_clears_its_members_positions(cleanup):
    from app.models.interview_question import InterviewQuestion

    subjects, domains = cleanup
    plain, kept = _domain("Plain"), _domain("Kept")
    a, b = _skill("A"), _skill("B")
    subjects.extend([a, b])
    _join(a["id"], plain["id"])
    _join(b["id"], kept["id"])

    # The second Domain has history of its own, so deleting it leaves a tombstone.
    db = TestingSessionLocal()
    try:
        db.add(InterviewQuestion(round_type="TECHNICAL", question_text="Say it", learning_domain_id=kept["id"]))
        db.commit()
    finally:
        db.close()

    assert client.delete(f"{API}/{plain['id']}").json()["outcome"] == "deleted"
    assert client.delete(f"{API}/{kept['id']}").json()["outcome"] == "tombstoned"
    assert _position(a["id"]) is None and _position(b["id"]) is None


def test_put_order_saves_the_learners_order(cleanup):
    subjects, domains = cleanup
    domain = _domain()
    domains.append(domain)
    a, b, c = _skill("A"), _skill("B"), _skill("C")
    subjects.extend([a, b, c])
    for s in (a, b, c):
        _join(s["id"], domain["id"])

    res = client.put(f"{API}/{domain['id']}/order", json={"subject_ids": [c["id"], a["id"], b["id"]]})

    assert res.status_code == 200, res.text
    assert [(t["id"], t["position"]) for t in res.json()["tracks"]] == [(c["id"], 1), (a["id"], 2), (b["id"], 3)]
    assert _tracks(domain["id"]) == [(c["id"], 1), (a["id"], 2), (b["id"], 3)]


def test_put_order_with_a_wrong_set_is_a_422(cleanup):
    subjects, domains = cleanup
    domain, elsewhere = _domain(), _domain("Elsewhere")
    domains.extend([domain, elsewhere])
    a, b, x = _skill("A"), _skill("B"), _skill("X")
    subjects.extend([a, b, x])
    _join(a["id"], domain["id"])
    _join(b["id"], domain["id"])
    _join(x["id"], elsewhere["id"])
    before = _tracks(domain["id"])

    for ids in ([a["id"]], [a["id"], b["id"], 987654321], [a["id"], b["id"], b["id"]],
                [a["id"], x["id"]], []):
        res = client.put(f"{API}/{domain['id']}/order", json={"subject_ids": ids})
        assert res.status_code == 422, f"{ids}: {res.status_code} {res.text}"
    assert client.put(f"{API}/{domain['id']}/order", json={"subject_ids": [a["id"]], "extra": 1}).status_code == 422
    assert _tracks(domain["id"]) == before


def test_put_order_on_an_unknown_domain_is_a_404():
    assert client.put(f"{API}/987654321/order", json={"subject_ids": []}).status_code == 404


def test_put_order_on_a_tombstone_is_a_409(cleanup):
    _, domains = cleanup
    domain = _domain("Retired")
    db = TestingSessionLocal()
    try:
        row = db.get(LearningDomain, domain["id"])
        row.deleted_at = row.created_at
        db.commit()
    finally:
        db.close()
    res = client.put(f"{API}/{domain['id']}/order", json={"subject_ids": []})
    assert res.status_code == 409, res.text


def test_a_member_with_no_position_sorts_after_the_positioned_ones(cleanup):
    from sqlalchemy import text

    subjects, domains = cleanup
    domain = _domain()
    domains.append(domain)
    a, b, c = _skill("A"), _skill("B"), _skill("C")
    subjects.extend([a, b, c])
    for s in (a, b, c):
        _join(s["id"], domain["id"])
    db = TestingSessionLocal()
    try:
        db.execute(text("UPDATE subjects SET learning_domain_position = NULL WHERE id = :id"), {"id": a["id"]})
        db.commit()
    finally:
        db.close()
    assert _tracks(domain["id"]) == [(b["id"], 2), (c["id"], 3), (a["id"], None)]


def test_two_joins_at_once_take_different_positions(tmp_path, monkeypatch):
    """Each join takes MAX + 1 in one statement under SQLite's single writer lock, so two
    joins arriving together never share a number.

    The overlap is forced, not left to chance (CP1 M5): the first join holds its transaction
    open, uncommitted, until the second has started. A join that read MAX in one statement and
    wrote in another would read the committed MAX there and take the same number."""
    import time

    from app.services.learning_domain_service import LearningDomainService

    real_join = LearningDomainService._join
    first_in = threading.Event()

    def join_and_hold(self, subject, domain_id):
        real_join(self, subject, domain_id)
        if not first_in.is_set():
            first_in.set()
            time.sleep(0.5)

    monkeypatch.setattr(LearningDomainService, "_join", join_and_hold)

    path = tmp_path / "data" / "exam_simulator.db"
    path.parent.mkdir()
    engine = _point_engine_at(path, monkeypatch)
    _prepare()
    make = sessionmaker(bind=engine)
    db = make()
    domain = LearningDomain(name="Race")
    db.add(domain)
    db.flush()
    first = Subject(name="First", slug="first", learning_domain_id=domain.id, learning_domain_position=1)
    racers = [Subject(name=f"Racer {i}", slug=f"racer-{i}") for i in range(2)]
    db.add_all([first, *racers])
    db.commit()
    domain_id, racer_ids = domain.id, [r.id for r in racers]
    db.close()

    errors = []

    def join(subject_id, after_first):
        session = make()
        try:
            if after_first:
                assert first_in.wait(10), "the first join never started"
            LearningDomainService(session).set_track_domain(subject_id, domain_id)
        except Exception as exc:  # reported below
            errors.append(exc)
        finally:
            session.close()

    threads = [threading.Thread(target=join, args=(sid, i == 1)) for i, sid in enumerate(racer_ids)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    try:
        assert not errors, errors
        positions = sorted(p for (p,) in _rows(
            path, "SELECT learning_domain_position FROM subjects WHERE learning_domain_id = ?", domain_id
        ))
        assert positions == [1, 2, 3]
    finally:
        engine.dispose()


def _stale_members_once(monkeypatch, stale: set) -> None:
    """The membership check sees `stale` the first time, as if another write landed just after it."""
    from app.services.learning_domain_service import LearningDomainService

    real = LearningDomainService._members
    calls = {"n": 0}

    def members(self, domain_id):
        calls["n"] += 1
        return set(stale) if calls["n"] == 1 else real(self, domain_id)

    monkeypatch.setattr(LearningDomainService, "_members", members)


def test_an_order_naming_a_preparation_that_left_meanwhile_is_a_409_and_changes_nothing(cleanup, monkeypatch):
    """CP1 M1: membership was checked outside the write, so a leave landing between the check
    and the write kept a stray position on a preparation no longer in the Domain."""
    subjects, domains = cleanup
    domain = _domain()
    domains.append(domain)
    a, b = _skill("Order A"), _skill("Order B")
    subjects.extend([a, b])
    _join(a["id"], domain["id"])
    _join(b["id"], domain["id"])
    _join(b["id"], None)
    _stale_members_once(monkeypatch, {a["id"], b["id"]})

    res = client.put(f"{API}/{domain['id']}/order", json={"subject_ids": [b["id"], a["id"]]})
    assert res.status_code == 409, res.text
    assert _position(b["id"]) is None
    assert _position(a["id"]) == 1


def test_an_order_missing_a_preparation_that_joined_meanwhile_is_a_409_and_changes_nothing(cleanup, monkeypatch):
    subjects, domains = cleanup
    domain = _domain()
    domains.append(domain)
    a, b, c = _skill("Order A"), _skill("Order B"), _skill("Order C")
    subjects.extend([a, b, c])
    for s in (a, b, c):
        _join(s["id"], domain["id"])
    _stale_members_once(monkeypatch, {a["id"], b["id"]})

    res = client.put(f"{API}/{domain['id']}/order", json={"subject_ids": [b["id"], a["id"]]})
    assert res.status_code == 409, res.text
    assert _tracks(domain["id"]) == [(a["id"], 1), (b["id"], 2), (c["id"], 3)]
