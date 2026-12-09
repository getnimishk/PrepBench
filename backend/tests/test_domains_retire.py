# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Domains phase B, part 2: shared edits, retirement and the change log (spec v1.0 §6.5,
§6.6, §10.1 tests 5 and 6, §10.4 "a stale revision gets 409").

Two preparations, the spec's "Azure" and "ADF", use one roadmap. A shared edit names
the revision it was based on, and a stale one changes nothing. Deleting what holds
work offers Retire, which keeps everything; Restore brings it all back. Every shared
edit is logged with the preparation it was made from.
"""
import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models.roadmap import CurriculumChange, TopicDemonstration, TopicProgress
from tests.conftest import TestingSessionLocal
from tests.roadmap_helpers import delete_roadmap, delete_subject, demonstrate, set_progress, start_here

client = TestClient(app)

ANSWER = "A trigger starts a pipeline run on a schedule, a tumbling window or a storage event."


def _preparation(label: str) -> dict:
    made = client.post("/api/v1/subjects", json={"name": f"{label} {uuid.uuid4().hex[:8]}", "kind": "skill"})
    assert made.status_code == 201, made.text
    return made.json()


@pytest.fixture
def shared():
    """A roadmap with two topics, started in Azure and in ADF."""
    azure, adf = _preparation("Azure"), _preparation("ADF")
    made = client.post("/api/v1/roadmaps", json={"title": f"Pipelines {uuid.uuid4().hex[:6]}",
                                                  "subject_id": azure["id"]}).json()
    rid = made["id"]
    phase = client.post(f"/api/v1/roadmaps/{rid}/phases", json={"name": "Basics"}).json()["id"]
    topics = [
        client.post(f"/api/v1/roadmaps/{rid}/topics", json={
            "phase_id": phase, "title": title, "success_criteria": f"Explain {title.lower()}.", "estimated_hours": 2,
        }).json()["id"]
        for title in ("Triggers", "Activities")
    ]
    world = {
        "rid": rid, "phase": phase, "topics": topics, "title": made["title"],
        "azure": {"sid": azure["id"], "eid": made["enrolment_id"], "name": azure["name"]},
        "adf": {"sid": adf["id"], "eid": start_here(client, rid, adf["id"]), "name": adf["name"]},
    }
    yield world
    delete_roadmap(client, rid)
    delete_subject(client, azure["id"], azure["name"])
    delete_subject(client, adf["id"], adf["name"])


def _detail(rid: int, who: dict = None) -> dict:
    params = {"subject_id": who["sid"]} if who else {}
    res = client.get(f"/api/v1/roadmaps/{rid}", params=params)
    assert res.status_code == 200, res.text
    return res.json()


def _topic(rid: int, tid: int, who: dict = None) -> dict:
    return next(t for p in _detail(rid, who)["phases"] for t in p["topics"] if t["id"] == tid)


def _log(rid: int) -> list:
    db = TestingSessionLocal()
    try:
        return [
            (c.field, c.old_value, c.new_value, c.subject_id, c.topic_id)
            for c in db.query(CurriculumChange).filter(CurriculumChange.roadmap_id == rid).order_by(CurriculumChange.id)
        ]
    finally:
        db.close()


# ---- §6.5: revisions -----------------------------------------------------------------------------


def test_a_stale_topic_edit_gets_409_and_changes_nothing(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    as_azure, as_adf = {"subject_id": shared["azure"]["sid"]}, {"subject_id": shared["adf"]["sid"]}
    opened = _topic(rid, triggers)["revision"]

    first = client.patch(f"/api/v1/roadmaps/{rid}/topics/{triggers}", params=as_azure,
                         json={"title": "Triggers and schedules", "revision": opened})
    assert first.status_code == 200 and first.json()["revision"] == opened + 1
    stale = client.patch(f"/api/v1/roadmaps/{rid}/topics/{triggers}", params=as_adf,
                         json={"title": "Triggers, ADF's way", "revision": opened})

    assert stale.status_code == 409, stale.text
    assert "changed somewhere else" in stale.json()["detail"]
    assert _topic(rid, triggers)["title"] == "Triggers and schedules"


def test_a_topic_edit_needs_a_revision():
    assert client.patch("/api/v1/roadmaps/1/topics/1", json={"title": "x"}).status_code == 422


def test_a_stale_roadmap_or_phase_edit_gets_409(shared):
    rid, phase = shared["rid"], shared["phase"]
    opened = _detail(rid)["revision"]
    assert client.put(f"/api/v1/roadmaps/{rid}", json={"description": "Mine", "revision": opened}).status_code == 200
    assert client.put(f"/api/v1/roadmaps/{rid}", json={"description": "Theirs", "revision": opened}).status_code == 409
    assert _detail(rid)["description"] == "Mine"

    phase_rev = _detail(rid)["phases"][0]["revision"]
    assert client.put(f"/api/v1/roadmaps/{rid}/phases/{phase}",
                      json={"name": "Foundations", "revision": phase_rev}).status_code == 200
    assert client.put(f"/api/v1/roadmaps/{rid}/phases/{phase}",
                      json={"name": "Other", "revision": phase_rev}).status_code == 409
    assert _detail(rid)["phases"][0]["name"] == "Foundations"


def test_a_criterion_edit_moves_the_criterion_revision_on_and_keeps_old_snapshots(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    azure = shared["azure"]
    demonstrate(client, rid, azure["eid"], triggers, azure["sid"], response_text=ANSWER, self_grade="partial")
    topic = _topic(rid, triggers)
    edited = client.patch(f"/api/v1/roadmaps/{rid}/topics/{triggers}", params={"subject_id": azure["sid"]},
                          json={"success_criteria": "Compare trigger types.", "revision": topic["revision"]})
    assert edited.json()["criterion_revision"] == topic["criterion_revision"] + 1
    db = TestingSessionLocal()
    try:
        old = db.query(TopicDemonstration).filter(TopicDemonstration.topic_id == triggers).one()
        assert (old.criterion_text, old.criterion_revision) == ("Explain triggers.", 1)
    finally:
        db.close()


# ---- §6.5: the warning names the contexts, the log names the context ------------------------------


def test_the_detail_names_every_preparation_using_the_roadmap(shared):
    names = sorted([shared["azure"]["name"], shared["adf"]["name"]])
    assert _detail(shared["rid"])["used_by"] == names
    # A stopped enrolment with no link is no longer using it.
    adf = shared["adf"]
    assert client.delete(f"/api/v1/roadmaps/{shared['rid']}/associations",
                         params={"subject_id": adf["sid"]}).status_code == 204
    assert _detail(shared["rid"])["used_by"] == [shared["azure"]["name"]]


def test_every_shared_edit_is_logged_with_the_preparation_it_came_from(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    azure, adf = shared["azure"], shared["adf"]
    topic = _topic(rid, triggers)
    client.patch(f"/api/v1/roadmaps/{rid}/topics/{triggers}", params={"subject_id": azure["sid"]},
                 json={"success_criteria": "Compare trigger types.", "revision": topic["revision"]})
    client.post(f"/api/v1/roadmaps/{rid}/topics/{triggers}/retire", params={"subject_id": adf["sid"]})
    client.post(f"/api/v1/roadmaps/{rid}/topics/{triggers}/restore")

    log = [entry for entry in _log(rid) if entry[4] == triggers]
    assert log[-3:] == [
        ("success_criteria", "Explain triggers.", "Compare trigger types.", azure["sid"], triggers),
        ("retired", None, "Triggers", adf["sid"], triggers),
        ("restored", None, "Triggers", None, triggers),
    ]


def test_a_private_section_edit_is_not_logged_and_sharing_it_is(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    adf = shared["adf"]
    base = f"/api/v1/roadmaps/{rid}/topics/{triggers}/guide/sections"
    scope = {"subject_id": adf["sid"]}
    mine = client.post(base, params=scope, json={"title": "Mine", "body": "Notes.", "enrolment_id": adf["eid"]}).json()
    edited = client.put(f"{base}/{mine['id']}", params=scope,
                        json={"title": "Mine", "body": "Better notes.", "revision": mine["revision"]})
    assert edited.status_code == 200 and edited.json()["revision"] == mine["revision"] + 1
    assert [e for e in _log(rid) if e[0] == "body"] == []

    assert client.post(f"{base}/{mine['id']}/share", params=scope).status_code == 200
    assert ("shared", None, "Mine", adf["sid"], triggers) in _log(rid)


# ---- §6.6, test 5: deleting with work offers retirement ------------------------------------------


def test_5_deleting_with_work_offers_retirement(shared):
    rid, (triggers, activities) = shared["rid"], shared["topics"]
    azure, adf = shared["azure"], shared["adf"]
    set_progress(client, rid, azure["eid"], triggers, azure["sid"], status="in_progress")
    demonstrate(client, rid, adf["eid"], triggers, adf["sid"], response_text=ANSWER, self_grade="yes")

    preview = client.get(f"/api/v1/roadmaps/{rid}/topics/{triggers}/delete-preview").json()
    assert preview["has_work"] is True and preview["name"] == "Triggers"
    by_name = {c["context_name"]: c for c in preview["contexts"]}
    assert by_name[azure["name"]]["topics_in_progress"] == 1
    assert (by_name[adf["name"]]["topics_completed"], by_name[adf["name"]]["demonstrations"]) == (1, 1)

    for path in (f"/api/v1/roadmaps/{rid}", f"/api/v1/roadmaps/{rid}/topics/{triggers}",
                 f"/api/v1/roadmaps/{rid}/phases/{shared['phase']}"):
        refused = client.delete(path)
        assert refused.status_code == 409, refused.text
        assert "Retire it to keep everything" in refused.json()["detail"]
        # A wrong name is no confirmation.
        assert client.delete(path, params={"confirm_name": "wrong"}).status_code == 409
    assert _topic(rid, triggers, azure)["status"] == "in_progress"

    # Nothing anywhere: a plain delete.
    assert client.get(f"/api/v1/roadmaps/{rid}/topics/{activities}/delete-preview").json()["has_work"] is False
    assert client.delete(f"/api/v1/roadmaps/{rid}/topics/{activities}").status_code == 204


def test_a_stopped_enrolments_work_still_counts(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    adf = shared["adf"]
    demonstrate(client, rid, adf["eid"], triggers, adf["sid"], response_text=ANSWER, self_grade="partial")
    client.delete(f"/api/v1/roadmaps/{rid}/enrolments/{adf['eid']}", params={"subject_id": adf["sid"]})
    assert client.delete(f"/api/v1/roadmaps/{rid}/topics/{triggers}").status_code == 409


def test_typing_the_name_deletes_the_work_with_it(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    azure = shared["azure"]
    demonstrate(client, rid, azure["eid"], triggers, azure["sid"], response_text=ANSWER, self_grade="yes")
    assert client.delete(f"/api/v1/roadmaps/{rid}/topics/{triggers}",
                         params={"confirm_name": "Triggers"}).status_code == 204
    db = TestingSessionLocal()
    try:
        assert db.query(TopicProgress).filter(TopicProgress.topic_id == triggers).count() == 0
        assert db.query(TopicDemonstration).filter(TopicDemonstration.topic_id == triggers).count() == 0
    finally:
        db.close()
    # Logged with the definition; the row keeps the title.
    assert ("deleted", "Triggers", None) in [e[:3] for e in _log(rid)]


# ---- §6.6, test 6: restore brings the work back ----------------------------------------------------


def test_6_restore_brings_back_the_evidence(shared):
    rid, (triggers, activities) = shared["rid"], shared["topics"]
    azure = shared["azure"]
    demonstrate(client, rid, azure["eid"], triggers, azure["sid"], response_text=ANSWER, self_grade="yes")
    before = _detail(rid, azure)["progress"]
    assert (before["total_topics"], before["completed_count"]) == (2, 1)

    retired = client.post(f"/api/v1/roadmaps/{rid}/topics/{triggers}/retire", params={"subject_id": azure["sid"]})
    assert retired.status_code == 200 and retired.json()["retired_at"] is not None
    # Out of progress and the schedule, still listed (as retired) with its status.
    during = _detail(rid, azure)
    assert (during["progress"]["total_topics"], during["progress"]["completed_count"]) == (1, 0)
    assert _topic(rid, triggers, azure)["status"] == "completed"
    schedule = client.get(f"/api/v1/roadmaps/{rid}/enrolments/{azure['eid']}/schedule",
                          params={"subject_id": azure["sid"]}).json()
    assert [i["topic_id"] for i in schedule["items"]] in ([], [activities])
    # Read-only while retired.
    assert set_progress(client, rid, azure["eid"], triggers, azure["sid"], evidence_notes="x").status_code == 409
    assert demonstrate(client, rid, azure["eid"], triggers, azure["sid"],
                       response_text=ANSWER, self_grade="yes").status_code == 409
    topic = _topic(rid, triggers)
    assert client.patch(f"/api/v1/roadmaps/{rid}/topics/{triggers}",
                        json={"title": "x", "revision": topic["revision"]}).status_code == 409

    assert client.post(f"/api/v1/roadmaps/{rid}/topics/{triggers}/restore").status_code == 200
    after = _detail(rid, azure)["progress"]
    assert (after["total_topics"], after["completed_count"]) == (2, 1)
    demos = client.get(f"/api/v1/roadmaps/{rid}/enrolments/{azure['eid']}/topics/{triggers}/demonstrations",
                       params={"subject_id": azure["sid"]}).json()
    assert len(demos) == 1


def test_a_retired_roadmap_leaves_the_lists_and_is_read_only_until_restored(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    azure = shared["azure"]
    scope = {"subject_id": azure["sid"]}
    set_progress(client, rid, azure["eid"], triggers, azure["sid"], status="in_progress")

    assert client.post(f"/api/v1/roadmaps/{rid}/retire", params=scope).json()["retired_at"] is not None
    assert rid not in [r["id"] for r in client.get("/api/v1/roadmaps", params=scope).json()]
    listed = {r["id"]: r for r in client.get("/api/v1/roadmaps", params={**scope, "include_retired": True}).json()}
    assert listed[rid]["retired_at"] is not None
    assert listed[rid]["progress"]["in_progress_count"] == 1

    assert set_progress(client, rid, azure["eid"], triggers, azure["sid"], status="not_started").status_code == 409
    detail = _detail(rid)
    plan = client.put(f"/api/v1/roadmaps/{rid}/plan", params=scope, json={
        "title": "Renamed", "revision": detail["revision"],
        "phases": [{"id": p["id"], "name": p["name"]} for p in detail["phases"]],
    })
    assert plan.status_code == 409

    assert client.post(f"/api/v1/roadmaps/{rid}/restore", params=scope).json()["retired_at"] is None
    assert rid in [r["id"] for r in client.get("/api/v1/roadmaps", params=scope).json()]
    assert _topic(rid, triggers, azure)["status"] == "in_progress"


# ---- review fixes (PR #128) ----------------------------------------------------------------------


def test_a_skipped_topic_is_saved_work_and_a_reset_row_is_not(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    azure = shared["azure"]
    assert set_progress(client, rid, azure["eid"], triggers, azure["sid"], status="skipped").status_code == 200
    preview = client.get(f"/api/v1/roadmaps/{rid}/topics/{triggers}/delete-preview").json()
    assert preview["has_work"] is True
    assert preview["contexts"][0]["topics_skipped_or_noted"] == 1
    assert client.delete(f"/api/v1/roadmaps/{rid}/topics/{triggers}").status_code == 409

    # Back to all defaults: the row is still there, but it holds nothing.
    assert set_progress(client, rid, azure["eid"], triggers, azure["sid"], status="not_started").status_code == 200
    assert client.get(f"/api/v1/roadmaps/{rid}/topics/{triggers}/delete-preview").json()["has_work"] is False


def test_a_private_section_relabelled_as_a_course_lesson_logs_the_text_it_shared(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    adf = shared["adf"]
    base = f"/api/v1/roadmaps/{rid}/topics/{triggers}/guide/sections"
    scope = {"subject_id": adf["sid"]}
    mine = client.post(base, params=scope, json={"title": "Lesson", "body": "Draft.", "enrolment_id": adf["eid"]}).json()
    relabelled = client.put(f"{base}/{mine['id']}", params=scope, json={
        "title": "Lesson", "body": "Course text.", "source": "course", "revision": mine["revision"],
    })
    assert relabelled.status_code == 200 and relabelled.json()["enrolment_id"] is None
    log = [e[:4] for e in _log(rid)]
    assert ("shared", None, "Lesson", adf["sid"]) in log
    assert ("body", "Draft.", "Course text.", adf["sid"]) in log


def test_course_lessons_cannot_be_relabelled_on_a_retired_topic(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    azure = shared["azure"]
    base = f"/api/v1/roadmaps/{rid}/topics/{triggers}/guide/sections"
    made = client.post(base, json={"title": "Lesson", "body": "Course text."}).json()
    lessons = [{"sections": [{"title": "Lesson", "body": "Course text."}]}]
    client.post(f"/api/v1/roadmaps/{rid}/topics/{triggers}/retire", params={"subject_id": azure["sid"]})

    refused = client.post(f"/api/v1/roadmaps/{rid}/guide/course-lessons/apply",
                          json={"lessons": lessons, "section_ids": [made["id"]]})
    assert refused.status_code == 409, refused.text
    sections = client.get(f"/api/v1/roadmaps/{rid}/topics/{triggers}/guide").json()["sections"]
    assert next(s for s in sections if s["id"] == made["id"])["source"] == "learner"
