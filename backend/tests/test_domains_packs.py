# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Domains phase C: packs and versions per context, and chapter read marks
(spec v1.0 §6.2, §6.8, §6.13; §10.1 tests 11 and 13, and the chapter half of 10).

A Domain pins packs; a skill Track in it follows the Domain's version unless it
pins its own (an explicit override). A certification never pins a pack and reads
its Domain's, while its readiness stays its own. A chapter read mark belongs to
one context and one pack version.

Domains can't be created through the API until phase D, so these tests make the
Domain row and put Tracks in it directly.
"""
import uuid
from datetime import datetime, UTC

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

from app.content import packs as pack_store
from app.main import app
from app.models.chapter_read import ChapterRead
from app.models.exam_session import ExamSession, ExamStatus
from app.models.learning_domain import LearningDomain
from app.models.subject import Subject
from tests.conftest import TestingSessionLocal
from tests.roadmap_helpers import delete_roadmap, delete_subject

client = TestClient(app)


def _skill(label: str) -> dict:
    made = client.post("/api/v1/subjects", json={"name": f"{label} {uuid.uuid4().hex[:8]}", "kind": "skill"})
    assert made.status_code == 201, made.text
    return made.json()


def _certification(label: str) -> dict:
    made = client.post("/api/v1/subjects", json={
        "name": f"{label} {uuid.uuid4().hex[:8]}", "kind": "certification",
        "pass_mark": 80, "exam_question_count": 40, "exam_minutes": 60,
    })
    assert made.status_code == 201, made.text
    return made.json()


def _domain(name: str = "Azure") -> int:
    db = TestingSessionLocal()
    try:
        domain = LearningDomain(name=f"{name} {uuid.uuid4().hex[:8]}")
        db.add(domain)
        db.commit()
        return domain.id
    finally:
        db.close()


def _join(subject_id: int, domain_id) -> None:
    db = TestingSessionLocal()
    try:
        db.get(Subject, subject_id).learning_domain_id = domain_id
        db.commit()
    finally:
        db.close()


def _tombstone(domain_id: int) -> None:
    db = TestingSessionLocal()
    try:
        db.get(LearningDomain, domain_id).deleted_at = datetime.now(UTC).replace(tzinfo=None)
        db.commit()
    finally:
        db.close()


def _drop_domain(domain_id: int) -> None:
    db = TestingSessionLocal()
    try:
        domain = db.get(LearningDomain, domain_id)
        if domain is not None:
            db.query(Subject).filter(Subject.learning_domain_id == domain_id).update({Subject.learning_domain_id: None})
            db.delete(domain)
            db.commit()
    finally:
        db.close()


def _packs(subject_id: int) -> dict:
    res = client.get(f"/api/v1/subjects/{subject_id}")
    assert res.status_code == 200, res.text
    return {p["pack_id"]: p for p in res.json()["content_packs"]}


def _pin_domain(domain_id: int, pack_id: str, version=None) -> dict:
    body = {"pack_id": pack_id, **({"version": version} if version else {})}
    res = client.post(f"/api/v1/learning-domains/{domain_id}/content-packs", json=body)
    assert res.status_code == 201, res.text
    return res.json()


@pytest.fixture
def world():
    """The Azure Domain, with ADF (follows), Fabric (overrides) and a certification."""
    domain = _domain()
    adf, fabric, cert = _skill("ADF"), _skill("Fabric"), _certification("DP-203")
    for s in (adf, fabric, cert):
        _join(s["id"], domain)
    yield {"domain": domain, "adf": adf, "fabric": fabric, "cert": cert}
    for s in (adf, fabric, cert):
        delete_subject(client, s["id"], s["name"])
    _drop_domain(domain)


# ---- test 11: a Domain version change leaves a Track override intact ----------


def test_a_domain_version_change_leaves_a_track_override_intact(world):
    domain, adf, fabric = world["domain"], world["adf"]["id"], world["fabric"]["id"]
    _pin_domain(domain, "adf", version=2)
    own = client.post(f"/api/v1/subjects/{fabric}/content-packs", json={"pack_id": "adf", "version": 1})
    assert own.status_code == 201, own.text
    assert own.json()["pack_version"] == 1
    assert own.json()["source"] == "own"
    assert own.json()["domain_version"] == 2

    # The upgrade dialog's lists, before the change.
    followers = client.get("/api/v1/contexts/pack-followers",
                           params={"learning_domain_id": domain, "pack_id": "adf"}).json()
    assert followers["domain_version"] == 2
    assert {f["subject_id"] for f in followers["following"]} == {adf, world["cert"]["id"]}
    assert [(f["subject_id"], f["own_version"]) for f in followers["overriding"]] == [(fabric, 1)]

    upgraded = client.put(f"/api/v1/learning-domains/{domain}/content-packs/adf", json={"version": 3})
    assert upgraded.status_code == 200, upgraded.text
    assert upgraded.json()["pack_version"] == 3

    follows = _packs(adf)["adf"]
    assert (follows["pack_version"], follows["source"], follows["domain_version"]) == (3, "domain", 3)
    assert follows["domain_name"].startswith("Azure")
    kept = _packs(fabric)["adf"]
    assert (kept["pack_version"], kept["source"], kept["domain_version"]) == (1, "own", 3)

    # Removing the override: Fabric follows the Domain again, at the Domain's version.
    assert client.delete(f"/api/v1/subjects/{fabric}/content-packs/adf").status_code == 204
    again = _packs(fabric)["adf"]
    assert (again["pack_version"], again["source"]) == (3, "domain")


def test_a_track_cannot_upgrade_or_detach_its_domains_pin(world):
    _pin_domain(world["domain"], "adf", version=2)
    adf = world["adf"]["id"]
    assert client.put(f"/api/v1/subjects/{adf}/content-packs/adf", json={"version": 3}).status_code == 404
    assert client.delete(f"/api/v1/subjects/{adf}/content-packs/adf").status_code == 404
    assert _packs(adf)["adf"]["pack_version"] == 2


def test_a_standalone_track_reads_only_its_own_pins_and_a_migrated_pin_says_so():
    solo = _skill("Solo")
    try:
        client.post(f"/api/v1/subjects/{solo['id']}/content-packs", json={"pack_id": "kafka"})
        pack = _packs(solo["id"])["kafka"]
        assert (pack["source"], pack["origin"], pack["domain_name"], pack["domain_version"]) == (
            "own", "learner", None, None,
        )
    finally:
        delete_subject(client, solo["id"], solo["name"])


# ---- test 13: a certification in a Domain keeps independent readiness ---------


def _mock(subject: dict, score: float) -> None:
    db = TestingSessionLocal()
    try:
        now = datetime.now(UTC).replace(tzinfo=None)
        db.add(ExamSession(
            title=f"Mock {uuid.uuid4().hex[:6]}", session_kind="mock", source="learner",
            status=ExamStatus.COMPLETED, subject_id=subject["id"], certification=subject.get("certification"),
            total_questions=40, answered_questions=40, score_percentage=score, start_time=now, end_time=now,
        ))
        db.commit()
    finally:
        db.close()


def test_a_certification_in_a_domain_keeps_independent_readiness(world):
    cert = world["cert"]
    other = _certification("AZ-900")
    try:
        _mock(cert, 90.0)
        _mock(cert, 85.0)
        before = client.get(f"/api/v1/subjects/{cert['id']}").json()["readiness"]

        _join(other["id"], world["domain"])
        _mock(other, 40.0)
        _pin_domain(world["domain"], "kafka")

        after = client.get(f"/api/v1/subjects/{cert['id']}").json()
        # The Domain gave it a guide, and nothing else: its readiness is its own mocks.
        assert after["readiness"] == before
        assert after["readiness"]["mock_count"] == 2
        assert client.get(f"/api/v1/subjects/{other['id']}").json()["readiness"]["mock_count"] == 1
        assert after["content_packs"][0]["pack_id"] == "kafka"
        assert after["content_packs"][0]["source"] == "domain"

        # A certification never pins a pack itself, in a Domain or not.
        refused = client.post(f"/api/v1/subjects/{cert['id']}/content-packs", json={"pack_id": "adf"})
        assert refused.status_code == 400
        assert "through its Domain" in refused.json()["detail"]
    finally:
        delete_subject(client, other["id"], other["name"])


def test_a_standalone_certification_reads_no_guide(world):
    _pin_domain(world["domain"], "kafka")
    loner = _certification("CCDAK")
    try:
        assert _packs(loner["id"]) == {}
    finally:
        delete_subject(client, loner["id"], loner["name"])


def test_a_certification_ignores_a_pin_of_its_own_and_reads_its_domains(world):
    """A certification can't attach a pack, but a pin row could still exist (written
    before the rule, or by hand). It is never read: decision 6."""
    from app.models.context_pack_pin import ContextPackPin

    _pin_domain(world["domain"], "adf", version=3)
    db = TestingSessionLocal()
    try:
        db.add(ContextPackPin(subject_id=world["cert"]["id"], pack_id="adf", pack_version=1, origin="migrated"))
        db.commit()
    finally:
        db.close()
    pack = _packs(world["cert"]["id"])["adf"]
    assert (pack["pack_version"], pack["source"]) == (3, "domain")


# ---- Domain pins -----------------------------------------------------------


def test_domain_pins_refuse_an_unknown_domain_a_repeat_and_a_tombstone(world):
    domain = world["domain"]
    assert client.post("/api/v1/learning-domains/999999/content-packs", json={"pack_id": "adf"}).status_code == 404
    _pin_domain(domain, "adf")
    assert client.post(f"/api/v1/learning-domains/{domain}/content-packs", json={"pack_id": "adf"}).status_code == 409
    assert client.post(f"/api/v1/learning-domains/{domain}/content-packs",
                       json={"pack_id": "adf", "version": 99}).status_code in (404, 409)
    listed = client.get(f"/api/v1/learning-domains/{domain}/content-packs").json()
    assert [p["pack_id"] for p in listed] == ["adf"]

    _tombstone(domain)
    assert client.post(f"/api/v1/learning-domains/{domain}/content-packs", json={"pack_id": "kafka"}).status_code == 409
    assert client.delete(f"/api/v1/learning-domains/{domain}/content-packs/adf").status_code == 409
    # Read-only, never gone: the followers can still be read.
    assert client.get("/api/v1/contexts/pack-followers",
                      params={"learning_domain_id": domain, "pack_id": "adf"}).status_code == 200


def test_a_track_in_a_tombstoned_domain_reads_none_of_its_pins(world):
    _pin_domain(world["domain"], "adf")
    _tombstone(world["domain"])
    assert "adf" not in _packs(world["adf"]["id"])


def test_roadmap_chapter_links_come_from_the_viewing_tracks_effective_pack(world):
    """Phase 7's topic -> chapter link, read through the Domain's pin (§6.3)."""
    adf = world["adf"]["id"]
    made = client.post("/api/v1/roadmaps", json={"title": f"ADF {uuid.uuid4().hex[:6]}", "subject_id": adf}).json()
    try:
        before = client.get(f"/api/v1/roadmaps/{made['id']}", params={"subject_id": adf}).json()
        assert before["linked_pack_id"] is None
        _pin_domain(world["domain"], "adf")
        after = client.get(f"/api/v1/roadmaps/{made['id']}", params={"subject_id": adf}).json()
        assert (after["linked_pack_id"], after["linked_pack_version"]) == ("adf", pack_store.latest("adf").version)
    finally:
        delete_roadmap(client, made["id"])


# ---- chapter reads (decision 21; test 10, chapters) ---------------------------


def _chapter(pack_id: str, version: int, index: int = 0) -> str:
    return pack_store.get(pack_id, version).chapters[index].id


def _mark(method: str, **body):
    return client.request(method, "/api/v1/chapter-reads", json=body)


def _reads(pack_id: str, version: int, **ctx) -> list:
    res = client.get("/api/v1/chapter-reads", params={"pack_id": pack_id, "pack_version": version, **ctx})
    assert res.status_code == 200, res.text
    return [r["chapter_id"] for r in res.json()]


def test_reading_in_one_context_leaves_another_unread(world):
    domain, adf, fabric = world["domain"], world["adf"]["id"], world["fabric"]["id"]
    _pin_domain(domain, "adf", version=3)
    first = _chapter("adf", 3)

    marked = _mark("PUT", subject_id=adf, pack_id="adf", pack_version=3, chapter_id=first)
    assert marked.status_code == 200, marked.text
    assert _reads("adf", 3, subject_id=adf) == [first]
    # Fabric reads the same guide through the same Domain, and its chapter is unread.
    assert _reads("adf", 3, subject_id=fabric) == []
    # The Domain is a context of its own: the Track's mark is not its mark, nor the reverse.
    assert _reads("adf", 3, learning_domain_id=domain) == []
    assert _mark("PUT", learning_domain_id=domain, pack_id="adf", pack_version=3,
                 chapter_id=_chapter("adf", 3, 1)).status_code == 200
    assert _reads("adf", 3, subject_id=adf) == [first]
    # No context is never "all".
    assert _reads("adf", 3) == []


def test_a_mark_is_for_the_version_read_and_upgrading_shows_the_new_one_unread():
    solo = _skill("Solo")
    try:
        client.post(f"/api/v1/subjects/{solo['id']}/content-packs", json={"pack_id": "adf", "version": 2})
        first = _chapter("adf", 2)
        assert _mark("PUT", subject_id=solo["id"], pack_id="adf", pack_version=2, chapter_id=first).status_code == 200
        # Not the version it reads: refused, nothing recorded.
        refused = _mark("PUT", subject_id=solo["id"], pack_id="adf", pack_version=3, chapter_id=_chapter("adf", 3))
        assert refused.status_code == 400

        client.put(f"/api/v1/subjects/{solo['id']}/content-packs/adf", json={"version": 3})
        assert _reads("adf", 3, subject_id=solo["id"]) == []
        assert _reads("adf", 2, subject_id=solo["id"]) == [first]  # history, still readable
    finally:
        delete_subject(client, solo["id"], solo["name"])


def test_a_mark_needs_a_context_a_guide_it_reads_and_a_real_chapter():
    solo = _skill("Solo")
    try:
        body = {"pack_id": "kafka", "pack_version": pack_store.latest("kafka").version,
                "chapter_id": _chapter("kafka", pack_store.latest("kafka").version)}
        assert _mark("PUT", **body).status_code == 400  # no context
        assert _mark("PUT", subject_id=solo["id"], **body).status_code == 400  # doesn't read kafka
        assert _mark("PUT", subject_id=999999, **body).status_code == 404
        assert _mark("PUT", subject_id=solo["id"], learning_domain_id=1, **body).status_code == 400
        client.post(f"/api/v1/subjects/{solo['id']}/content-packs", json={"pack_id": "kafka"})
        assert _mark("PUT", subject_id=solo["id"], **{**body, "chapter_id": "no-such-chapter"}).status_code == 404
        assert _mark("PUT", subject_id=solo["id"], **body).status_code == 200
    finally:
        delete_subject(client, solo["id"], solo["name"])


def test_marking_twice_makes_one_row_and_undo_deletes_it():
    solo = _skill("Solo")
    try:
        client.post(f"/api/v1/subjects/{solo['id']}/content-packs", json={"pack_id": "adls"})
        version = pack_store.latest("adls").version
        body = {"subject_id": solo["id"], "pack_id": "adls", "pack_version": version, "chapter_id": _chapter("adls", version)}
        a, b = _mark("PUT", **body), _mark("PUT", **body)
        assert a.status_code == b.status_code == 200
        assert a.json()["read_at"] == b.json()["read_at"]
        assert len(_reads("adls", version, subject_id=solo["id"])) == 1

        assert _mark("DELETE", **body).status_code == 204
        assert _reads("adls", version, subject_id=solo["id"]) == []
        assert _mark("DELETE", **body).status_code == 204  # nothing to undo: still fine
    finally:
        delete_subject(client, solo["id"], solo["name"])


def test_two_first_marks_of_one_chapter_end_as_one_row_not_a_failure(monkeypatch):
    """The lookup sees "no row" once, the insert loses to the other request's, and
    the answer is the row that won (CLAUDE.md testing checklist, item 5)."""
    from app.services import chapter_read_service

    solo = _skill("Solo")
    try:
        client.post(f"/api/v1/subjects/{solo['id']}/content-packs", json={"pack_id": "adls"})
        version = pack_store.latest("adls").version
        chapter = _chapter("adls", version)
        db = TestingSessionLocal()
        try:
            db.add(ChapterRead(subject_id=solo["id"], pack_id="adls", pack_version=version, chapter_id=chapter))
            db.commit()
        finally:
            db.close()

        real = chapter_read_service._query
        calls = {"n": 0}

        class _Blind:
            def __init__(self, q):
                self.q = q

            def first(self):
                return None

        def query_once_blind(*args, **kwargs):
            calls["n"] += 1
            q = real(*args, **kwargs)
            return _Blind(q) if calls["n"] == 1 else q

        monkeypatch.setattr(chapter_read_service, "_query", query_once_blind)
        res = _mark("PUT", subject_id=solo["id"], pack_id="adls", pack_version=version, chapter_id=chapter)
        assert res.status_code == 200, res.text
        assert calls["n"] >= 2
        monkeypatch.undo()
        assert _reads("adls", version, subject_id=solo["id"]) == [chapter]
    finally:
        delete_subject(client, solo["id"], solo["name"])


def test_the_database_refuses_a_second_row_for_one_chapter_and_a_row_with_two_contexts(world):
    db = TestingSessionLocal()
    try:
        row = dict(pack_id="adf", pack_version=3, chapter_id="x")
        db.add(ChapterRead(learning_domain_id=world["domain"], **row))
        db.commit()
        db.add(ChapterRead(learning_domain_id=world["domain"], **row))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        db.add(ChapterRead(subject_id=world["adf"]["id"], learning_domain_id=world["domain"], **row))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
    finally:
        db.close()


def test_a_tombstoned_domain_keeps_its_marks_read_only(world):
    domain = world["domain"]
    _pin_domain(domain, "adf", version=3)
    first = _chapter("adf", 3)
    assert _mark("PUT", learning_domain_id=domain, pack_id="adf", pack_version=3, chapter_id=first).status_code == 200
    _tombstone(domain)
    assert _reads("adf", 3, learning_domain_id=domain) == [first]
    assert _mark("DELETE", learning_domain_id=domain, pack_id="adf", pack_version=3, chapter_id=first).status_code == 409
    assert _reads("adf", 3, learning_domain_id=domain) == [first]


def test_deleting_a_track_lists_and_removes_its_chapter_reads(world):
    _pin_domain(world["domain"], "adf", version=3)
    doomed = _skill("Doomed")
    _join(doomed["id"], world["domain"])
    for i in range(2):
        assert _mark("PUT", subject_id=doomed["id"], pack_id="adf", pack_version=3,
                     chapter_id=_chapter("adf", 3, i)).status_code == 200
    assert _mark("PUT", subject_id=world["adf"]["id"], pack_id="adf", pack_version=3,
                 chapter_id=_chapter("adf", 3)).status_code == 200

    preview = client.get(f"/api/v1/subjects/{doomed['id']}/delete-preview").json()
    assert preview["chapter_reads"] == 2
    result = delete_subject(client, doomed["id"], doomed["name"])
    assert result.status_code == 200, result.text
    assert result.json()["chapter_reads"] == 2

    db = TestingSessionLocal()
    try:
        assert db.query(ChapterRead).filter(ChapterRead.subject_id == doomed["id"]).count() == 0
    finally:
        db.close()
    # Another Track's mark of the same chapter is untouched.
    assert _reads("adf", 3, subject_id=world["adf"]["id"]) == [_chapter("adf", 3)]
