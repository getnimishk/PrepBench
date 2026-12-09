# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Domains phase B: deleting a Track (spec v1.0 §6.6, decision 22, §10.1 tests 16-18).

Deleting a preparation removes what is its own -- every enrolment, active or archived,
with its progress, demonstrations, reads and private sections, and its pinned guides --
and unlinks its learning attempts and Say-it answers. It never deletes a roadmap
definition, a shared section, a reference sheet, or another preparation's enrolment.
What it removes is shown first, and the delete goes ahead only if that list still holds.
"""
import uuid

import pytest
import sqlalchemy
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.main import app
from app.models.context_pack_pin import ContextPackPin
from app.models.interview_question import InterviewQuestion, InterviewRoundType
from app.models.learning_attempt import LearningAttempt
from app.models.roadmap import (
    Roadmap, RoadmapEnrolment, RoadmapResource, SectionRead, TopicDemonstration, TopicGuideSection, TopicProgress,
)
from tests.conftest import TestingSessionLocal
from tests.roadmap_helpers import delete_subject, demonstrate, set_progress, start_here, delete_roadmap

client = TestClient(app)
ANSWER = "A trigger starts a pipeline run on a schedule, a window or an event."


@pytest.fixture
def db():
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


def _preparation(label: str) -> dict:
    made = client.post("/api/v1/subjects", json={"name": f"{label} {uuid.uuid4().hex[:8]}", "kind": "skill"})
    assert made.status_code == 201, made.text
    return made.json()


def _roadmap_in(subject_id: int, title: str, topics: int = 2):
    made = client.post("/api/v1/roadmaps", json={"title": title, "subject_id": subject_id})
    assert made.status_code in (200, 201), made.text
    rid = made.json()["id"]
    phase = client.post(f"/api/v1/roadmaps/{rid}/phases", json={"name": "P"}).json()["id"]
    tids = [
        client.post(f"/api/v1/roadmaps/{rid}/topics",
                    json={"phase_id": phase, "title": f"T{n}", "success_criteria": "Explain triggers."}).json()["id"]
        for n in range(topics)
    ]
    return rid, made.json()["enrolment_id"], tids


@pytest.fixture
def world(db):
    """Azure has worked on a roadmap ADF also uses, and has a second one archived."""
    azure, adf = _preparation("Azure"), _preparation("ADF")
    rid, azure_eid, (t0, t1) = _roadmap_in(azure["id"], "Shared plan")
    adf_eid = start_here(client, rid, adf["id"])
    old_rid, old_eid, (old_t,) = _roadmap_in(azure["id"], "Old plan", topics=1)

    scope = {"subject_id": azure["id"]}
    guide = f"/api/v1/roadmaps/{rid}/topics/{t0}/guide/sections"
    shared_section = client.post(guide, params=scope, json={"title": "Shared", "body": "For everyone."}).json()["id"]
    private = client.post(guide, params=scope,
                          json={"title": "Mine", "body": "Azure's.", "enrolment_id": azure_eid}).json()["id"]
    assert client.put(f"/api/v1/roadmaps/{rid}/enrolments/{azure_eid}/sections/{shared_section}/read",
                      params={**scope, "read": True}).status_code == 200
    assert set_progress(client, rid, azure_eid, t0, azure["id"], status="in_progress").status_code == 200
    assert demonstrate(client, rid, azure_eid, t1, azure["id"],
                       response_text=ANSWER, self_grade="yes").status_code in (200, 201)
    assert set_progress(client, old_rid, old_eid, old_t, azure["id"], status="in_progress").status_code == 200
    assert client.delete(f"/api/v1/roadmaps/{old_rid}/enrolments/{old_eid}", params=scope).status_code == 200
    # ADF's own work on the shared roadmap, which Azure's delete must leave alone.
    assert set_progress(client, rid, adf_eid, t0, adf["id"], status="in_progress").status_code == 200

    assert client.post(f"/api/v1/subjects/{azure['id']}/content-packs", json={"pack_id": "adf"}).status_code in (200, 201)
    db.add(RoadmapResource(roadmap_id=rid, title="Cheat sheet", columns=["a"], rows=[["b"]]))
    # Azure's own plan sheet (decision 18), which goes with Azure.
    db.add(RoadmapResource(roadmap_id=rid, title="Azure's plan", columns=["Hours"], rows=[["3"]],
                           purpose="plan", enrolment_id=azure_eid))
    db.add(LearningAttempt(attempt_uid=f"t:{uuid.uuid4().hex}", subject_id=azure["id"],
                           challenge_id="c", concept_id="k"))
    db.add(InterviewQuestion(round_type=InterviewRoundType.BEHAVIORAL, question_text="Why?", subject_id=azure["id"]))
    db.commit()

    yield {
        "azure": azure, "adf": adf, "rid": rid, "old_rid": old_rid, "t0": t0,
        "azure_eid": azure_eid, "adf_eid": adf_eid, "old_eid": old_eid,
        "shared_section": shared_section, "private": private,
    }
    delete_roadmap(client, rid)
    delete_roadmap(client, old_rid)
    delete_subject(client, adf["id"], adf["name"])
    delete_subject(client, azure["id"], azure["name"])


def _preview(sid: int) -> dict:
    r = client.get(f"/api/v1/subjects/{sid}/delete-preview")
    assert r.status_code == 200, r.text
    return r.json()


def _delete(subject: dict, token: str):
    return client.request("DELETE", f"/api/v1/subjects/{subject['id']}",
                          json={"confirm_name": subject["name"], "preview_token": token})


COUNTS = (
    "questions", "exam_sessions", "enrolments_active", "enrolments_archived", "topics_in_progress",
    "topics_completed", "demonstrations", "section_reads", "private_sections", "plan_sheets", "pins",
    "learning_attempts_unlinked", "interview_questions_unlinked",
)


# ---- 16: what goes and what stays ------------------------------------------------------------------


def test_16_deleting_a_track_removes_its_own_work_and_keeps_the_rest(world, db):
    azure = world["azure"]
    shown = _preview(azure["id"])
    assert {k: shown[k] for k in COUNTS} == {
        "questions": 0, "exam_sessions": 0, "enrolments_active": 1, "enrolments_archived": 1,
        "topics_in_progress": 2, "topics_completed": shown["topics_completed"], "demonstrations": 1,
        "section_reads": 1, "private_sections": 1, "plan_sheets": 1, "pins": 1,
        "learning_attempts_unlinked": 1, "interview_questions_unlinked": 1,
    }

    result = _delete(azure, shown["preview_token"])
    assert result.status_code == 200, result.text
    # 17 (first half): the delete reports exactly what the preview listed.
    assert {k: result.json()[k] for k in COUNTS} == {k: shown[k] for k in COUNTS}

    db.expire_all()
    gone = [world["azure_eid"], world["old_eid"]]
    assert db.query(RoadmapEnrolment).filter(RoadmapEnrolment.id.in_(gone)).count() == 0
    assert db.query(TopicProgress).filter(TopicProgress.enrolment_id.in_(gone)).count() == 0
    assert db.query(SectionRead).filter(SectionRead.enrolment_id.in_(gone)).count() == 0
    assert db.query(TopicDemonstration).filter(TopicDemonstration.enrolment_id.in_(gone)).count() == 0
    assert db.query(TopicGuideSection).filter(TopicGuideSection.id == world["private"]).count() == 0
    assert db.query(ContextPackPin).filter(ContextPackPin.subject_id == azure["id"]).count() == 0

    # Kept: both definitions, the shared section, the reference sheet, ADF's enrolment and progress.
    assert db.query(Roadmap).filter(Roadmap.id.in_([world["rid"], world["old_rid"]])).count() == 2
    assert db.query(TopicGuideSection).filter(TopicGuideSection.id == world["shared_section"]).count() == 1
    assert [r.title for r in db.query(RoadmapResource).filter(RoadmapResource.roadmap_id == world["rid"])] == [
        "Cheat sheet"]
    adf = db.query(RoadmapEnrolment).filter(RoadmapEnrolment.id == world["adf_eid"]).one()
    assert adf.archived_at is None
    assert db.query(TopicProgress).filter(TopicProgress.enrolment_id == adf.id).count() == 1

    # Unlinked, and kept.
    assert db.query(LearningAttempt).filter(LearningAttempt.subject_id == azure["id"]).count() == 0
    assert db.query(InterviewQuestion).filter(InterviewQuestion.subject_id == azure["id"]).count() == 0
    assert db.query(LearningAttempt).filter(LearningAttempt.subject_id.is_(None),
                                            LearningAttempt.challenge_id == "c").count() >= 1

    # And ADF still reads its roadmap as active.
    detail = client.get(f"/api/v1/roadmaps/{world['rid']}", params={"subject_id": world["adf"]["id"]}).json()
    assert detail["status_here"] == "active" and detail["enrolment_id"] == world["adf_eid"]


# ---- 17: a change after the preview refuses the delete --------------------------------------------


def test_17_progress_written_after_the_preview_refuses_the_delete(world, db):
    azure = world["azure"]
    token = _preview(azure["id"])["preview_token"]
    # The learner keeps working in another tab: a topic is started after the list was shown.
    assert set_progress(client, world["rid"], world["azure_eid"], world["t0"], azure["id"],
                        status="not_started").status_code == 200

    refused = _delete(azure, token)
    assert refused.status_code == 409, refused.text
    db.expire_all()
    assert client.get(f"/api/v1/subjects/{azure['id']}").status_code == 200
    assert db.query(RoadmapEnrolment).filter(RoadmapEnrolment.subject_id == azure["id"]).count() == 2
    assert db.query(TopicGuideSection).filter(TopicGuideSection.id == world["private"]).count() == 1

    # Confirming the new list goes ahead.
    assert _delete(azure, _preview(azure["id"])["preview_token"]).status_code == 200


# ---- 18: the database will not lose progress silently ---------------------------------------------


def test_18_a_raw_delete_of_a_track_with_enrolments_is_refused(world, db):
    """`roadmap_enrolments.subject_id` is RESTRICT: only the service's ordered delete
    can remove a preparation that has started a roadmap."""
    with pytest.raises(sqlalchemy.exc.IntegrityError):
        db.execute(text("DELETE FROM subjects WHERE id = :id"), {"id": world["azure"]["id"]})
        db.commit()
    db.rollback()
    assert client.get(f"/api/v1/subjects/{world['azure']['id']}").status_code == 200
