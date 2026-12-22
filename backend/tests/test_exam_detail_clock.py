# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
The server's one definition of "out of time" (Domain navigation Phase 3, R8, Task 3b).

`GET /exams/{id}` and `POST /exams/{id}/finish` report `seconds_remaining` and
`time_up` from `session_clock`, the same helper Home's resumable and the unfinished
read use: wall clock from `start_time` against `time_allowed_seconds`, `time_up` at
the deadline. The 30-second save grace is unchanged: a save arriving up to 30 s after
the deadline is accepted, while the detail already says `time_up`. Time is moved by
setting the row's `start_time` back, as test_mock_exam.py does.
"""
import uuid
from datetime import timedelta

import pytest

from app.core.timeutils import utc_now_naive
from app.models.exam_session import ExamSession
from app.services.exam_engine import ANSWER_GRACE_SECONDS
from tests.conftest import TestingSessionLocal
from tests.roadmap_helpers import delete_subject


@pytest.fixture
def paper(client):
    """A certification with one question, and a factory for its papers."""
    tag = uuid.uuid4().hex[:10]
    made = client.post("/api/v1/subjects", json={
        "name": f"Clock {tag}", "kind": "certification", "certification": f"Clock{tag}",
        "pass_mark": 80, "exam_question_count": 1, "exam_minutes": 60,
    })
    assert made.status_code == 201, made.text
    subject = made.json()
    question = client.post("/api/v1/questions", json={
        "text": f"Clock question {tag}", "question_type": "single_choice", "subject_id": subject["id"],
        "options": [{"option_text": "Yes", "is_correct": True, "order_index": 0},
                    {"option_text": "No", "is_correct": False, "order_index": 1}],
    })
    assert question.status_code == 201, question.text

    def start(minutes=60, mode="timed") -> int:
        res = client.post("/api/v1/exams", json={
            "title": "Clock", "exam_mode": mode, "total_questions": 1, "subject_id": subject["id"],
            "time_allowed_minutes": minutes,
        })
        assert res.status_code == 201, res.text
        return res.json()["id"]

    yield start, question.json()
    delete_subject(client, subject["id"], subject["name"])


def _started_ago(session_id: int, seconds: float) -> None:
    db = TestingSessionLocal()
    try:
        row = db.get(ExamSession, session_id)
        row.start_time = utc_now_naive() - timedelta(seconds=seconds)
        db.commit()
    finally:
        db.close()


def _clock(client, session_id: int):
    res = client.get(f"/api/v1/exams/{session_id}")
    assert res.status_code == 200, res.text
    return res.json()["seconds_remaining"], res.json()["time_up"]


def test_detail_reports_time_left_then_time_up_by_the_servers_clock(client, paper):
    start, _ = paper
    sid = start(minutes=1)
    _started_ago(sid, 60 - 5)
    remaining, up = _clock(client, sid)
    assert up is False and 1 <= remaining <= 5

    _started_ago(sid, 61)
    assert _clock(client, sid) == (0, True)


def test_detail_time_up_agrees_with_the_unfinished_read_and_home(client, paper):
    start, _ = paper
    sid = start(minutes=60)
    _started_ago(sid, 3600 + 5)
    detail = client.get(f"/api/v1/exams/{sid}").json()
    subject_id = detail["subject_id"]
    unfinished = next(r for r in client.get(f"/api/v1/subjects/{subject_id}/sessions/unfinished").json()
                      if r["session_id"] == sid)
    home = next(s for s in client.get("/api/v1/home").json()["per_subject"] if s["subject_id"] == subject_id)

    assert (detail["seconds_remaining"], detail["time_up"]) == (0, True)
    assert (unfinished["seconds_remaining"], unfinished["time_up"]) == (0, True)
    assert home["resumable"]["session_id"] == sid and home["resumable"]["seconds_remaining"] == 0


def test_an_untimed_paper_is_never_time_up(client, paper):
    start, _ = paper
    sid = start(mode="practice", minutes=None)
    assert _clock(client, sid) == (None, False)
    _started_ago(sid, 30 * 24 * 3600)
    assert _clock(client, sid) == (None, False)


def test_finish_returns_the_clock_too(client, paper):
    start, _ = paper
    sid = start(minutes=60)
    _started_ago(sid, 600)
    finished = client.post(f"/api/v1/exams/{sid}/finish")
    assert finished.status_code == 200, finished.text
    body = finished.json()
    assert body["time_up"] is False and 2900 <= body["seconds_remaining"] <= 3000


def test_the_save_grace_is_unchanged(client, paper):
    """A save that arrives 10 s after the deadline is accepted, whenever it left; one
    that arrives 31 s after is refused. The detail says time_up from the deadline."""
    start, question = paper
    sid = start(minutes=1)
    answer = {"question_id": question["id"], "selected_option_ids": [question["options"][0]["id"]]}
    assert ANSWER_GRACE_SECONDS == 30

    _started_ago(sid, 60 + 10)
    assert _clock(client, sid) == (0, True)
    late = client.post(f"/api/v1/exams/{sid}/answer", json=answer)
    assert late.status_code == 200, late.text

    _started_ago(sid, 60 + 31)
    too_late = client.post(f"/api/v1/exams/{sid}/answer", json=answer)
    assert too_late.status_code == 400, too_late.text
    assert "Time is up" in too_late.json()["detail"]


def _no_start(session_id: int) -> None:
    db = TestingSessionLocal()
    try:
        db.get(ExamSession, session_id).start_time = None
        db.commit()
    finally:
        db.close()


def test_a_timed_paper_with_no_recorded_start_opens_and_takes_answers(client, paper):
    """Pick up here lists a paper with no recorded start (an old or imported row): it is
    never timed out, so it opens with no clock and its answers save, rather than the
    detail failing validation and the save failing on a missing start."""
    start, question = paper
    sid = start(minutes=1)
    _no_start(sid)

    res = client.get(f"/api/v1/exams/{sid}")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["start_time"] is None
    assert (body["seconds_remaining"], body["time_up"]) == (None, False)

    yes = next(o for o in question["options"] if o["is_correct"])
    saved = client.post(f"/api/v1/exams/{sid}/answer", json={
        "question_id": question["id"], "selected_option_ids": [yes["id"]],
    })
    assert saved.status_code == 200, saved.text
