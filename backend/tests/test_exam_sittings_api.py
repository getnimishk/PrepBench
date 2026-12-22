# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Exam sittings through the API (Domain navigation Phase 3, plan §6, Task 2).

A certification records the real exam it sat; a mistake is fixed by a correction that
supersedes the entry, never by changing or removing it (there is no such route). The
list says which entries are in effect. Recording a sitting changes neither readiness
nor evidence. The database rules under this are pinned in test_exam_sittings_db.py.
"""
import uuid
from datetime import date, timedelta

import pytest

from app.core.timeutils import local_today
from tests.roadmap_helpers import delete_subject


def _tag() -> str:
    return uuid.uuid4().hex[:8]


@pytest.fixture
def made(client):
    """Preparations made by a test, deleted afterwards."""
    subjects = []

    def make(kind: str = "certification") -> dict:
        body = {"name": f"Sittings {kind} {_tag()}", "kind": kind}
        if kind == "certification":
            body.update(pass_mark=80, exam_question_count=40, exam_minutes=60)
        res = client.post("/api/v1/subjects", json=body)
        assert res.status_code == 201, res.text
        subjects.append(res.json())
        return res.json()

    yield make
    for subject in subjects:
        delete_subject(client, subject["id"], subject["name"])


def _url(subject_id: int) -> str:
    return f"/api/v1/subjects/{subject_id}/sittings"


def _record(client, subject_id: int, **body):
    body.setdefault("sat_on", "2026-11-01")
    body.setdefault("result", "passed")
    return client.post(_url(subject_id), json=body)


def test_a_certification_records_and_lists_its_sittings_newest_first(client, made):
    cert = made()
    first = _record(client, cert["id"], sat_on="2026-10-01", result="failed", note="Ran out of time")
    assert first.status_code == 201, first.text
    second = _record(client, cert["id"], sat_on="2026-11-01", result="passed", valid_until="2028-11-01")
    assert second.status_code == 201, second.text
    same_day = _record(client, cert["id"], sat_on="2026-11-01", result="failed")
    assert same_day.status_code == 201, same_day.text

    body = second.json()
    assert body["subject_id"] == cert["id"]
    assert body["sat_on"] == "2026-11-01" and body["result"] == "passed" and body["valid_until"] == "2028-11-01"
    assert body["supersedes_id"] is None and body["note"] is None
    assert body["effective"] is True and body["superseded_by_id"] is None and body["corrected_on"] is None

    listed = client.get(_url(cert["id"]))
    assert listed.status_code == 200, listed.text
    assert [s["id"] for s in listed.json()] == [same_day.json()["id"], second.json()["id"], first.json()["id"]]
    assert listed.json()[2]["note"] == "Ran out of time"


def test_a_skill_cannot_record_a_sitting_and_lists_none(client, made):
    skill = made("skill")
    refused = _record(client, skill["id"])
    assert refused.status_code == 400, refused.text
    assert "certification" in refused.json()["detail"]
    listed = client.get(_url(skill["id"]))
    assert listed.status_code == 200 and listed.json() == []


def test_an_unknown_preparation_is_a_404_on_both_routes(client):
    assert client.get(_url(987654321)).status_code == 404
    assert _record(client, 987654321).status_code == 404


def test_no_route_changes_or_deletes_a_sitting(client, made):
    cert = made()
    sitting = _record(client, cert["id"], note="As recorded").json()
    for method in ("PUT", "PATCH", "DELETE"):
        for path in (_url(cert["id"]), f"{_url(cert['id'])}/{sitting['id']}"):
            res = client.request(method, path, json={"note": "changed", "result": "failed"})
            assert res.status_code in (404, 405), f"{method} {path} -> {res.status_code}"
    [row] = client.get(_url(cert["id"])).json()
    assert row == sitting


def test_a_correction_supersedes_and_the_original_stays_as_corrected(client, made):
    cert = made()
    original = _record(client, cert["id"], sat_on="2026-11-01", result="failed").json()
    correction = _record(client, cert["id"], sat_on="2026-11-01", result="passed", supersedes_id=original["id"])
    assert correction.status_code == 201, correction.text
    assert correction.json()["supersedes_id"] == original["id"]

    by_id = {s["id"]: s for s in client.get(_url(cert["id"])).json()}
    assert by_id[original["id"]]["effective"] is False
    assert by_id[original["id"]]["superseded_by_id"] == correction.json()["id"]
    assert by_id[original["id"]]["corrected_on"] == local_today().isoformat()
    assert by_id[original["id"]]["result"] == "failed"
    assert by_id[correction.json()["id"]]["effective"] is True
    assert by_id[correction.json()["id"]]["corrected_on"] is None


def test_a_chain_a_b_c_leaves_only_c_effective(client, made):
    cert = made()
    a = _record(client, cert["id"], result="failed").json()
    b = _record(client, cert["id"], result="passed", supersedes_id=a["id"]).json()
    c = _record(client, cert["id"], result="passed", valid_until="2028-11-01", supersedes_id=b["id"]).json()
    effective = {s["id"]: s["effective"] for s in client.get(_url(cert["id"])).json()}
    assert effective == {a["id"]: False, b["id"]: False, c["id"]: True}


def test_correcting_a_again_after_b_is_a_409_and_changes_nothing(client, made):
    cert = made()
    a = _record(client, cert["id"], result="failed").json()
    _record(client, cert["id"], result="passed", supersedes_id=a["id"])
    before = client.get(_url(cert["id"])).json()

    again = _record(client, cert["id"], result="failed", supersedes_id=a["id"])

    assert again.status_code == 409, again.text
    assert "already corrected: correct the newer entry" in again.json()["detail"]
    assert client.get(_url(cert["id"])).json() == before


def test_a_correction_naming_another_preparations_sitting_is_a_404(client, made):
    a, b = made(), made()
    theirs = _record(client, a["id"]).json()
    res = _record(client, b["id"], supersedes_id=theirs["id"])
    assert res.status_code == 404, res.text
    unknown = _record(client, b["id"], supersedes_id=987654321)
    assert unknown.status_code == 404
    assert res.json()["detail"] == unknown.json()["detail"].replace("987654321", str(theirs["id"]))
    assert client.get(_url(b["id"])).json() == []


def test_two_simultaneous_corrections_end_as_one_row_and_one_409(client, made, monkeypatch):
    """The second of two corrections arriving together finds no superseding row, as
    the lookup ran before the first committed; its insert then hits the unique key.
    Reproduced by making the lookup see "none" once."""
    from app.services import exam_sitting_service

    cert = made()
    a = _record(client, cert["id"], result="failed").json()
    assert _record(client, cert["id"], result="passed", supersedes_id=a["id"]).status_code == 201

    real = exam_sitting_service.ExamSittingService._superseded_by
    calls = {"n": 0}

    def sees_none_the_first_time(self, sitting_id):
        calls["n"] += 1
        return None if calls["n"] == 1 else real(self, sitting_id)

    monkeypatch.setattr(exam_sitting_service.ExamSittingService, "_superseded_by", sees_none_the_first_time)
    late = _record(client, cert["id"], result="failed", supersedes_id=a["id"])

    assert late.status_code == 409, late.text
    assert "already corrected: correct the newer entry" in late.json()["detail"]
    assert calls["n"] == 2, "the insert should have collided and the row been re-read"
    rows = client.get(_url(cert["id"])).json()
    assert len(rows) == 2
    assert [s["supersedes_id"] for s in rows].count(a["id"]) == 1


@pytest.mark.parametrize("body", [
    {"sat_on": "2026-11-01", "result": "failed", "valid_until": "2028-11-01"},
    {"sat_on": "2026-11-01", "result": "passed", "valid_until": "2026-11-01"},
    {"sat_on": "2026-11-01", "result": "passed", "valid_until": "2026-10-31"},
    {"sat_on": "2099-01-01", "result": "passed"},
    {"sat_on": "2026-11-01", "result": "passed", "subject_id": 1},
    {"sat_on": "2026-11-01", "result": "passed", "score": 91},
    {"sat_on": "2026-11-01", "result": "passed", "note": "x" * 301},
    {"sat_on": "2026-11-01", "result": "pending"},
    {"result": "passed"},
])
def test_the_body_rules_are_422s(client, made, body):
    cert = made()
    res = client.post(_url(cert["id"]), json=body)
    assert res.status_code == 422, res.text
    assert client.get(_url(cert["id"])).json() == []


def test_a_note_of_exactly_300_characters_is_kept(client, made):
    cert = made()
    res = _record(client, cert["id"], note="x" * 300)
    assert res.status_code == 201, res.text
    assert res.json()["note"] == "x" * 300


def test_sat_on_is_accepted_up_to_tomorrow_utc_and_refused_the_day_after(client, made, monkeypatch):
    from app.services import exam_sitting_service

    frozen = date(2026, 12, 31)
    monkeypatch.setattr(exam_sitting_service, "utc_today", lambda: frozen)
    cert = made()

    for day in (frozen - timedelta(days=400), frozen, frozen + timedelta(days=1)):
        res = _record(client, cert["id"], sat_on=day.isoformat())
        assert res.status_code == 201, f"{day}: {res.text}"
    too_late = _record(client, cert["id"], sat_on=(frozen + timedelta(days=2)).isoformat())
    assert too_late.status_code == 422, too_late.text
    assert len(client.get(_url(cert["id"])).json()) == 3


def test_a_sitting_changes_neither_readiness_nor_evidence(client, made):
    cert = made()

    def readiness_and_evidence():
        subject = client.get(f"/api/v1/subjects/{cert['id']}")
        evidence = client.get("/api/v1/evidence", params={"subject_id": cert["id"]})
        assert subject.status_code == 200 and evidence.status_code == 200
        return subject.json()["readiness"], evidence.json()

    before = readiness_and_evidence()
    assert _record(client, cert["id"], result="passed", valid_until="2028-11-01").status_code == 201
    assert readiness_and_evidence() == before


def test_the_too_late_answer_names_the_limit_it_applies(client, made, monkeypatch):
    """Audit M1: tomorrow (UTC) is accepted, so the refusal can't say "in the future"."""
    from app.services import exam_sitting_service

    frozen = date(2026, 12, 31)
    monkeypatch.setattr(exam_sitting_service, "utc_today", lambda: frozen)
    cert = made()
    res = _record(client, cert["id"], sat_on=(frozen + timedelta(days=2)).isoformat())
    assert res.status_code == 422, res.text
    assert res.json()["detail"] == "The date sat cannot be later than tomorrow (UTC)."


def test_a_preparation_deleted_while_its_sitting_is_saved_is_a_404_not_a_500(client, made, monkeypatch):
    """CP1 M4: the insert fails on the foreign key when the preparation went away after it
    was read. Reproduced by reading a preparation that no longer exists."""
    from app.models.subject import Subject, SubjectKind
    from app.services import exam_sitting_service

    gone = Subject(id=987654, name="Gone", kind=SubjectKind.CERTIFICATION)
    monkeypatch.setattr(exam_sitting_service.ExamSittingService, "_require", lambda self, subject_id: gone)
    res = client.post(_url(987654), json={"sat_on": "2026-11-01", "result": "passed"})
    assert res.status_code == 404, res.text
