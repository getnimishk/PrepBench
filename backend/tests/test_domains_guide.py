# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Domains phase B: a topic's guide on a shared roadmap (spec v1.0 §6.4, §10.1 tests 9-10).

A shared section belongs to the definition: an edit is seen by every preparation using
the roadmap. A section the learner writes with `enrolment_id` is private to that
enrolment until shared. A read is per enrolment, so reading in one preparation leaves
the section unread in another. (Chapter reads in content packs are Domains phase C.)
"""
import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.roadmap_helpers import delete_subject, start_here, delete_roadmap

client = TestClient(app)


def _preparation(label: str) -> dict:
    made = client.post("/api/v1/subjects", json={"name": f"{label} {uuid.uuid4().hex[:8]}", "kind": "skill"})
    assert made.status_code == 201, made.text
    return made.json()


@pytest.fixture
def shared():
    azure, adf = _preparation("Azure"), _preparation("ADF")
    made = client.post("/api/v1/roadmaps", json={"title": "Guide plan", "subject_id": azure["id"]}).json()
    rid = made["id"]
    phase = client.post(f"/api/v1/roadmaps/{rid}/phases", json={"name": "P"}).json()["id"]
    tid = client.post(f"/api/v1/roadmaps/{rid}/topics", json={"phase_id": phase, "title": "Triggers"}).json()["id"]
    world = {
        "rid": rid, "tid": tid,
        "azure": {"sid": azure["id"], "eid": made["enrolment_id"]},
        "adf": {"sid": adf["id"], "eid": start_here(client, rid, adf["id"])},
    }
    yield world
    delete_roadmap(client, rid)
    delete_subject(client, azure["id"], azure["name"])
    delete_subject(client, adf["id"], adf["name"])


def _base(world) -> str:
    return f"/api/v1/roadmaps/{world['rid']}/topics/{world['tid']}/guide"


def _guide(world, who: str | None) -> dict:
    params = {"subject_id": world[who]["sid"]} if who else {}
    return client.get(_base(world), params=params).json()


def _titles(world, who: str | None) -> list:
    return [s["title"] for s in _guide(world, who)["sections"]]


def _add(world, who: str, private: bool, title: str, **extra):
    w = world[who]
    body = {"title": title, "body": "Body.", **extra}
    if private:
        body["enrolment_id"] = w["eid"]
    return client.post(f"{_base(world)}/sections", params={"subject_id": w["sid"]}, json=body)


def _read(world, who: str, section_id: int, read: bool = True):
    w = world[who]
    return client.put(f"/api/v1/roadmaps/{world['rid']}/enrolments/{w['eid']}/sections/{section_id}/read",
                      params={"subject_id": w["sid"], "read": read})


# ---- 9: a shared edit is seen everywhere -----------------------------------------------------------


def test_9_a_shared_guide_edit_is_seen_everywhere(shared):
    section = _add(shared, "azure", False, "Schedules").json()
    assert section["enrolment_id"] is None
    edited = client.put(f"{_base(shared)}/sections/{section['id']}", params={"subject_id": shared["azure"]["sid"]},
                        json={"title": "Schedules and windows", "body": "Edited.", "revision": section["revision"]})
    assert edited.status_code == 200, edited.text
    assert edited.json()["revision"] == section["revision"] + 1
    for who in ("azure", "adf", None):
        assert _titles(shared, who) == ["Schedules and windows"], who

    # ADF, still holding the old revision, can't overwrite Azure's edit (§6.5).
    stale = client.put(f"{_base(shared)}/sections/{section['id']}", params={"subject_id": shared["adf"]["sid"]},
                       json={"title": "Schedules", "body": "ADF's take.", "revision": section["revision"]})
    assert stale.status_code == 409, stale.text
    assert _titles(shared, "azure") == ["Schedules and windows"]


# ---- 10: reading in one preparation leaves the other unread ---------------------------------------


def test_10_reading_in_azure_leaves_adf_unread(shared):
    section = _add(shared, "azure", False, "Schedules").json()
    assert _read(shared, "azure", section["id"]).json()["read_at"] is not None

    azure, adf = _guide(shared, "azure"), _guide(shared, "adf")
    assert azure["read_count"] == 1 and azure["sections"][0]["read_at"] is not None
    assert adf["read_count"] == 0 and adf["sections"][0]["read_at"] is None

    # And undoing it is Azure's alone too.
    _read(shared, "adf", section["id"])
    _read(shared, "azure", section["id"], read=False)
    assert _guide(shared, "azure")["read_count"] == 0 and _guide(shared, "adf")["read_count"] == 1


# ---- private sections ------------------------------------------------------------------------------


def test_a_private_section_is_seen_only_in_its_enrolment(shared):
    mine = _add(shared, "adf", True, "My ADF notes")
    assert mine.status_code == 201, mine.text
    assert mine.json()["enrolment_id"] == shared["adf"]["eid"]
    assert _titles(shared, "adf") == ["My ADF notes"]
    assert _titles(shared, "azure") == [] and _titles(shared, None) == []
    # Reached from elsewhere it is an unknown section: no edit, no delete, no read.
    sid = mine.json()["id"]
    as_azure = {"subject_id": shared["azure"]["sid"]}
    assert client.put(f"{_base(shared)}/sections/{sid}", params=as_azure,
                      json={"title": "x", "body": "y", "revision": 1}).status_code == 404
    assert client.delete(f"{_base(shared)}/sections/{sid}", params=as_azure).status_code == 404
    assert _read(shared, "azure", sid).status_code == 404


def test_sharing_a_private_section_makes_it_the_definitions(shared):
    sid = _add(shared, "adf", True, "Worth sharing").json()["id"]
    shared_now = client.post(f"{_base(shared)}/sections/{sid}/share", params={"subject_id": shared["adf"]["sid"]})
    assert shared_now.status_code == 200, shared_now.text
    assert shared_now.json()["enrolment_id"] is None
    assert _titles(shared, "azure") == ["Worth sharing"]
    # Only the enrolment it is private to can share it.
    other = _add(shared, "adf", True, "Still mine").json()["id"]
    refused = client.post(f"{_base(shared)}/sections/{other}/share", params={"subject_id": shared["azure"]["sid"]})
    assert refused.status_code == 404


def test_only_the_learners_own_writing_can_be_private(shared):
    course = _add(shared, "adf", True, "A course lesson", source="course")
    assert course.status_code == 400, course.text
    # Into another preparation's enrolment: unknown, as any other context's enrolment is.
    w = shared["adf"]
    foreign = client.post(f"{_base(shared)}/sections", params={"subject_id": w["sid"]},
                          json={"title": "x", "body": "y", "enrolment_id": shared["azure"]["eid"]})
    assert foreign.status_code == 404


def test_relabelling_a_private_section_as_a_course_lesson_shares_it(shared):
    """A course lesson is the course's, never one enrolment's."""
    sid = _add(shared, "adf", True, "Lesson 3").json()["id"]
    relabelled = client.put(f"{_base(shared)}/sections/{sid}", params={"subject_id": shared["adf"]["sid"]},
                            json={"title": "Lesson 3", "body": "Body.", "source": "course", "revision": 1})
    assert relabelled.status_code == 200, relabelled.text
    assert relabelled.json()["enrolment_id"] is None and relabelled.json()["source"] == "course"
    assert _titles(shared, "azure") == ["Lesson 3"]


def test_the_database_refuses_a_private_section_that_is_not_the_learners(shared):
    """The rule holds below the service too (trigger trg_topic_guide_sections_private_*)."""
    import sqlalchemy
    from app.models.roadmap import TopicGuideSection
    from tests.conftest import TestingSessionLocal

    db = TestingSessionLocal()
    try:
        db.add(TopicGuideSection(topic_id=shared["tid"], order_index=1, title="Draft", body="AI",
                                 source="ai", enrolment_id=shared["adf"]["eid"]))
        with pytest.raises(sqlalchemy.exc.IntegrityError):
            db.commit()
        db.rollback()
    finally:
        db.close()
