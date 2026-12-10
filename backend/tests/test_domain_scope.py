# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Domains phase D, part 2: a Domain as a context of its own (spec v1.0 §6.9-§6.11, §7).

A Domain's scenario attempts, lab runs and Say-it answers are its own rows
(`learning_domain_id` set). They are reached only from the Domain: never from one
of its Tracks, never as "no preparation", never in the shared interview library.
Workspace and Evidence show a Domain only its own rows, never its Tracks'. A
deleted Domain's rows stay readable and can't be changed.
"""
import uuid

from fastapi.testclient import TestClient

from app.main import app
from app.models.learning_attempt import LearningAttempt
from app.services.portfolio_sources import classify

client = TestClient(app)
ATTEMPTS = "/api/v1/learning/attempts"
BY_SOURCE = "/api/v1/interview-questions/by-source"


def _tag() -> str:
    return uuid.uuid4().hex[:8]


def _domain(pack: str | None = None) -> dict:
    made = client.post("/api/v1/learning-domains", json={"name": f"Domain {_tag()}"})
    assert made.status_code == 201, made.text
    domain = made.json()
    if pack:
        pinned = client.post(f"/api/v1/learning-domains/{domain['id']}/content-packs", json={"pack_id": pack})
        assert pinned.status_code == 201, pinned.text
    return domain


def _skill(domain_id: int | None = None) -> dict:
    made = client.post("/api/v1/subjects", json={"name": f"Skill {_tag()}", "kind": "skill"})
    assert made.status_code == 201, made.text
    skill = made.json()
    if domain_id is not None:
        moved = client.put(f"/api/v1/subjects/{skill['id']}/learning-domain", json={"learning_domain_id": domain_id})
        assert moved.status_code == 200, moved.text
    return skill


def _tombstone(domain_id: int) -> None:
    gone = client.delete(f"/api/v1/learning-domains/{domain_id}")
    assert gone.status_code == 200, gone.text
    assert gone.json()["outcome"] == "tombstoned"


def _start(uid: str, *, subject_id=None, learning_domain_id=None, challenge="kafka/1/check/0"):
    body = {"attempt_uid": uid, "challenge_id": challenge, "concept_id": "kafka/basics",
            "scenario_fingerprint": "pack_version=2"}
    if subject_id is not None:
        body["subject_id"] = subject_id
    if learning_domain_id is not None:
        body["learning_domain_id"] = learning_domain_id
    return client.post(ATTEMPTS, json=body)


def _say_it(source_ref: str, *, subject_id=None, learning_domain_id=None, answer="Keys pick partitions."):
    body = {"source_ref": source_ref, "question_text": "How would you explain keys?", "prepared_answer": answer}
    if subject_id is not None:
        body["subject_id"] = subject_id
    if learning_domain_id is not None:
        body["learning_domain_id"] = learning_domain_id
    return client.put(BY_SOURCE, json=body)


# ---- attempts ----------------------------------------------------------------------------------


def test_a_domains_attempt_is_reached_only_from_that_domain():
    domain = _domain()
    track = _skill(domain["id"])
    uid = f"d{domain['id']}:kafka@2:{_tag()}:c0"
    made = _start(uid, learning_domain_id=domain["id"])
    assert made.status_code == 201, made.text
    assert made.json()["learning_domain_id"] == domain["id"]
    assert made.json()["subject_id"] is None

    assert client.get(f"{ATTEMPTS}/{uid}", params={"learning_domain_id": domain["id"]}).status_code == 200
    # Not from its own Track, not as "no preparation", not from another Domain: the unknown-uid 404.
    assert client.get(f"{ATTEMPTS}/{uid}", params={"subject_id": track["id"]}).status_code == 404
    assert client.get(f"{ATTEMPTS}/{uid}").status_code == 404
    assert client.get(f"{ATTEMPTS}/{uid}", params={"learning_domain_id": _domain()["id"]}).status_code == 404

    listed = [a["attempt_uid"] for a in client.get(ATTEMPTS, params={"learning_domain_id": domain["id"]}).json()]
    assert listed == [uid]
    assert uid not in [a["attempt_uid"] for a in client.get(ATTEMPTS).json()]
    assert uid not in [a["attempt_uid"] for a in client.get(ATTEMPTS, params={"subject_id": track["id"]}).json()]

    # Patched only from the Domain.
    assert client.patch(f"{ATTEMPTS}/{uid}", params={"subject_id": track["id"]},
                        json={"prediction": "2"}).status_code == 404
    assert client.patch(f"{ATTEMPTS}/{uid}", params={"learning_domain_id": domain["id"]},
                        json={"prediction": "2"}).status_code == 200


def test_an_attempt_names_one_context_and_stays_in_it():
    domain = _domain()
    track = _skill()
    both = _start(f"x{_tag()}", subject_id=track["id"], learning_domain_id=domain["id"])
    assert both.status_code == 400
    assert client.get(ATTEMPTS, params={"subject_id": track["id"], "learning_domain_id": domain["id"]}).status_code == 400
    assert _start(f"x{_tag()}", learning_domain_id=10_000_000).status_code == 404

    uid = f"d{domain['id']}:kafka@2:{_tag()}:c1"
    assert _start(uid, learning_domain_id=domain["id"]).status_code == 201
    moved = client.patch(f"{ATTEMPTS}/{uid}", params={"learning_domain_id": domain["id"]},
                         json={"subject_id": track["id"]})
    assert moved.status_code == 400
    other = _domain()
    moved = client.patch(f"{ATTEMPTS}/{uid}", params={"learning_domain_id": domain["id"]},
                         json={"learning_domain_id": other["id"]})
    assert moved.status_code == 400

    # A retried create from the same Domain is the same attempt; from a Track it is a 409.
    assert _start(uid, learning_domain_id=domain["id"]).status_code == 201
    taken = _start(uid, subject_id=track["id"])
    assert taken.status_code == 409
    assert "prediction" not in taken.text


def test_a_deleted_domains_attempts_stay_readable_and_never_change():
    domain = _domain()
    uid = f"d{domain['id']}:kafka@2:{_tag()}:c0"
    assert _start(uid, learning_domain_id=domain["id"]).status_code == 201
    _tombstone(domain["id"])

    assert client.get(f"{ATTEMPTS}/{uid}", params={"learning_domain_id": domain["id"]}).status_code == 200
    assert client.patch(f"{ATTEMPTS}/{uid}", params={"learning_domain_id": domain["id"]},
                        json={"prediction": "2"}).status_code == 409
    assert _start(f"d{domain['id']}:kafka@2:{_tag()}:c0", learning_domain_id=domain["id"]).status_code == 409


# ---- Say-it answers ------------------------------------------------------------------------------


def test_a_domains_say_it_answer_is_its_own_and_never_in_the_shared_library():
    domain = _domain()
    track = _skill(domain["id"])
    ref = f"kafka@2/{_tag()}/say/po"

    saved = _say_it(ref, learning_domain_id=domain["id"])
    assert saved.status_code == 200, saved.text
    question = saved.json()["question"]
    assert question["learning_domain_id"] == domain["id"] and question["subject_id"] is None

    # The same source saved by its Track is a second, separate row.
    in_track = _say_it(ref, subject_id=track["id"], answer="The Track's own answer.")
    assert in_track.json()["created"] is True
    assert in_track.json()["question"]["id"] != question["id"]
    again = _say_it(ref, learning_domain_id=domain["id"], answer="Changed.")
    assert again.json()["created"] is False and again.json()["question"]["id"] == question["id"]

    def ids(**params):
        return [q["id"] for q in client.get("/api/v1/interview-questions", params={"limit": 500, **params}).json()["items"]]

    assert ids(learning_domain_id=domain["id"]) == [question["id"]]
    assert question["id"] not in ids()
    assert question["id"] not in ids(subject_id=track["id"])

    one = f"/api/v1/interview-questions/{question['id']}"
    assert client.get(one, params={"learning_domain_id": domain["id"]}).status_code == 200
    assert client.get(one).status_code == 404
    assert client.get(one, params={"subject_id": track["id"]}).status_code == 404

    assert client.get("/api/v1/learning-domains/" + str(domain["id"])).json()["saved_answer_count"] == 1
    assert _say_it(ref, subject_id=track["id"], learning_domain_id=domain["id"]).status_code == 400


def test_a_deleted_domain_takes_no_new_say_it_answer():
    domain = _domain()
    assert _say_it(f"kafka@2/{_tag()}/say/po", learning_domain_id=domain["id"]).status_code == 200
    _tombstone(domain["id"])
    assert _say_it(f"kafka@2/{_tag()}/say/po", learning_domain_id=domain["id"]).status_code == 409
    listed = client.get("/api/v1/interview-questions", params={"learning_domain_id": domain["id"]}).json()
    assert listed["total"] == 1


# ---- Workspace and Evidence ---------------------------------------------------------------------


def _done(uid: str, scope: dict, explanation: str | None = None) -> None:
    assert client.patch(f"{ATTEMPTS}/{uid}", params=scope, json={"prediction": "2"}).status_code == 200
    assert client.patch(f"{ATTEMPTS}/{uid}", params=scope, json={"completed": True, "correct": True}).status_code == 200
    if explanation:
        assert client.patch(f"{ATTEMPTS}/{uid}", params=scope, json={"explanation_text": explanation}).status_code == 200


def test_workspace_and_evidence_show_a_domain_only_its_own_rows():
    domain = _domain()
    track = _skill(domain["id"])
    d_uid = f"d{domain['id']}:kafka@2:{_tag()}:lens:po"
    t_uid = f"s{track['id']}:kafka@2:{_tag()}:lens:po"
    assert _start(d_uid, learning_domain_id=domain["id"], challenge="kafka/1/lens/po").status_code == 201
    assert _start(t_uid, subject_id=track["id"], challenge="kafka/1/lens/po").status_code == 201
    _done(d_uid, {"learning_domain_id": domain["id"]}, "The Domain's notes.")
    _done(t_uid, {"subject_id": track["id"]}, "The Track's notes.")

    ws = client.get("/api/v1/workspace", params={"learning_domain_id": domain["id"]}).json()
    assert ws["learning_domain_id"] == domain["id"] and ws["subject_id"] is None
    assert [i["id"] for i in ws["items"]] == [f"attempt:{d_uid}"]
    track_ws = client.get("/api/v1/workspace", params={"subject_id": track["id"]}).json()
    assert [i["id"] for i in track_ws["items"]] == [f"attempt:{t_uid}"]
    assert f"attempt:{d_uid}" not in [i["id"] for i in client.get("/api/v1/workspace").json()["items"]]

    ev = client.get("/api/v1/evidence", params={"learning_domain_id": domain["id"]}).json()
    assert ev["learning_domain_id"] == domain["id"]
    assert [i["id"] for i in ev["items"]] == [f"attempt:{d_uid}"]
    # No unowned formats (system design, design reviews): they belong to no context only.
    assert all(i["source"] != "interview" for i in ev["items"])

    assert client.get("/api/v1/workspace", params={"subject_id": track["id"],
                                                   "learning_domain_id": domain["id"]}).status_code == 400
    assert client.get("/api/v1/evidence", params={"learning_domain_id": 10_000_000}).status_code == 404

    # A deleted Domain's work stays readable.
    _tombstone(domain["id"])
    ws = client.get("/api/v1/workspace", params={"learning_domain_id": domain["id"]}).json()
    assert [i["id"] for i in ws["items"]] == [f"attempt:{d_uid}"]


def test_a_domains_lab_run_carries_the_domain_in_its_id():
    domain = _domain()
    sid = f"d{domain['id']}"
    scope = {"learning_domain_id": domain["id"]}
    for stage in ("predict", "reason", "apply", "retrieve"):
        uid = f"kb:{sid}:keys:r1:{stage}"
        made = _start(uid, learning_domain_id=domain["id"], challenge=f"kafka.lab.keys.{stage}")
        assert made.status_code == 201, made.text
        client.patch(f"{ATTEMPTS}/{uid}", params=scope, json={"prediction": "a"})
    items = client.get("/api/v1/workspace", params=scope).json()["items"]
    assert [i["id"] for i in items] == [f"lab_run:{sid}:kafka:keys:1"]


# ---- ids: a Domain's scenario id is never a lab's ----------------------------------------------


def _row(uid: str, challenge: str, **owner) -> LearningAttempt:
    return LearningAttempt(attempt_uid=uid, challenge_id=challenge, concept_id="c", scenario_fingerprint="", **owner)


def test_dbl_is_the_databricks_lab_and_d_n_is_a_domains_scenario():
    lab = classify(_row("dbl:7:governance.drop:r1:predict", "databricks.lab.governance.predict", subject_id=7))
    assert lab.family == "adf_lab" and lab.ref["lab"] == "databricks"
    in_domain = classify(_row("dbl:d7:governance.drop:r1:predict", "databricks.lab.governance.predict",
                              learning_domain_id=7))
    assert in_domain.family == "adf_lab" and in_domain.ref["track"] == "governance.drop"
    adf = classify(_row("ab:d7:watermark:r2:apply", "adf.lab.watermark.apply", learning_domain_id=7))
    assert adf.family == "adf_lab" and adf.ref["run"] == "2"

    scenario = classify(_row("d7:databricks@2:ingest:c0", "databricks/ingest/check/0", learning_domain_id=7))
    assert scenario.family == "scenario_check"
    # A Domain scenario id is never read as a lab run, even in a lab's challenge family.
    assert classify(_row("d7:databricks@2:ingest:c0", "databricks.lab.ingest.predict",
                         learning_domain_id=7)).family != "adf_lab"


# ---- the all-contexts overview -----------------------------------------------------------------


def test_home_lists_live_domains_with_their_tracks_and_adds_nothing_up():
    domain = _domain()
    track = _skill(domain["id"])
    gone = _domain()
    client.post(ATTEMPTS, json={"attempt_uid": f"d{gone['id']}:x@1:{_tag()}:c0", "challenge_id": "x/1/check/0",
                                "concept_id": "x", "learning_domain_id": gone["id"]})
    _tombstone(gone["id"])

    body = client.get("/api/v1/home").json()
    listed = {d["id"]: d for d in body["domains"]}
    assert listed[domain["id"]]["subject_ids"] == [track["id"]]
    assert gone["id"] not in listed
    assert set(listed[domain["id"]]) == {"id", "name", "subject_ids"}


def test_a_domain_carries_its_guides_for_its_capabilities():
    domain = _domain("kafka")
    body = client.get(f"/api/v1/learning-domains/{domain['id']}").json()
    assert [p["pack_id"] for p in body["content_packs"]] == ["kafka"]
    assert body["content_packs"][0]["chapter_count"] > 0
    assert body["saved_answer_count"] == 0


# ---- roadmaps made in a Domain -------------------------------------------------------------------


def _topics() -> list:
    return [{"title": "Topics and partitions", "phase_name": "Basics"}]


def test_a_roadmap_made_or_imported_in_a_domain_is_the_domains_and_started_there():
    domain = _domain()
    made = client.post("/api/v1/roadmaps", json={"title": f"Plan {_tag()}", "learning_domain_id": domain["id"]})
    assert made.status_code == 201, made.text
    assert made.json()["status_here"] == "active"
    assert made.json()["associated_subject_ids"] == []

    imported = client.post("/api/v1/roadmaps/import/confirm", json={
        "title": f"Book {_tag()}", "topics": _topics(), "learning_domain_id": domain["id"],
    })
    assert imported.status_code == 201, imported.text
    rid = imported.json()["roadmap_id"]
    here = client.get(f"/api/v1/roadmaps/{rid}", params={"learning_domain_id": domain["id"]}).json()
    assert here["status_here"] == "active"

    # Its Tracks see it as the Domain's (inherited), not as their own enrolment.
    skill = _skill(domain["id"])
    assert client.get(f"/api/v1/roadmaps/{rid}", params={"subject_id": skill["id"]}).json()["status_here"] == "inherited"

    both = client.post("/api/v1/roadmaps", json={"title": "x", "subject_id": skill["id"], "learning_domain_id": domain["id"]})
    assert both.status_code == 400


def test_a_deleted_domain_takes_no_new_roadmap():
    domain = _domain()
    assert _start(f"d{domain['id']}:kafka@2:{_tag()}:c0", learning_domain_id=domain["id"]).status_code == 201
    _tombstone(domain["id"])
    made = client.post("/api/v1/roadmaps", json={"title": "x", "learning_domain_id": domain["id"]})
    assert made.status_code == 409
    imported = client.post("/api/v1/roadmaps/import/confirm", json={
        "title": "x", "topics": _topics(), "learning_domain_id": domain["id"],
    })
    assert imported.status_code == 409
