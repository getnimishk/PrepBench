# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Domains phase D, part 1: creating, naming, joining, leaving and deleting Domains
(spec v1.0 §6.1, §4.4; decisions 9 and 10; §10.1 test 12).

A Domain moves nothing when created. A Track goes in only when put there, and
keeps its own history whatever happens to the Domain. Deleting a Domain with
history keeps it as a read-only tombstone; one with none is removed.
"""
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

from app.content import packs as pack_store
from app.main import app
from app.models.learning_domain import LearningDomain
from app.models.roadmap import RoadmapEnrolment
from tests.conftest import TestingSessionLocal
from tests.roadmap_helpers import delete_roadmap, delete_subject, set_progress

client = TestClient(app)
API = "/api/v1/learning-domains"


def _tag() -> str:
    return uuid.uuid4().hex[:8]


def _domain_named(name: str, **extra) -> dict:
    made = client.post(API, json={"name": name, **extra})
    assert made.status_code == 201, made.text
    return made.json()


def _domain(name: str = "Azure", **extra) -> dict:
    return _domain_named(f"{name} {_tag()}", **extra)


def _skill(label: str) -> dict:
    made = client.post("/api/v1/subjects", json={"name": f"{label} {_tag()}", "kind": "skill"})
    assert made.status_code == 201, made.text
    return made.json()


def _certification(label: str) -> dict:
    made = client.post("/api/v1/subjects", json={
        "name": f"{label} {_tag()}", "kind": "certification",
        "pass_mark": 80, "exam_question_count": 40, "exam_minutes": 60,
    })
    assert made.status_code == 201, made.text
    return made.json()


def _join(subject_id: int, domain_id) -> dict:
    res = client.put(f"/api/v1/subjects/{subject_id}/learning-domain", json={"learning_domain_id": domain_id})
    assert res.status_code == 200, res.text
    return res.json()


def _cleanup_domain(domain_id: int) -> None:
    db = TestingSessionLocal()
    try:
        domain = db.get(LearningDomain, domain_id)
        live = domain is not None and domain.deleted_at is None
    finally:
        db.close()
    if live:
        client.delete(f"{API}/{domain_id}")


def _roadmap(title: str, **scope) -> dict:
    made = client.post("/api/v1/roadmaps", json={"title": f"{title} {_tag()}", **scope})
    assert made.status_code == 201, made.text
    return made.json()


# ---- create, read, rename ------------------------------------------------------


def test_creating_a_domain_moves_nothing():
    before = {s["id"]: s.get("learning_domain_id") for s in client.get("/api/v1/subjects").json()}
    domain = _domain(description="Microsoft's data platform")
    try:
        assert domain["tracks"] == [] and domain["pack_count"] == 0 and domain["roadmap_count"] == 0
        assert domain["description"] == "Microsoft's data platform"
        assert domain["deleted_at"] is None
        after = {s["id"]: s.get("learning_domain_id") for s in client.get("/api/v1/subjects").json()}
        assert after == before
        assert any(d["id"] == domain["id"] for d in client.get(API).json())
    finally:
        _cleanup_domain(domain["id"])


def test_a_domain_name_is_its_own_among_domains_and_tracks():
    domain = _domain("Fabric")
    track = _skill("Lakehouse")
    try:
        # Another live Domain, ignoring case and spaces.
        clash = client.post(API, json={"name": f"  {domain['name'].upper()} "})
        assert clash.status_code == 400 and "already exists" in clash.json()["detail"]
        # A Track's name, either way round.
        assert client.post(API, json={"name": track["name"].lower()}).status_code == 400
        taken = client.post("/api/v1/subjects", json={"name": domain["name"], "kind": "skill"})
        assert taken.status_code == 409, taken.text
        renamed = client.put(f"/api/v1/subjects/{track['id']}", json={"name": domain["name"]})
        assert renamed.status_code == 409, renamed.text
        # Renaming a Domain follows the same rules; keeping its own name is fine.
        assert client.put(f"{API}/{domain['id']}", json={"name": track["name"]}).status_code == 400
        same = client.put(f"{API}/{domain['id']}", json={"name": domain["name"], "description": "Lakehouse"})
        assert same.status_code == 200 and same.json()["description"] == "Lakehouse"
        assert client.post(API, json={"name": "   "}).status_code == 400
        assert client.post(API, json={"name": "x", "extra": 1}).status_code == 422
        assert client.get(f"{API}/999999").status_code == 404
    finally:
        delete_subject(client, track["id"], track["name"])
        _cleanup_domain(domain["id"])


def test_a_tombstones_name_is_free_again():
    domain = _domain("Retired")
    db = TestingSessionLocal()
    try:
        row = db.get(LearningDomain, domain["id"])
        row.deleted_at = row.created_at
        db.commit()
    finally:
        db.close()
    again = client.post(API, json={"name": domain["name"]})
    assert again.status_code == 201, again.text
    _cleanup_domain(again.json()["id"])


def test_two_creates_with_one_name_end_as_one_domain_not_a_500(monkeypatch):
    """The name check sees "no Domain" once, the insert loses to the unique index,
    and the answer is the check's own (CLAUDE.md testing checklist, item 5)."""
    from app.services import learning_domain_service as svc

    name = f"Race {_tag()}"
    first = _domain_named(name)
    real = svc.live_domain_named
    calls = {"n": 0}

    def blind_once(*args, **kwargs):
        calls["n"] += 1
        return None if calls["n"] == 1 else real(*args, **kwargs)

    monkeypatch.setattr(svc, "live_domain_named", blind_once)
    res = client.post(API, json={"name": name})
    assert res.status_code == 400, res.text
    assert "already exists" in res.json()["detail"]
    assert calls["n"] >= 2
    monkeypatch.undo()
    assert sum(1 for d in client.get(API).json() if d["name"] == name) == 1
    _cleanup_domain(first["id"])


def test_the_database_refuses_two_live_domains_with_one_name_in_any_case():
    name = f"Index {_tag()}"
    db = TestingSessionLocal()
    try:
        db.add(LearningDomain(name=name))
        db.commit()
        db.add(LearningDomain(name=name.upper()))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        db.query(LearningDomain).filter(LearningDomain.name == name).delete()
        db.commit()
    finally:
        db.close()


def test_the_database_refuses_a_domain_and_a_track_sharing_a_name_in_any_case():
    """Each table's unique index can't see the other; the name triggers can (Codex, PR #130)."""
    from app.models.subject import Subject, SubjectKind

    name = f"Shared {_tag()}"
    db = TestingSessionLocal()
    try:
        track = Subject(name=name, slug=f"shared-{_tag()}", kind=SubjectKind.SKILL)
        db.add(track)
        db.commit()
        db.add(LearningDomain(name=name.upper()))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        other = LearningDomain(name=f"Other {_tag()}")
        db.add(other)
        db.commit()
        # Renaming into the other's name, either way round.
        other.name = name.lower()
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        track = db.get(Subject, track.id)
        track.name = db.get(LearningDomain, other.id).name.lower()
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # A tombstone holds no name: the Track can take it.
        tomb = db.get(LearningDomain, other.id)
        tomb.deleted_at = tomb.created_at
        db.commit()
        track = db.get(Subject, track.id)
        track.name = tomb.name
        db.commit()
        db.delete(db.get(Subject, track.id))
        db.query(LearningDomain).filter(LearningDomain.id == other.id).delete()
        db.commit()
    finally:
        db.close()


def test_a_domain_and_a_preparation_racing_for_one_name_end_as_one_not_a_500(monkeypatch):
    """Both checks see the name free; the second write meets the trigger and gets the
    check's answer (CLAUDE.md testing checklist, item 5)."""
    from app.services import learning_domain_service as dsvc
    from app.services import subject_service as ssvc

    # A preparation exists; the Domain create's check misses it once.
    track = _skill("Raced")
    real_check = dsvc.LearningDomainService._check_name
    calls = {"n": 0}

    def blind_once(self, name, exclude_id=None):
        calls["n"] += 1
        return name.strip() if calls["n"] == 1 else real_check(self, name, exclude_id)

    monkeypatch.setattr(dsvc.LearningDomainService, "_check_name", blind_once)
    res = client.post(API, json={"name": track["name"].upper()})
    assert res.status_code == 400, res.text
    assert "already called" in res.json()["detail"]
    monkeypatch.undo()

    # A Domain exists; the preparation create's and rename's checks miss it once each.
    domain = _domain("Raced")
    real_refuse = ssvc.SubjectService._refuse_a_domains_name
    seen = {"n": 0}

    def refuse_blind_once(self, name):
        seen["n"] += 1
        if seen["n"] == 1:
            return None
        return real_refuse(self, name)

    monkeypatch.setattr(ssvc.SubjectService, "_refuse_a_domains_name", refuse_blind_once)
    made = client.post("/api/v1/subjects", json={"name": domain["name"], "kind": "skill"})
    assert made.status_code == 409, made.text
    seen["n"] = 0
    renamed = client.put(f"/api/v1/subjects/{track['id']}", json={"name": domain["name"].lower()})
    assert renamed.status_code == 409, renamed.text
    monkeypatch.undo()

    assert all(s["name"].lower() != domain["name"].lower() for s in client.get("/api/v1/subjects").json())
    delete_subject(client, track["id"], track["name"])
    _cleanup_domain(domain["id"])


# ---- Tracks in and out ------------------------------------------------------------


def test_any_track_can_join_one_domain_and_leave_it():
    azure, data = _domain("Azure"), _domain("Data")
    adf, cert = _skill("ADF"), _certification("DP-203")
    try:
        # A certification joins with no skill beside it (decision 9).
        assert _join(cert["id"], azure["id"])["learning_domain_id"] == azure["id"]
        _join(adf["id"], azure["id"])
        listed = client.get(f"{API}/{azure['id']}").json()
        assert {t["id"] for t in listed["tracks"]} == {adf["id"], cert["id"]}
        assert {t["kind"] for t in listed["tracks"]} == {"skill", "certification"}
        assert client.get(f"/api/v1/subjects/{adf['id']}").json()["learning_domain_id"] == azure["id"]

        # Moving is leaving one and joining the other: in one Domain at a time.
        _join(adf["id"], data["id"])
        assert [t["id"] for t in client.get(f"{API}/{azure['id']}").json()["tracks"]] == [cert["id"]]
        assert [t["id"] for t in client.get(f"{API}/{data['id']}").json()["tracks"]] == [adf["id"]]

        assert _join(adf["id"], None)["learning_domain_id"] is None
        assert client.put(f"/api/v1/subjects/{adf['id']}/learning-domain",
                          json={"learning_domain_id": 999999}).status_code == 404
        assert client.put("/api/v1/subjects/999999/learning-domain",
                          json={"learning_domain_id": None}).status_code == 404
    finally:
        for s in (adf, cert):
            delete_subject(client, s["id"], s["name"])
        _cleanup_domain(azure["id"])
        _cleanup_domain(data["id"])


def test_leaving_archives_only_what_the_track_had_through_the_domain():
    azure = _domain("Azure")
    adf = _skill("ADF")
    own = _roadmap("ADF own", subject_id=adf["id"])
    shared = _roadmap("Azure shared")
    try:
        _join(adf["id"], azure["id"])
        assert client.post(f"/api/v1/roadmaps/{shared['id']}/associations",
                           params={"learning_domain_id": azure["id"]}).status_code == 201
        # Inherited from the Domain: the Track starts it without an association of its own.
        started = client.post(f"/api/v1/roadmaps/{shared['id']}/enrolments", params={"subject_id": adf["id"]})
        assert started.status_code == 200, started.text
        shared_eid = started.json()["id"]

        assert _join(adf["id"], None)["enrolments_archived"] == 1
        db = TestingSessionLocal()
        try:
            assert db.get(RoadmapEnrolment, shared_eid).archived_at is not None
            assert db.get(RoadmapEnrolment, own["enrolment_id"]).archived_at is None
        finally:
            db.close()
        # Joining again restores it as re-association does (decision 17, phase B): the
        # roadmap is available again and Start here brings back the same enrolment,
        # with its progress. Nothing becomes active by itself.
        _join(adf["id"], azure["id"])
        db = TestingSessionLocal()
        try:
            assert db.get(RoadmapEnrolment, shared_eid).archived_at is not None
        finally:
            db.close()
        restored = client.post(f"/api/v1/roadmaps/{shared['id']}/enrolments", params={"subject_id": adf["id"]})
        assert restored.status_code == 200, restored.text
        assert restored.json()["id"] == shared_eid
        db = TestingSessionLocal()
        try:
            assert db.get(RoadmapEnrolment, shared_eid).archived_at is None
        finally:
            db.close()
    finally:
        _join(adf["id"], None)
        delete_roadmap(client, own["id"])
        delete_roadmap(client, shared["id"])
        delete_subject(client, adf["id"], adf["name"])
        _cleanup_domain(azure["id"])


# ---- delete: test 12 and the hard delete ---------------------------------------------


def _chapter(version: int, i: int = 0) -> str:
    return pack_store.get("adf", version).chapters[i].id


def test_12_deleting_a_domain_keeps_track_histories():
    azure = _domain("Azure")
    adf, cert = _skill("ADF"), _certification("DP-203")
    own = _roadmap("ADF own", subject_id=adf["id"])
    shared = _roadmap("Azure shared")
    try:
        for s in (adf, cert):
            _join(s["id"], azure["id"])
        version = pack_store.latest("adf").version
        assert client.post(f"{API}/{azure['id']}/content-packs", json={"pack_id": "adf"}).status_code == 201
        assert client.post(f"/api/v1/roadmaps/{shared['id']}/associations",
                           params={"learning_domain_id": azure["id"]}).status_code == 201

        # The Tracks' history: an attempt, a chapter mark, progress on their own roadmap.
        uid = f"lc:{_tag()}"
        assert client.post("/api/v1/learning/attempts", json={
            "attempt_uid": uid, "challenge_id": "wip-limit-1", "concept_id": "wip", "subject_id": adf["id"],
        }).status_code == 201
        assert client.put("/api/v1/chapter-reads", json={
            "subject_id": adf["id"], "pack_id": "adf", "pack_version": version, "chapter_id": _chapter(version),
        }).status_code == 200
        phase = client.post(f"/api/v1/roadmaps/{own['id']}/phases", json={"name": "Basics"}).json()["id"]
        tid = client.post(f"/api/v1/roadmaps/{own['id']}/topics", json={
            "phase_id": phase, "title": "Triggers", "success_criteria": "Explain triggers.", "estimated_hours": 1,
        }).json()["id"]
        assert set_progress(client, own["id"], own["enrolment_id"], tid, adf["id"],
                            status="in_progress", progress_percentage=40).status_code == 200

        # The Domain's own history: a chapter mark and an enrolment of its own.
        assert client.put("/api/v1/chapter-reads", json={
            "learning_domain_id": azure["id"], "pack_id": "adf", "pack_version": version,
            "chapter_id": _chapter(version, 1),
        }).status_code == 200
        started = client.post(f"/api/v1/roadmaps/{shared['id']}/enrolments", params={"learning_domain_id": azure["id"]})
        assert started.status_code == 200, started.text
        domain_eid = started.json()["id"]

        preview = client.get(f"{API}/{azure['id']}/delete-preview").json()
        assert preview["outcome"] == "tombstone"
        assert preview["history"]["chapter_reads"] == 1 and preview["history"]["enrolments"] == 1
        assert sorted(preview["tracks_made_standalone"]) == sorted([adf["name"], cert["name"]])
        assert (preview["pins_removed"], preview["associations_removed"], preview["enrolments_archived"]) == (1, 1, 1)

        done = client.delete(f"{API}/{azure['id']}")
        assert done.status_code == 200, done.text
        assert done.json()["outcome"] == "tombstoned"

        # The tombstone: gone from the live list, kept with its history, read-only.
        assert all(d["id"] != azure["id"] for d in client.get(API).json())
        kept = next(d for d in client.get(API, params={"include_deleted": True}).json() if d["id"] == azure["id"])
        assert kept["deleted_at"] is not None and kept["tracks"] == [] and kept["pack_count"] == 0
        assert client.put(f"{API}/{azure['id']}", json={"description": "x"}).status_code == 409
        assert client.delete(f"{API}/{azure['id']}").status_code == 409
        assert client.get(f"{API}/{azure['id']}/delete-preview").status_code == 409
        assert client.put(f"/api/v1/subjects/{adf['id']}/learning-domain",
                          json={"learning_domain_id": azure["id"]}).status_code == 409
        db = TestingSessionLocal()
        try:
            assert db.get(RoadmapEnrolment, domain_eid).archived_at is not None
        finally:
            db.close()
        marks = client.get("/api/v1/chapter-reads", params={
            "learning_domain_id": azure["id"], "pack_id": "adf", "pack_version": version}).json()
        assert [m["chapter_id"] for m in marks] == [_chapter(version, 1)]
        # Never in "no context".
        assert client.get("/api/v1/chapter-reads", params={"pack_id": "adf", "pack_version": version}).json() == []

        # Every Track is standalone, with all of its own history.
        for s in (adf, cert):
            assert client.get(f"/api/v1/subjects/{s['id']}").json()["learning_domain_id"] is None
        got = client.get(f"/api/v1/learning/attempts/{uid}", params={"subject_id": adf["id"]})
        assert got.status_code == 200, got.text
        mine = client.get("/api/v1/chapter-reads", params={
            "subject_id": adf["id"], "pack_id": "adf", "pack_version": version}).json()
        assert [m["chapter_id"] for m in mine] == [_chapter(version)]
        detail = client.get(f"/api/v1/roadmaps/{own['id']}", params={"subject_id": adf["id"]}).json()
        topic = next(t for p in detail["phases"] for t in p["topics"] if t["id"] == tid)
        assert (topic["status"], topic["progress_percentage"]) == ("in_progress", 40)
        # It reads no guide from the Domain any more.
        assert client.get(f"/api/v1/subjects/{adf['id']}").json()["content_packs"] == []
    finally:
        delete_roadmap(client, own["id"])
        for s in (adf, cert):
            delete_subject(client, s["id"], s["name"])


def test_a_domain_with_no_history_is_removed_completely():
    azure = _domain("Empty")
    adf = _skill("ADF")
    try:
        _join(adf["id"], azure["id"])
        assert client.post(f"{API}/{azure['id']}/content-packs", json={"pack_id": "kafka"}).status_code == 201
        preview = client.get(f"{API}/{azure['id']}/delete-preview").json()
        assert preview["outcome"] == "delete" and preview["pins_removed"] == 1
        done = client.delete(f"{API}/{azure['id']}").json()
        assert done["outcome"] == "deleted" and done["tracks_made_standalone"] == [adf["name"]]
        assert client.get(f"{API}/{azure['id']}").status_code == 404
        assert client.get(f"/api/v1/subjects/{adf['id']}").json()["learning_domain_id"] is None
    finally:
        delete_subject(client, adf["id"], adf["name"])
