# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
test_topic_demonstrations.py

A roadmap topic is completed by demonstrating it, not by setting it.

Plan section 11: "Completion must not be a fake Mark complete action. It must be
based on evidence/success criteria." These tests hold both halves: every route
that used to set "completed" directly is refused, and the one route that remains
-- a demonstration graded against the success criterion -- moves the topic,
records the evidence, and schedules the recheck.
"""
import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.roadmap_helpers import delete_subject, demonstrate, set_progress, delete_roadmap

client = TestClient(app)

# A demonstration belongs to an enrolment: the roadmap as started in one
# preparation (Domains spec §4, M-3).
SCOPE: dict = {}
ENROLMENTS: dict = {}


@pytest.fixture(scope="module", autouse=True)
def preparation():
    made = client.post("/api/v1/subjects", json={"name": f"Demo tests {uuid.uuid4().hex[:8]}", "kind": "skill"}).json()
    SCOPE["subject_id"] = made["id"]
    yield made
    assert delete_subject(client, made["id"], made["name"]).status_code == 200


def _new_roadmap(title: str) -> int:
    made = client.post("/api/v1/roadmaps", json={"title": title, "subject_id": SCOPE["subject_id"]})
    assert made.status_code == 201, made.text
    ENROLMENTS[made.json()["id"]] = made.json()["enrolment_id"]
    return made.json()["id"]

GOOD_ANSWER = (
    "A partition is an append-only log, so ordering holds within a partition "
    "but not across partitions; the key decides which partition a record lands in."
)


@pytest.fixture
def topic():
    """A fresh roadmap with one topic that has an objective and a criterion."""
    roadmap_id = _new_roadmap(f"Demo roadmap {uuid.uuid4().hex[:6]}")
    phase = client.post(f"/api/v1/roadmaps/{roadmap_id}/phases", json={"name": "Phase 1"})
    created = client.post(
        f"/api/v1/roadmaps/{roadmap_id}/topics",
        json={
            "phase_id": phase.json()["id"],
            "title": "Topics, Partitions, Offsets",
            "learning_objective": "Understand Kafka's append-only log storage model.",
            "success_criteria": "Explain partition ordering guarantees and how offsets work.",
            "estimated_hours": 3,
        },
    )
    assert created.status_code == 201, created.text
    yield roadmap_id, created.json()["id"]
    delete_roadmap(client, roadmap_id)


def _demonstrate(roadmap_id, topic_id, grade, text=GOOD_ANSWER, enrolment_id=None):
    return demonstrate(
        client, roadmap_id, enrolment_id or ENROLMENTS[roadmap_id], topic_id, SCOPE["subject_id"],
        response_text=text, self_grade=grade,
    )


def _patch(roadmap_id, topic_id, **body):
    return set_progress(client, roadmap_id, ENROLMENTS[roadmap_id], topic_id, SCOPE["subject_id"], **body)


def _topic(roadmap_id, topic_id):
    detail = client.get(f"/api/v1/roadmaps/{roadmap_id}", params=SCOPE).json()
    return next(t for ph in detail["phases"] for t in ph["topics"] if t["id"] == topic_id)


# ---- 1. the routes that no longer complete a topic ---------------------


def test_patching_status_to_completed_is_refused(topic):
    roadmap_id, topic_id = topic

    response = _patch(roadmap_id, topic_id, status="completed")

    assert response.status_code == 400, response.text
    assert "demonstrat" in response.json()["detail"].lower()
    assert _topic(roadmap_id, topic_id)["status"] == "not_started"


def test_patching_progress_to_100_is_refused_because_it_implies_completed(topic):
    """The second, quieter route to the same place."""
    roadmap_id, topic_id = topic

    response = _patch(roadmap_id, topic_id, progress_percentage=100)

    assert response.status_code == 400, response.text
    assert _topic(roadmap_id, topic_id)["status"] == "not_started"


def test_skipping_is_still_allowed_because_it_claims_nothing(topic):
    """The honest escape hatch for material you already know.

    Skipped leaves the progress total instead of inflating it, so it does not
    claim a demonstration that never happened.
    """
    roadmap_id, topic_id = topic

    response = _patch(roadmap_id, topic_id, status="skipped")

    assert response.status_code == 200, response.text
    assert response.json()["status"] == "skipped"


# ---- 2. what a demonstration does ---------------------------------------


def test_a_yes_demonstration_completes_the_topic(topic):
    roadmap_id, topic_id = topic

    response = _demonstrate(roadmap_id, topic_id, "yes")

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["topic"]["status"] == "completed"
    assert body["topic"]["progress_percentage"] == 100
    assert body["topic"]["completed_at"] is not None
    assert body["demonstration"]["self_grade"] == "yes"
    assert body["demonstration"]["next_recheck_at"] is not None


@pytest.mark.parametrize("grade", ["partial", "not_yet"])
def test_a_partial_or_failed_demonstration_leaves_the_topic_in_progress(topic, grade):
    roadmap_id, topic_id = topic
    _patch(roadmap_id, topic_id, progress_percentage=20)

    body = _demonstrate(roadmap_id, topic_id, grade).json()

    assert body["topic"]["status"] == "in_progress"
    assert body["topic"]["completed_at"] is None


def test_a_demonstration_does_not_invent_a_progress_percentage(topic):
    """The prototype sets 65% and 30%. Nothing measured those numbers.

    Plan section 37: a number on screen needs a traceable source. So partial and
    not-yet leave the learner's own figure exactly where it was.
    """
    roadmap_id, topic_id = topic
    _patch(roadmap_id, topic_id, progress_percentage=20)

    body = _demonstrate(roadmap_id, topic_id, "partial").json()

    assert body["topic"]["progress_percentage"] == 20


def test_a_failed_recheck_moves_a_completed_topic_back(topic):
    """New evidence that it cannot be done unprompted any more."""
    roadmap_id, topic_id = topic
    assert _demonstrate(roadmap_id, topic_id, "yes").json()["topic"]["status"] == "completed"

    body = _demonstrate(roadmap_id, topic_id, "not_yet").json()

    assert body["topic"]["status"] == "in_progress"
    assert body["topic"]["completed_at"] is None


def test_a_one_word_answer_is_not_a_demonstration(topic):
    roadmap_id, topic_id = topic

    response = _demonstrate(roadmap_id, topic_id, "yes", text="offsets")

    assert response.status_code == 422, response.text
    assert _topic(roadmap_id, topic_id)["status"] == "not_started"


def test_whitespace_padding_does_not_satisfy_the_minimum(topic):
    roadmap_id, topic_id = topic

    response = _demonstrate(roadmap_id, topic_id, "yes", text="ok" + " " * 40)

    assert response.status_code == 422, response.text


# ---- 3. the recheck schedule --------------------------------------------


def test_repeated_passes_space_the_recheck_further_out(topic):
    """The same SM-2 step question reviews use: 1 day, then 6, then longer."""
    roadmap_id, topic_id = topic

    first = _demonstrate(roadmap_id, topic_id, "yes").json()["demonstration"]
    second = _demonstrate(roadmap_id, topic_id, "yes").json()["demonstration"]
    third = _demonstrate(roadmap_id, topic_id, "yes").json()["demonstration"]

    assert first["interval_days"] == 1
    assert second["interval_days"] == 6
    assert third["interval_days"] > second["interval_days"]


def test_a_failed_attempt_resets_the_recheck_to_tomorrow(topic):
    roadmap_id, topic_id = topic
    _demonstrate(roadmap_id, topic_id, "yes")
    _demonstrate(roadmap_id, topic_id, "yes")

    failed = _demonstrate(roadmap_id, topic_id, "not_yet").json()["demonstration"]

    assert failed["repetition"] == 0
    assert failed["interval_days"] == 1


# ---- 4. history is evidence ---------------------------------------------


def test_every_attempt_is_kept_newest_first(topic):
    roadmap_id, topic_id = topic
    _demonstrate(roadmap_id, topic_id, "not_yet")
    _demonstrate(roadmap_id, topic_id, "partial")
    _demonstrate(roadmap_id, topic_id, "yes")

    history = client.get(
        f"/api/v1/roadmaps/{roadmap_id}/enrolments/{ENROLMENTS[roadmap_id]}/topics/{topic_id}/demonstrations",
        params=SCOPE,
    ).json()

    assert [d["self_grade"] for d in history] == ["yes", "partial", "not_yet"]
    assert all(d["response_text"] == GOOD_ANSWER for d in history)


def test_deleting_a_topic_removes_its_demonstrations(topic):
    """CASCADE: a demonstration of a topic that no longer exists is not evidence."""
    from tests.conftest import TestingSessionLocal
    from app.models.roadmap import TopicDemonstration

    roadmap_id, topic_id = topic
    _demonstrate(roadmap_id, topic_id, "yes")
    preview = client.get(f"/api/v1/roadmaps/{roadmap_id}/topics/{topic_id}/delete-preview").json()
    assert preview["has_work"] is True
    assert preview["contexts"][0]["demonstrations"] == 1
    # Work on it: refused unless its name is typed (§6.6).
    assert client.delete(f"/api/v1/roadmaps/{roadmap_id}/topics/{topic_id}").status_code == 409

    assert client.delete(f"/api/v1/roadmaps/{roadmap_id}/topics/{topic_id}",
                         params={"confirm_name": preview["name"]}).status_code == 204

    db = TestingSessionLocal()
    try:
        remaining = db.query(TopicDemonstration).filter(TopicDemonstration.topic_id == topic_id).count()
    finally:
        db.close()
    assert remaining == 0


def test_demonstrating_a_topic_on_another_roadmap_is_a_404(topic):
    roadmap_id, topic_id = topic
    other = _new_roadmap(f"Other {uuid.uuid4().hex[:6]}")
    try:
        response = _demonstrate(other, topic_id, "yes")
        assert response.status_code == 404, response.text
        # Nor through another roadmap's enrolment.
        response = _demonstrate(roadmap_id, topic_id, "yes", enrolment_id=ENROLMENTS[other])
        assert response.status_code == 404, response.text
    finally:
        delete_roadmap(client, other)


# ---- 5. the criterion it was judged against (Domains spec §4) -------------


def test_a_demonstration_keeps_the_criterion_as_it_read_then(topic):
    """Editing a criterion bumps its revision; earlier demonstrations keep the text
    and revision they were judged against, so old evidence never changes meaning."""
    roadmap_id, topic_id = topic
    first = _demonstrate(roadmap_id, topic_id, "partial").json()["demonstration"]
    assert first["criterion_text"] == "Explain partition ordering guarantees and how offsets work."
    assert first["criterion_revision"] == 1

    edited = client.patch(f"/api/v1/roadmaps/{roadmap_id}/topics/{topic_id}",
                          json={"success_criteria": "Explain ordering, offsets and consumer lag.", "revision": 1})
    assert edited.status_code == 200, edited.text
    assert (edited.json()["criterion_revision"], edited.json()["revision"]) == (2, 2)
    # A change that leaves the criterion as it was is not a new criterion revision.
    same = client.patch(f"/api/v1/roadmaps/{roadmap_id}/topics/{topic_id}",
                        json={"title": "Topics, partitions and offsets", "revision": 2})
    assert (same.json()["criterion_revision"], same.json()["revision"]) == (2, 3)

    second = _demonstrate(roadmap_id, topic_id, "yes").json()["demonstration"]
    assert (second["criterion_text"], second["criterion_revision"]) == ("Explain ordering, offsets and consumer lag.", 2)
    history = client.get(
        f"/api/v1/roadmaps/{roadmap_id}/enrolments/{ENROLMENTS[roadmap_id]}/topics/{topic_id}/demonstrations",
        params=SCOPE,
    ).json()
    assert [(d["criterion_revision"], d["criterion_text"]) for d in history] == [
        (2, "Explain ordering, offsets and consumer lag."),
        (1, "Explain partition ordering guarantees and how offsets work."),
    ]
