# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Domains phase B, model M-3: one roadmap definition, progress per enrolment (spec v1.0
§4, §6.3, §6.4, §10.1 tests 1-4, 7, 8, 14, 15, and §10.4).

Two preparations here play the spec's "Azure" and "ADF": both use one roadmap. What
one does to the curriculum, both see; what one does to its progress, the other never
sees. Removing a roadmap from a preparation archives its enrolment and Start here
restores it, with everything it held.
"""
import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models.roadmap import RoadmapEnrolment, TopicProgress
from tests.conftest import TestingSessionLocal
from tests.roadmap_helpers import delete_subject, demonstrate, set_progress, start_here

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
    made = client.post("/api/v1/roadmaps", json={"title": "Pipelines", "subject_id": azure["id"]}).json()
    rid = made["id"]
    phase = client.post(f"/api/v1/roadmaps/{rid}/phases", json={"name": "Basics"}).json()["id"]
    topics = [
        client.post(f"/api/v1/roadmaps/{rid}/topics", json={
            "phase_id": phase, "title": title, "success_criteria": f"Explain {title.lower()}.", "estimated_hours": 2,
        }).json()["id"]
        for title in ("Triggers", "Activities")
    ]
    world = {
        "rid": rid, "topics": topics,
        "azure": {"sid": azure["id"], "eid": made["enrolment_id"]},
        "adf": {"sid": adf["id"], "eid": start_here(client, rid, adf["id"])},
    }
    yield world
    client.delete(f"/api/v1/roadmaps/{rid}")
    delete_subject(client, azure["id"], azure["name"])
    delete_subject(client, adf["id"], adf["name"])


def _topics(rid: int, sid: int) -> dict:
    detail = client.get(f"/api/v1/roadmaps/{rid}", params={"subject_id": sid}).json()
    return {t["id"]: t for p in detail["phases"] for t in p["topics"]}


def _demos(world, who: str, tid: int) -> list:
    w = world[who]
    return client.get(f"/api/v1/roadmaps/{world['rid']}/enrolments/{w['eid']}/topics/{tid}/demonstrations",
                      params={"subject_id": w["sid"]}).json()


# ---- 1-3: shared content, separate progress ------------------------------------------------------


def test_1_shared_content_separate_progress(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    azure, adf = shared["azure"], shared["adf"]
    renamed = client.patch(f"/api/v1/roadmaps/{rid}/topics/{triggers}", json={"title": "Triggers and schedules"})
    assert renamed.status_code == 200, renamed.text
    assert set_progress(client, rid, azure["eid"], triggers, azure["sid"],
                        progress_percentage=60, evidence_notes="Azure's note").status_code == 200

    seen_azure, seen_adf = _topics(rid, azure["sid"])[triggers], _topics(rid, adf["sid"])[triggers]
    assert seen_azure["title"] == seen_adf["title"] == "Triggers and schedules"
    assert (seen_azure["status"], seen_azure["progress_percentage"], seen_azure["evidence_notes"]) == (
        "in_progress", 60, "Azure's note")
    assert (seen_adf["status"], seen_adf["progress_percentage"], seen_adf["evidence_notes"]) == (
        "not_started", 0, None)


def test_2_completing_in_azure_leaves_adf_unchanged(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    azure, adf = shared["azure"], shared["adf"]
    done = demonstrate(client, rid, azure["eid"], triggers, azure["sid"], response_text=ANSWER, self_grade="yes")
    assert done.status_code == 201 and done.json()["topic"]["status"] == "completed"

    assert _topics(rid, adf["sid"])[triggers]["status"] == "not_started"
    adf_list = {r["id"]: r for r in client.get("/api/v1/roadmaps", params={"subject_id": adf["sid"]}).json()}
    assert adf_list[rid]["progress"]["completed_count"] == 0
    azure_list = {r["id"]: r for r in client.get("/api/v1/roadmaps", params={"subject_id": azure["sid"]}).json()}
    assert azure_list[rid]["progress"]["completed_count"] == 1


def test_3_demonstrating_in_adf_leaves_azure_unchanged(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    adf = shared["adf"]
    assert demonstrate(client, rid, adf["eid"], triggers, adf["sid"],
                       response_text=ANSWER, self_grade="partial").status_code == 201

    assert [d["self_grade"] for d in _demos(shared, "adf", triggers)] == ["partial"]
    assert _demos(shared, "azure", triggers) == []
    assert _topics(rid, shared["azure"]["sid"])[triggers]["status"] == "not_started"
    # Evidence follows the enrolment's preparation.
    azure_evidence = client.get("/api/v1/evidence", params={"subject_id": shared["azure"]["sid"]}).json()
    assert not [i for i in azure_evidence["items"] if i["kind"] == "topic_demonstration"]


def test_4_an_edited_criterion_keeps_old_snapshots_in_every_preparation(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    azure, adf = shared["azure"], shared["adf"]
    demonstrate(client, rid, azure["eid"], triggers, azure["sid"], response_text=ANSWER, self_grade="yes")
    client.patch(f"/api/v1/roadmaps/{rid}/topics/{triggers}", json={"success_criteria": "Compare trigger types."})
    demonstrate(client, rid, adf["eid"], triggers, adf["sid"], response_text=ANSWER, self_grade="yes")

    old, new = _demos(shared, "azure", triggers)[0], _demos(shared, "adf", triggers)[0]
    assert (old["criterion_text"], old["criterion_revision"]) == ("Explain triggers.", 1)
    assert (new["criterion_text"], new["criterion_revision"]) == ("Compare trigger types.", 2)


# ---- 7, 8: removing archives, re-adding restores -------------------------------------------------


def test_7_removing_archives_and_keeps_everything(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    adf = shared["adf"]
    set_progress(client, rid, adf["eid"], triggers, adf["sid"], progress_percentage=30)
    demonstrate(client, rid, adf["eid"], triggers, adf["sid"], response_text=ANSWER, self_grade="partial")

    removed = client.delete(f"/api/v1/roadmaps/{rid}/associations", params={"subject_id": adf["sid"]})
    assert removed.status_code == 204, removed.text

    db = TestingSessionLocal()
    try:
        enrolment = db.get(RoadmapEnrolment, adf["eid"])
        assert enrolment is not None and enrolment.archived_at is not None
        assert db.query(TopicProgress).filter(TopicProgress.enrolment_id == adf["eid"]).count() == 1
    finally:
        db.close()
    assert len(_demos(shared, "adf", triggers)) == 1  # evidence stays readable
    listed = {r["id"] for r in client.get("/api/v1/roadmaps", params={"subject_id": adf["sid"]}).json()}
    assert rid not in listed  # another preparation's roadmap now, not this one's
    # ...but its own kept work stays findable, to restore: listed as archived here.
    archived = {r["id"]: r for r in client.get(
        "/api/v1/roadmaps", params={"subject_id": adf["sid"], "include_archived": True},
    ).json()}
    assert archived[rid]["status_here"] == "archived" and archived[rid]["enrolment_id"] == adf["eid"]
    assert client.get(f"/api/v1/subjects/{adf['sid']}").json()["roadmap_count"] == 0
    # Azure is untouched.
    assert _topics(rid, shared["azure"]["sid"])[triggers]["status"] == "not_started"


def test_8_re_adding_restores_the_same_enrolment(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    adf = shared["adf"]
    set_progress(client, rid, adf["eid"], triggers, adf["sid"], progress_percentage=30, evidence_notes="Kept")
    client.delete(f"/api/v1/roadmaps/{rid}/associations", params={"subject_id": adf["sid"]})

    assert start_here(client, rid, adf["sid"]) == adf["eid"]
    restored = _topics(rid, adf["sid"])[triggers]
    assert (restored["progress_percentage"], restored["evidence_notes"]) == (30, "Kept")
    listed = {r["id"]: r for r in client.get("/api/v1/roadmaps", params={"subject_id": adf["sid"]}).json()}
    assert listed[rid]["status_here"] == "active" and listed[rid]["enrolment_id"] == adf["eid"]


def test_archiving_and_starting_again_is_the_same_enrolment(shared):
    rid, adf = shared["rid"], shared["adf"]
    archived = client.delete(f"/api/v1/roadmaps/{rid}/enrolments/{adf['eid']}", params={"subject_id": adf["sid"]})
    assert archived.status_code == 200 and archived.json()["archived_at"] is not None
    with_archived = {r["id"]: r for r in client.get(
        "/api/v1/roadmaps", params={"subject_id": adf["sid"], "include_archived": True}).json()}
    assert with_archived[rid]["status_here"] == "archived"
    assert start_here(client, rid, adf["sid"]) == adf["eid"]


# ---- 14, 15: Start here --------------------------------------------------------------------------


def test_14_start_here_gives_new_progress_in_that_preparation(shared):
    rid, (triggers, activities) = shared["rid"], shared["topics"]
    azure = shared["azure"]
    demonstrate(client, rid, azure["eid"], triggers, azure["sid"], response_text=ANSWER, self_grade="yes")

    third = _preparation("Third")
    try:
        assert client.post(f"/api/v1/roadmaps/{rid}/associations", params={"subject_id": third["id"]}).status_code == 201
        listed = {r["id"]: r for r in client.get("/api/v1/roadmaps", params={"subject_id": third["id"]}).json()}
        assert listed[rid]["status_here"] == "available" and listed[rid]["enrolment_id"] is None
        eid = start_here(client, rid, third["id"])
        assert eid not in (azure["eid"], shared["adf"]["eid"])
        seen = _topics(rid, third["id"])
        assert {seen[triggers]["status"], seen[activities]["status"]} == {"not_started"}
    finally:
        delete_subject(client, third["id"], third["name"])


def test_start_here_needs_the_roadmap_to_be_available_there(shared):
    outsider = _preparation("Outsider")
    try:
        refused = client.post(f"/api/v1/roadmaps/{shared['rid']}/enrolments", params={"subject_id": outsider["id"]})
        assert refused.status_code == 409, refused.text
    finally:
        delete_subject(client, outsider["id"], outsider["name"])


def test_15_two_concurrent_start_heres_make_one_enrolment(shared):
    """The second request's lookup sees "no row" once, as a concurrent one would; its
    insert collides on the unique key and it answers with the winner's enrolment."""
    from app.services.context_resolver import ContextRef
    from app.services.roadmap_service import RoadmapService

    newcomer = _preparation("Newcomer")
    try:
        rid = shared["rid"]
        client.post(f"/api/v1/roadmaps/{rid}/associations", params={"subject_id": newcomer["id"]})
        first = start_here(client, rid, newcomer["id"])

        db = TestingSessionLocal()
        try:
            service = RoadmapService(db)
            real = service._enrolment_for
            calls = {"n": 0}

            def sees_no_row_the_first_time(roadmap_id, ctx):
                calls["n"] += 1
                return None if calls["n"] == 1 else real(roadmap_id, ctx)

            service._enrolment_for = sees_no_row_the_first_time
            second = service.start_here(rid, ContextRef.track(newcomer["id"]))
            assert second.id == first and calls["n"] >= 2
            assert db.query(RoadmapEnrolment).filter(
                RoadmapEnrolment.roadmap_id == rid, RoadmapEnrolment.subject_id == newcomer["id"]
            ).count() == 1
        finally:
            db.close()
    finally:
        delete_subject(client, newcomer["id"], newcomer["name"])


def test_two_first_progress_writes_end_as_one_row(shared):
    """§10.4: the second write's lookup sees "no row" once; its insert collides and it
    updates the row that won instead of failing."""
    from app.schemas.roadmap import TopicProgressUpdate
    from app.services.context_resolver import ContextRef
    from app.services.roadmap_service import RoadmapService

    rid, (triggers, _) = shared["rid"], shared["topics"]
    adf = shared["adf"]
    assert set_progress(client, rid, adf["eid"], triggers, adf["sid"], progress_percentage=20).status_code == 200

    db = TestingSessionLocal()
    try:
        service = RoadmapService(db)
        real = service._existing_progress
        calls = {"n": 0}

        def sees_no_row_the_first_time(enrolment_id, topic_id):
            calls["n"] += 1
            return None if calls["n"] == 1 else real(enrolment_id, topic_id)

        service._existing_progress = sees_no_row_the_first_time
        result = service.update_progress(rid, adf["eid"], triggers, ContextRef.track(adf["sid"]),
                                         TopicProgressUpdate(progress_percentage=50))
        assert result.progress_percentage == 50
        assert db.query(TopicProgress).filter(
            TopicProgress.enrolment_id == adf["eid"], TopicProgress.topic_id == triggers
        ).count() == 1
    finally:
        db.close()


# ---- an enrolment answers only for its own preparation ---------------------------------------------


def test_another_preparations_enrolment_is_a_404_on_every_route(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    azure, adf = shared["azure"], shared["adf"]
    as_adf = {"subject_id": adf["sid"]}
    base = f"/api/v1/roadmaps/{rid}/enrolments/{azure['eid']}"
    assert set_progress(client, rid, azure["eid"], triggers, adf["sid"], progress_percentage=10).status_code == 404
    assert demonstrate(client, rid, azure["eid"], triggers, adf["sid"],
                       response_text=ANSWER, self_grade="yes").status_code == 404
    assert client.get(f"{base}/topics/{triggers}/demonstrations", params=as_adf).status_code == 404
    assert client.get(f"{base}/schedule", params=as_adf).status_code == 404
    assert client.put(f"{base}/plan-dates", params=as_adf, json={"weekly_hours_budget": 5}).status_code == 404
    assert client.delete(base, params=as_adf).status_code == 404
    # No preparation is never "any": it reaches no enrolment either.
    assert set_progress(client, rid, azure["eid"], triggers, None, progress_percentage=10).status_code == 404
    assert _topics(rid, azure["sid"])[triggers]["progress_percentage"] == 0


def test_each_preparation_keeps_its_own_schedule(shared):
    rid, azure, adf = shared["rid"], shared["azure"], shared["adf"]
    for who, weekly in ((azure, 4), (adf, 10)):
        saved = client.put(f"/api/v1/roadmaps/{rid}/enrolments/{who['eid']}/plan-dates",
                           params={"subject_id": who["sid"]}, json={"start_date": "2026-12-01", "weekly_hours_budget": weekly})
        assert saved.status_code == 200, saved.text
    for who, weekly in ((azure, 4), (adf, 10)):
        schedule = client.get(f"/api/v1/roadmaps/{rid}/enrolments/{who['eid']}/schedule",
                              params={"subject_id": who["sid"]}).json()
        assert schedule["weekly_hours_budget"] == weekly


# ---- deleting what several preparations have worked on (spec §6.6) -------------------------------


def test_a_roadmap_with_work_in_two_preparations_is_not_deleted(shared):
    rid, (triggers, activities) = shared["rid"], shared["topics"]
    azure, adf = shared["azure"], shared["adf"]
    set_progress(client, rid, azure["eid"], triggers, azure["sid"], status="in_progress")
    set_progress(client, rid, adf["eid"], activities, adf["sid"], status="in_progress")
    # A topic only Azure has worked on can go; one both have worked on, or the roadmap, cannot.
    set_progress(client, rid, adf["eid"], triggers, adf["sid"], evidence_notes="Mine too", status="in_progress")

    for path in (f"/api/v1/roadmaps/{rid}", f"/api/v1/roadmaps/{rid}/topics/{triggers}"):
        refused = client.delete(path)
        assert refused.status_code == 409, refused.text
        assert "Nothing was deleted" in refused.json()["detail"]
    # Nothing went: both preparations' progress is where it was.
    assert _topics(rid, azure["sid"])[triggers]["status"] == "in_progress"
    assert _topics(rid, adf["sid"])[activities]["status"] == "in_progress"
    assert _topics(rid, adf["sid"])[triggers]["evidence_notes"] == "Mine too"


def test_stopping_a_roadmap_does_not_hide_its_work_from_the_delete_check(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    azure, adf = shared["azure"], shared["adf"]
    set_progress(client, rid, azure["eid"], triggers, azure["sid"], status="in_progress")
    demonstrate(client, rid, adf["eid"], triggers, adf["sid"], response_text=ANSWER, self_grade="partial")
    client.delete(f"/api/v1/roadmaps/{rid}/enrolments/{adf['eid']}", params={"subject_id": adf["sid"]})

    assert client.delete(f"/api/v1/roadmaps/{rid}/topics/{triggers}").status_code == 409


def test_work_in_one_preparation_only_can_still_be_deleted(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    azure = shared["azure"]
    set_progress(client, rid, azure["eid"], triggers, azure["sid"], status="in_progress")
    # ADF is started but has done nothing: no work of its own to lose.
    assert client.delete(f"/api/v1/roadmaps/{rid}").status_code == 204
    assert client.get(f"/api/v1/roadmaps/{rid}").status_code == 404


def test_planned_hours_count_only_active_enrolments(shared):
    rid, (triggers, _) = shared["rid"], shared["topics"]
    adf = shared["adf"]
    before = client.get("/api/v1/profile").json()["stats"]["study_hours"]
    demonstrate(client, rid, adf["eid"], triggers, adf["sid"], response_text=ANSWER, self_grade="yes")
    assert client.get("/api/v1/profile").json()["stats"]["study_hours"] == before + 2

    client.delete(f"/api/v1/roadmaps/{rid}/enrolments/{adf['eid']}", params={"subject_id": adf["sid"]})
    assert client.get("/api/v1/profile").json()["stats"]["study_hours"] == before
