# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
The plan editor: a roadmap's title, budget, start date and phases, saved at once.

What matters most here is what the editor must never do. Reshaping a plan does
not change a topic's status and does not delete a topic, so removing a phase
moves its topics -- demonstrations and all -- to a phase the learner chose.
"""
import uuid
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models.roadmap import RoadmapPhase, RoadmapTopic, TopicDemonstration
from tests.conftest import TestingSessionLocal
from tests.roadmap_helpers import delete_subject, demonstrate, set_progress, delete_roadmap

client = TestClient(app)

# The schedule (start date, weekly budget) is a preparation's: the plan editor
# saves it on that preparation's enrolment (Domains spec, decision 18).
SCOPE: dict = {}
ENROLMENTS: dict = {}


@pytest.fixture(scope="module", autouse=True)
def preparation():
    made = client.post("/api/v1/subjects", json={"name": f"Plan tests {uuid.uuid4().hex[:8]}", "kind": "skill"}).json()
    SCOPE["subject_id"] = made["id"]
    yield made
    assert delete_subject(client, made["id"], made["name"]).status_code == 200


@pytest.fixture
def roadmap_ids():
    created = []
    yield created
    for roadmap_id in created:
        delete_roadmap(client, roadmap_id)


def _detail(roadmap_id: int) -> dict:
    return client.get(f"/api/v1/roadmaps/{roadmap_id}", params=SCOPE).json()


def _schedule(roadmap_id: int, **params) -> dict:
    return client.get(
        f"/api/v1/roadmaps/{roadmap_id}/enrolments/{ENROLMENTS[roadmap_id]}/schedule", params={**SCOPE, **params},
    ).json()


def _roadmap(roadmap_ids, phases: dict[str, list[tuple[str, float | None]]], **fields) -> dict:
    """A roadmap with the given phases, each holding (title, estimated_hours) topics,
    started in the test preparation."""
    roadmap = client.post("/api/v1/roadmaps", json={"title": "Kafka plan", "subject_id": SCOPE["subject_id"], **fields}).json()
    roadmap_ids.append(roadmap["id"])
    ENROLMENTS[roadmap["id"]] = roadmap["enrolment_id"]
    for name, topics in phases.items():
        phase = client.post(f"/api/v1/roadmaps/{roadmap['id']}/phases", json={"name": name}).json()
        for title, hours in topics:
            response = client.post(f"/api/v1/roadmaps/{roadmap['id']}/topics", json={
                "phase_id": phase["id"], "title": title, "estimated_hours": hours,
                "success_criteria": "Explain it without notes.",
            })
            assert response.status_code == 201, response.text
    return _detail(roadmap["id"])


def _save(roadmap_id: int, **plan):
    """Save a plan. Based on the roadmap's current revision unless one is given, as an
    editor that has just opened it would be (§6.5)."""
    if "revision" not in plan:
        plan["revision"] = _detail(roadmap_id)["revision"]
    return client.put(
        f"/api/v1/roadmaps/{roadmap_id}/plan", params=SCOPE,
        json={"enrolment_id": ENROLMENTS.get(roadmap_id), **plan},
    )


def _phase_ids(detail: dict) -> dict[str, int]:
    return {phase["name"]: phase["id"] for phase in detail["phases"]}


def test_title_budget_start_date_and_phase_names_and_order_save_together(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Basics": [("Topics", 2)], "Streams": [("KStreams", 3)]})
    ids = _phase_ids(detail)

    response = _save(
        detail["id"],
        title="  Kafka, properly  ",
        weekly_hours_budget=6,
        start_date="2026-09-10",
        phases=[
            {"id": ids["Streams"], "name": "Stream processing"},
            {"id": None, "name": "Operations"},
            {"id": ids["Basics"], "name": "Basics"},
        ],
    )

    assert response.status_code == 200, response.text
    saved = response.json()
    assert saved["title"] == "Kafka, properly"
    assert saved["weekly_hours_budget"] == 6
    assert saved["start_date"] == "2026-09-10"
    assert [(p["name"], p["order_index"]) for p in saved["phases"]] == [
        ("Stream processing", 0), ("Operations", 1), ("Basics", 2),
    ]
    assert [t["title"] for t in saved["phases"][0]["topics"]] == ["KStreams"]
    assert saved["phases"][1]["topics"] == []
    # The schedule reads the new order: KStreams is scheduled before Topics.
    schedule = _schedule(detail['id'])
    assert [item["title"] for item in schedule["items"]] == ["KStreams", "Topics"]


def test_clearing_the_budget_and_start_date_is_a_real_choice(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Basics": [("Topics", 2)]}, weekly_hours_budget=5, start_date="2026-01-01")

    saved = _save(
        detail["id"], title="Kafka plan", weekly_hours_budget=None, start_date=None,
        phases=[{"id": detail["phases"][0]["id"], "name": "Basics"}],
    ).json()

    assert saved["weekly_hours_budget"] is None and saved["start_date"] is None


def test_removing_a_phase_moves_its_topics_and_keeps_their_evidence(roadmap_ids):
    detail = _roadmap(roadmap_ids, {
        "Basics": [("Topics", 2)],
        "Extras": [("Connect", 1), ("Schema registry", 1)],
    })
    ids = _phase_ids(detail)
    connect = next(t for p in detail["phases"] for t in p["topics"] if t["title"] == "Connect")
    demonstrated = demonstrate(
        client, detail["id"], ENROLMENTS[detail["id"]], connect["id"], SCOPE["subject_id"],
        response_text="Connectors move data in and out without custom code.", self_grade="yes",
    )
    assert demonstrated.status_code in (200, 201), demonstrated.text

    response = _save(
        detail["id"], title="Kafka plan",
        phases=[{"id": ids["Basics"], "name": "Basics"}],
        removed_phases=[{"id": ids["Extras"], "move_topics_to": 0}],
    )

    assert response.status_code == 200, response.text
    saved = response.json()
    assert [p["name"] for p in saved["phases"]] == ["Basics"]
    moved = saved["phases"][0]["topics"]
    # After what the phase already held, in their own order.
    assert [t["title"] for t in moved] == ["Topics", "Connect", "Schema registry"]
    assert [t["order_index"] for t in moved] == sorted(t["order_index"] for t in moved)
    # Status and evidence are untouched.
    assert next(t for t in moved if t["title"] == "Connect")["status"] == "completed"
    db = TestingSessionLocal()
    try:
        assert db.query(TopicDemonstration).filter(TopicDemonstration.topic_id == connect["id"]).count() == 1
        assert db.get(RoadmapPhase, ids["Extras"]) is None
        assert db.get(RoadmapTopic, connect["id"]).phase_id == ids["Basics"]
    finally:
        db.close()


def test_topics_can_move_into_a_phase_added_in_the_same_save(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Old": [("Topics", 2), ("Partitions", 1)]})

    saved = _save(
        detail["id"], title="Kafka plan",
        phases=[{"id": None, "name": "New home"}],
        removed_phases=[{"id": detail["phases"][0]["id"], "move_topics_to": 0}],
    ).json()

    assert [p["name"] for p in saved["phases"]] == ["New home"]
    assert [t["title"] for t in saved["phases"][0]["topics"]] == ["Topics", "Partitions"]


def test_an_empty_phase_is_removed_without_anywhere_to_move_to(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Basics": [("Topics", 2)], "Empty": []})
    ids = _phase_ids(detail)

    saved = _save(
        detail["id"], title="Kafka plan",
        phases=[{"id": ids["Basics"], "name": "Basics"}],
        removed_phases=[{"id": ids["Empty"]}],
    ).json()

    assert [p["name"] for p in saved["phases"]] == ["Basics"]


def test_removing_a_phase_with_topics_and_nowhere_to_put_them_saves_nothing(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Basics": [("Topics", 2)], "Extras": [("Connect", 1)]})
    ids = _phase_ids(detail)

    for removal in ({"id": ids["Extras"]}, {"id": ids["Extras"], "move_topics_to": 5}):
        response = _save(
            detail["id"], title="Renamed", phases=[{"id": ids["Basics"], "name": "Basics"}],
            removed_phases=[removal],
        )
        assert response.status_code == 400
        assert response.json()["detail"] == '"Extras" holds 1 topic. Choose a phase to move them to before removing it.'

    unchanged = _detail(detail['id'])
    assert unchanged["title"] == "Kafka plan"
    assert [p["name"] for p in unchanged["phases"]] == ["Basics", "Extras"]


def test_a_phase_the_editor_did_not_know_about_refuses_the_save(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Basics": [("Topics", 2)]})
    # Added after the editor read the plan -- another tab, or a re-import.
    client.post(f"/api/v1/roadmaps/{detail['id']}/phases", json={"name": "Added elsewhere"})

    response = _save(detail["id"], title="Renamed", phases=[{"id": detail["phases"][0]["id"], "name": "Basics"}])

    assert response.status_code == 409
    assert "Nothing was saved" in response.json()["detail"]
    after = _detail(detail['id'])
    assert after["title"] == "Kafka plan"
    assert [p["name"] for p in after["phases"]] == ["Basics", "Added elsewhere"]


def test_a_save_based_on_an_older_revision_is_refused_and_changes_nothing(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Basics": [("Topics", 2)]})
    opened = detail["revision"]
    phase = {"id": detail["phases"][0]["id"], "name": "Basics"}
    # Another tab saves first.
    assert _save(detail["id"], title="Saved elsewhere", phases=[phase]).status_code == 200

    stale = _save(detail["id"], title="Mine", phases=[phase], revision=opened)

    assert stale.status_code == 409
    assert "changed somewhere else" in stale.json()["detail"]
    after = _detail(detail["id"])
    assert after["title"] == "Saved elsewhere"
    assert after["revision"] == opened + 1


def test_a_plan_save_without_a_change_keeps_the_revision(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Basics": []})
    phase = {"id": detail["phases"][0]["id"], "name": "Basics"}
    assert _save(detail["id"], title="Kafka plan", phases=[phase], weekly_hours_budget=5).status_code == 200
    # The schedule is the enrolment's alone: not a shared change.
    assert _detail(detail["id"])["revision"] == detail["revision"]


def test_a_phase_listed_twice_or_kept_and_removed_is_refused(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Basics": [], "Extras": []})
    ids = _phase_ids(detail)

    twice = _save(detail["id"], title="T", phases=[
        {"id": ids["Basics"], "name": "A"}, {"id": ids["Basics"], "name": "B"}, {"id": ids["Extras"], "name": "C"},
    ])
    both = _save(detail["id"], title="T", phases=[
        {"id": ids["Basics"], "name": "A"}, {"id": ids["Extras"], "name": "C"},
    ], removed_phases=[{"id": ids["Extras"]}])

    assert twice.status_code == 400 and both.status_code == 400


def test_a_phase_from_another_roadmap_cannot_be_claimed(roadmap_ids):
    mine = _roadmap(roadmap_ids, {"Mine": []})
    theirs = _roadmap(roadmap_ids, {"Theirs": [("Theirs topic", 1)]})

    response = _save(mine["id"], title="T", phases=[
        {"id": mine["phases"][0]["id"], "name": "Mine"},
        {"id": theirs["phases"][0]["id"], "name": "Stolen"},
    ])

    assert response.status_code == 409
    assert _detail(theirs['id'])["phases"][0]["name"] == "Theirs"


@pytest.mark.parametrize("plan", [
    {"title": "   ", "phases": []},
    {"title": "T", "phases": [{"id": None, "name": "   "}]},
    {"title": "T", "phases": [], "weekly_hours_budget": 0},
    {"title": "T", "phases": [], "weekly_hours_budget": 169},
])
def test_a_plan_that_makes_no_sense_is_rejected(roadmap_ids, plan):
    detail = _roadmap(roadmap_ids, {})
    assert _save(detail["id"], **plan).status_code == 422


def test_an_unknown_roadmap_is_not_found():
    assert _save(999999, title="T", phases=[], revision=1).status_code == 404


# ---- the draft projection --------------------------------------------------


def test_a_draft_budget_is_projected_without_being_saved(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Basics": [("Topics", 7), ("Partitions", 7)]})
    start = (date.today() + timedelta(days=3)).isoformat()

    draft = _schedule(detail['id'], draft="true", start_date=start, weekly_hours_budget=7)

    assert draft["schedule_available"] is True
    assert draft["weekly_hours_budget"] == 7 and draft["start_date"] == start
    assert draft["remaining_estimated_hours"] == 14
    # Nothing was written.
    saved = _detail(detail['id'])
    assert saved["weekly_hours_budget"] is None and saved["start_date"] is None
    assert _schedule(detail['id'])["reason"] == "no_start_date"

    # And once saved, the schedule is the one the draft showed.
    _save(detail["id"], title="Kafka plan", start_date=start, weekly_hours_budget=7,
          phases=[{"id": detail["phases"][0]["id"], "name": "Basics"}])
    assert _schedule(detail['id'])["projected_end_date"] == draft["projected_end_date"]


def test_a_draft_with_no_budget_says_so_even_when_one_is_saved(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Basics": [("Topics", 3)]}, weekly_hours_budget=5, start_date="2026-01-01")

    draft = _schedule(detail['id'], draft="true", start_date="2026-01-01")

    assert draft["schedule_available"] is False
    assert draft["reason"] == "no_weekly_budget"
    assert draft["remaining_estimated_hours"] == 3


def test_remaining_hours_leave_out_finished_and_skipped_work_and_count_progress(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Basics": [("Done", 4), ("Skipped", 4), ("Half", 10), ("Unestimated", None)]})
    topics = {t["title"]: t for t in detail["phases"][0]["topics"]}
    rid = detail["id"]
    eid, sid = ENROLMENTS[rid], SCOPE["subject_id"]
    demonstrate(client, rid, eid, topics["Done"]["id"], sid,
                response_text="A full explanation of the finished topic.", self_grade="yes")
    set_progress(client, rid, eid, topics["Skipped"]["id"], sid, status="skipped")
    set_progress(client, rid, eid, topics["Half"]["id"], sid, status="in_progress", progress_percentage=50)

    schedule = _schedule(rid)

    assert schedule["remaining_estimated_hours"] == 5


def test_remaining_hours_are_unknown_when_nothing_is_estimated(roadmap_ids):
    detail = _roadmap(roadmap_ids, {"Basics": [("Unestimated", None)]})
    assert _schedule(detail['id'])["remaining_estimated_hours"] is None
