# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Every unfinished session of a preparation (Domain navigation Phase 3, D18, Task 3b).

`GET /subjects/{id}/sessions/unfinished` lists every in-progress or paused learner
session the preparation may own, with no time bound, so Domain Home's Pick up here
drops none. Ownership (R7): a real `subject_id` decides alone; a NULL one is
attributed by the certification string only when exactly one preparation claims it
and it is not the engine's default "General", and is otherwise `uncertain`, listed
for every claimant. `resumable` uses Home's 3-day rule and `time_up` the server's
clock. Home's own answer is unchanged.

Older data can hold two preparations with one certification string; the API no
longer makes them, so those rows are inserted directly into the test database.
"""
import uuid
from datetime import timedelta

import pytest

from app.core.timeutils import utc_now_naive
from app.models.exam_session import ExamMode, ExamSession, ExamStatus
from app.models.subject import Subject, SubjectKind
from tests.conftest import TestingSessionLocal
from tests.roadmap_helpers import delete_subject


def _tag() -> str:
    return uuid.uuid4().hex[:10]


@pytest.fixture
def rows():
    """Preparations and sessions inserted directly, removed afterwards."""
    made = {"subjects": [], "sessions": []}

    def subject(kind=SubjectKind.CERTIFICATION, certification=None, archived=False) -> int:
        db = TestingSessionLocal()
        try:
            name = f"Unfinished {_tag()}"
            row = Subject(name=name, slug=name.lower().replace(" ", "-"), kind=kind,
                          certification=certification, is_archived=archived)
            db.add(row)
            db.commit()
            made["subjects"].append(row.id)
            return row.id
        finally:
            db.close()

    def session(*, subject_id=None, certification=None, kind="mock", status=ExamStatus.IN_PROGRESS,
                source="learner", days_ago=0.0, seconds_ago=None, minutes=None, answered=0, total=10) -> int:
        db = TestingSessionLocal()
        try:
            started = utc_now_naive() - (timedelta(seconds=seconds_ago) if seconds_ago is not None
                                         else timedelta(days=days_ago))
            row = ExamSession(
                title=f"Session {_tag()}", exam_mode=ExamMode.TIMED if minutes else ExamMode.PRACTICE,
                status=status, certification=certification, session_kind=kind, subject_id=subject_id,
                source=source, total_questions=total, answered_questions=answered,
                time_allowed_seconds=minutes * 60 if minutes else None, question_ids_order=[],
                start_time=started,
            )
            if status == ExamStatus.COMPLETED:
                row.end_time, row.score_percentage, row.is_passed = started, 50.0, "failed"
            db.add(row)
            db.commit()
            made["sessions"].append(row.id)
            return row.id
        finally:
            db.close()

    yield subject, session

    db = TestingSessionLocal()
    try:
        for sid in made["sessions"]:
            row = db.get(ExamSession, sid)
            if row is not None:
                db.delete(row)
        db.commit()
        for sid in made["subjects"]:
            row = db.get(Subject, sid)
            if row is not None:
                db.delete(row)
        db.commit()
    finally:
        db.close()


def _unfinished(client, subject_id: int) -> list:
    res = client.get(f"/api/v1/subjects/{subject_id}/sessions/unfinished")
    assert res.status_code == 200, res.text
    return res.json()


def _by_id(listed: list) -> dict:
    return {row["session_id"]: row for row in listed}


def test_lists_every_unfinished_learner_session_newest_first_with_no_time_bound(client, rows):
    subject, session = rows
    a = subject()
    old_mock = session(subject_id=a, days_ago=10)
    paused = session(subject_id=a, days_ago=1, status=ExamStatus.PAUSED)
    drill = session(subject_id=a, kind="drill", days_ago=0)

    listed = _unfinished(client, a)

    assert [r["session_id"] for r in listed] == [drill, paused, old_mock]
    assert [r["status"] for r in listed] == ["in_progress", "paused", "in_progress"]
    assert [r["session_kind"] for r in listed] == ["drill", "mock", "mock"]
    assert all(r["ownership"] == "recorded" and r["possible_subject_ids"] == [a] and r["subject_id"] == a
               for r in listed)


def test_resumable_is_true_only_within_the_three_day_rule(client, rows):
    subject, session = rows
    a = subject()
    old_mock = session(subject_id=a, days_ago=10)
    paused = session(subject_id=a, days_ago=1, status=ExamStatus.PAUSED)
    drill = session(subject_id=a, kind="drill", days_ago=0)

    resumable = {r["session_id"]: r["resumable"] for r in _unfinished(client, a)}
    assert resumable == {old_mock: False, paused: True, drill: True}

    home = client.get("/api/v1/home").json()
    mine = next(s for s in home["per_subject"] if s["subject_id"] == a)
    assert mine["resumable"]["session_id"] == drill


def test_completed_test_source_and_other_preparations_sessions_are_not_listed(client, rows):
    subject, session = rows
    a, b = subject(), subject()
    kept = session(subject_id=a)
    session(subject_id=a, status=ExamStatus.COMPLETED)
    session(subject_id=a, source="test")
    session(subject_id=b)

    assert [r["session_id"] for r in _unfinished(client, a)] == [kept]


def test_a_skill_can_own_an_unfinished_drill_and_it_is_listed(client):
    made = client.post("/api/v1/subjects", json={"name": f"Skill drill {_tag()}", "kind": "skill"})
    assert made.status_code == 201, made.text
    skill = made.json()
    try:
        question = client.post("/api/v1/questions", json={
            "text": f"A skill's own question {_tag()}", "question_type": "single_choice",
            "subject_id": skill["id"],
            "options": [{"option_text": "Yes", "is_correct": True, "order_index": 0},
                        {"option_text": "No", "is_correct": False, "order_index": 1}],
        })
        assert question.status_code == 201, question.text
        drill = client.post("/api/v1/exams", json={
            "title": "Skill drill", "exam_mode": "practice", "total_questions": 1, "subject_id": skill["id"],
        })
        assert drill.status_code == 201, drill.text

        [row] = _unfinished(client, skill["id"])
        assert row["session_id"] == drill.json()["id"]
        assert (row["ownership"], row["subject_id"], row["possible_subject_ids"]) == ("recorded", skill["id"], [skill["id"]])
        assert row["session_kind"] == "drill"
    finally:
        delete_subject(client, skill["id"], skill["name"])


def test_an_unknown_preparation_is_a_404_and_one_with_no_sessions_lists_none(client, rows):
    subject, _ = rows
    assert client.get("/api/v1/subjects/987654321/sessions/unfinished").status_code == 404
    assert _unfinished(client, subject()) == []


def test_time_up_is_true_only_for_a_timed_paper_whose_clock_has_run_out(client, rows):
    subject, session = rows
    a = subject()
    untimed = session(subject_id=a, kind="drill", days_ago=10)
    running = session(subject_id=a, minutes=60, seconds_ago=60)
    expired = session(subject_id=a, minutes=60, seconds_ago=3700)

    listed = _by_id(_unfinished(client, a))

    assert (listed[untimed]["time_up"], listed[untimed]["seconds_remaining"]) == (False, None)
    assert listed[running]["time_up"] is False and 3500 <= listed[running]["seconds_remaining"] <= 3540
    assert (listed[expired]["time_up"], listed[expired]["seconds_remaining"]) == (True, 0)
    assert listed[running]["time_allowed_seconds"] == 3600

    # The same clock as Home's: its resumable is the newest (the running paper), with
    # the same time left.
    home = next(s for s in client.get("/api/v1/home").json()["per_subject"] if s["subject_id"] == a)
    assert home["resumable"]["session_id"] == running
    assert abs(home["resumable"]["seconds_remaining"] - listed[running]["seconds_remaining"]) <= 2


# ---- ownership (R7) ----------------------------------------------------------------------------


def test_a_real_subject_id_decides_alone(client, rows):
    subject, session = rows
    x = f"X{_tag()}"
    a, b = subject(certification=x), subject(certification=x)
    sid = session(subject_id=a, certification=x)

    mine = _by_id(_unfinished(client, a))
    assert mine[sid]["ownership"] == "recorded" and mine[sid]["possible_subject_ids"] == [a]
    assert sid not in _by_id(_unfinished(client, b))


def test_a_null_subject_id_with_one_claimant_is_attributed_by_certification(client):
    y = f"Y{_tag()}"
    made = client.post("/api/v1/subjects", json={
        "name": f"Claimant {y}", "kind": "certification", "certification": y,
        "pass_mark": 80, "exam_question_count": 1, "exam_minutes": 60,
    })
    assert made.status_code == 201, made.text
    a = made.json()
    try:
        question = client.post("/api/v1/questions", json={
            "text": f"Question for {y}", "question_type": "single_choice", "certification": y,
            "options": [{"option_text": "Yes", "is_correct": True, "order_index": 0},
                        {"option_text": "No", "is_correct": False, "order_index": 1}],
        })
        assert question.status_code == 201, question.text
        started = client.post("/api/v1/exams", json={
            "title": "Certification only", "exam_mode": "practice", "total_questions": 1, "certification": y,
        })
        assert started.status_code == 201, started.text
        assert started.json()["subject_id"] is None

        row = _by_id(_unfinished(client, a["id"]))[started.json()["id"]]
        assert (row["ownership"], row["subject_id"], row["possible_subject_ids"]) == ("certification", None, [a["id"]])
    finally:
        delete_subject(client, a["id"], a["name"])


def test_a_null_subject_id_with_duplicate_claimants_is_uncertain_for_each(client, rows):
    subject, session = rows
    x = f"X{_tag()}"
    a, b = subject(certification=x), subject(certification=x, archived=True)
    sid = session(certification=x)

    for owner in (a, b):
        row = _by_id(_unfinished(client, owner))[sid]
        assert (row["ownership"], row["subject_id"], row["possible_subject_ids"]) == ("uncertain", None, sorted([a, b]))


def test_a_general_session_is_uncertain_even_with_one_claimant(client, rows):
    from app.services.exam_engine import GENERIC_CERTIFICATION

    assert GENERIC_CERTIFICATION == "General"
    subject, session = rows
    db = TestingSessionLocal()
    try:
        others = db.query(Subject).filter(Subject.certification == GENERIC_CERTIFICATION).count()
    finally:
        db.close()
    assert others == 0, "the test needs to be the only claimant of the default string"
    a = subject(certification=GENERIC_CERTIFICATION)
    sid = session(certification=GENERIC_CERTIFICATION)

    row = _by_id(_unfinished(client, a))[sid]
    assert (row["ownership"], row["possible_subject_ids"]) == ("uncertain", [a])


def test_a_null_subject_id_session_is_not_listed_for_a_preparation_with_another_string(client, rows):
    subject, session = rows
    x, z = f"X{_tag()}", f"Z{_tag()}"
    subject(certification=x)
    c = subject(certification=z)
    skill = subject(kind=SubjectKind.SKILL)
    sid = session(certification=x)

    assert sid not in _by_id(_unfinished(client, c))
    assert sid not in _by_id(_unfinished(client, skill))


def test_session_belongs_to_is_unchanged(client, rows):
    subject, session = rows
    x = f"X{_tag()}"
    a, b = subject(certification=x), subject(certification=x)

    def mock_counts():
        return tuple(client.get(f"/api/v1/subjects/{s}").json()["readiness"]["mock_count"] for s in (a, b))

    before = mock_counts()
    session(certification=x, status=ExamStatus.COMPLETED)
    assert mock_counts() == (before[0] + 1, before[1] + 1)


def test_time_allowed_seconds_and_started_at_match_the_exam_detail(client, rows):
    subject, session = rows
    a = subject()
    sid = session(subject_id=a, minutes=45, seconds_ago=120, answered=3, total=20)

    row = _by_id(_unfinished(client, a))[sid]
    detail = client.get(f"/api/v1/exams/{sid}").json()
    assert row["time_allowed_seconds"] == detail["time_allowed_seconds"] == 2700
    assert row["started_at"] == detail["start_time"]
    assert row["answered"] == detail["answered_questions"] == 3
    assert row["total"] == detail["total_questions"] == 20


def test_home_resumable_is_unchanged(client, rows):
    """Home keeps its own rule: the newest unfinished session within 3 days, owned by
    `session_belongs_to` (so a session filed under another preparation with the same
    string still counts there, as before), one per preparation."""
    subject, session = rows
    x = f"X{_tag()}"
    a, b = subject(certification=x), subject(certification=x)
    session(subject_id=a, days_ago=10)
    filed_under_b = session(subject_id=b, certification=x, days_ago=0.5)
    session(subject_id=a, days_ago=1)

    home = {s["subject_id"]: s["resumable"] for s in client.get("/api/v1/home").json()["per_subject"]}
    assert home[a]["session_id"] == filed_under_b
    assert set(home[a]) == {"session_id", "title", "session_kind", "answered", "total",
                            "seconds_remaining", "started_at"}
    # ...while the unfinished read keeps the real subject_id's decision.
    assert filed_under_b not in _by_id(_unfinished(client, a))


def test_a_session_with_no_start_time_is_listed_with_no_clock_not_a_500(client, rows):
    """CP1 M2: no app path writes a NULL start_time, but an old or imported row can hold one.
    The read lists it (D18: none dropped), says nothing about its age or clock, and never fails."""
    subject, session = rows
    cert = subject()
    timed = session(subject_id=cert, minutes=60)
    db = TestingSessionLocal()
    try:
        db.get(ExamSession, timed).start_time = None
        db.commit()
    finally:
        db.close()

    row = _by_id(_unfinished(client, cert))[timed]
    assert row["started_at"] is None
    assert row["resumable"] is False
    assert row["time_up"] is False and row["seconds_remaining"] is None
