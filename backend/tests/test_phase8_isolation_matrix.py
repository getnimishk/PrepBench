# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""Phase 8: one isolation matrix across every preparation-scoped surface.

Seven preparations shaped like the real ones -- a Scrum-style certification with a
bank, a Kafka-style certification with none, Databricks with ADLS, System Design,
Agentic AI, and two preparations on the ADF pack -- each given its own roadmap,
topic, guide section, demonstration, learning attempt and (for the certification)
question. Then, for every ordered pair, the second must see none of the first's
work through any surface, and asking as no preparation must see none of anyone's.

Each work item carries a unique marker string, and a surface leaks if any of
another preparation's markers appears anywhere in its response.
"""

import json
import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.roadmap_helpers import delete_subject, demonstrate, set_progress

client = TestClient(app)

KINDS = {
    "psm": ("certification", None, True),
    "kafka": ("certification", None, False),
    "databricks": ("skill", "adls", False),
    "system_design": ("skill", None, False),
    "agentic": ("skill", None, False),
    "adf": ("skill", "adf", False),
    "adf_twin": ("skill", "adf", False),
}


def _preparation(label: str, kind: str, pack: str | None) -> dict:
    tag = uuid.uuid4().hex[:8]
    body = {"name": f"P8 {label} {tag}", "kind": kind}
    if kind == "certification":
        body.update(pass_mark=80, exam_question_count=20, exam_minutes=30, certification=f"P8-CERT-{tag}")
    made = client.post("/api/v1/subjects", json=body)
    assert made.status_code == 201, made.text
    prep = made.json()
    if pack:
        assert client.post(f"/api/v1/subjects/{prep['id']}/content-packs", json={"pack_id": pack}).status_code == 201
    return prep


def _work(label: str, prep: dict, with_question: bool) -> dict:
    """Everything a learner keeps under one preparation, each marked so a leak is visible."""
    sid = prep["id"]
    m = f"MARK-{label}-{uuid.uuid4().hex[:8]}"
    made = client.post("/api/v1/roadmaps", json={"title": f"{m} roadmap", "subject_id": sid}).json()
    rid, eid = made["id"], made["enrolment_id"]
    phase = client.post(f"/api/v1/roadmaps/{rid}/phases", json={"name": f"{m} phase"}).json()["id"]
    tid = client.post(f"/api/v1/roadmaps/{rid}/topics", json={
        "phase_id": phase, "title": f"{m} topic", "success_criteria": "Explain it.",
    }).json()["id"]
    assert client.post(f"/api/v1/roadmaps/{rid}/topics/{tid}/guide/sections",
                       json={"title": f"{m} section", "body": "Notes."}).status_code in (200, 201)
    assert demonstrate(client, rid, eid, tid, sid,
                       response_text=f"{m} demonstration", self_grade="partial").status_code in (200, 201)
    # Domains phase B: progress notes and private sections are the preparation's own.
    assert set_progress(client, rid, eid, tid, sid, evidence_notes=f"{m} progress note").status_code == 200
    assert client.post(f"/api/v1/roadmaps/{rid}/topics/{tid}/guide/sections", params={"subject_id": sid},
                       json={"title": f"{m} private section", "body": "Mine.",
                             "enrolment_id": eid}).status_code in (200, 201)
    uid = f"p8:{sid}:{uuid.uuid4().hex[:8]}"
    opened = client.post("/api/v1/learning/attempts", json={
        "attempt_uid": uid, "challenge_id": "wip-limit-1", "concept_id": "wip", "subject_id": sid,
    })
    assert opened.status_code == 201, opened.text
    assert client.patch(f"/api/v1/learning/attempts/{uid}", params={"subject_id": sid}, json={
        "prediction": "option-a", "completed": True, "correct": True, "explanation_text": f"{m} explanation",
    }).status_code == 200
    saved = client.put("/api/v1/interview-questions/by-source", json={
        "source_ref": f"p8/{label}/{uuid.uuid4().hex[:8]}", "subject_id": sid,
        "question_text": f"{m} interview question", "category": "Phase 8",
    })
    assert saved.status_code == 200, saved.text
    interview_question = saved.json()["question"]["id"]
    question = None
    if with_question:
        q = client.post("/api/v1/questions", json={
            "text": f"{m} question", "question_type": "single_choice", "difficulty": "medium",
            "domain": "Scrum Theory", "topic": "Empiricism", "certification": prep["certification"],
            "explanation": "Seeded by the Phase 8 isolation matrix.",
            "options": [{"option_text": "Right", "is_correct": True, "order_index": 0},
                        {"option_text": "Wrong", "is_correct": False, "order_index": 1}],
        })
        assert q.status_code == 201, q.text
        question = q.json()["id"]
    return {"sid": sid, "mark": m, "roadmap": rid, "enrolment": eid, "topic": tid, "uid": uid, "question": question,
            "interview_question": interview_question}


@pytest.fixture(scope="module")
def world():
    preps = {label: _preparation(label, kind, pack) for label, (kind, pack, _) in KINDS.items()}
    work = {label: _work(label, preps[label], KINDS[label][2]) for label in KINDS}
    # Work that belongs to no preparation: the Chart Sandbox's kind, and a roadmap with no owner.
    loose_uid = f"p8:none:{uuid.uuid4().hex[:8]}"
    assert client.post("/api/v1/learning/attempts", json={
        "attempt_uid": loose_uid, "challenge_id": "wip-limit-1", "concept_id": "wip",
    }).status_code == 201
    loose_roadmap = client.post("/api/v1/roadmaps", json={"title": f"MARK-none-{uuid.uuid4().hex[:8]} roadmap"}).json()["id"]
    return {"preps": preps, "work": work, "loose_uid": loose_uid, "loose_roadmap": loose_roadmap}


def _surfaces(sid):
    """Every preparation-scoped read, as text, for one preparation (or None = no preparation)."""
    scope = {} if sid is None else {"subject_id": sid}
    reads = {
        "roadmaps": client.get("/api/v1/roadmaps", params={"unassigned": "true"} if sid is None else scope),
        "workspace": client.get("/api/v1/workspace", params=scope),
        "evidence": client.get("/api/v1/evidence", params=scope),
        "attempts": client.get("/api/v1/learning/attempts", params=scope),
    }
    if sid is not None:
        reads["questions"] = client.get("/api/v1/questions", params={"subject_id": sid, "limit": 200})
        reads["review"] = client.get("/api/v1/review/queue", params={"subject_id": sid})
    reads["interview"] = client.get("/api/v1/interview-questions", params={**scope, "limit": 500})
    out = {}
    for name, r in reads.items():
        assert r.status_code == 200, f"{name} for {sid}: {r.status_code} {r.text[:200]}"
        out[name] = json.dumps(r.json())
    return out


PAIRS = [(a, b) for a in KINDS for b in KINDS if a != b]


@pytest.mark.parametrize("owner,reader", PAIRS, ids=[f"{a}->{b}" for a, b in PAIRS])
def test_no_preparation_sees_anothers_work_on_any_surface(world, owner, reader):
    mark = world["work"][owner]["mark"]
    for surface, text in _surfaces(world["preps"][reader]["id"]).items():
        assert mark not in text, f"{owner}'s work leaked into {reader}'s {surface}"


@pytest.mark.parametrize("label", list(KINDS))
def test_each_preparation_still_sees_its_own_work(world, label):
    """The positive control: the matrix above passes only because each surface works."""
    w = world["work"][label]
    s = _surfaces(w["sid"])
    assert w["mark"] in s["roadmaps"] and w["mark"] in s["workspace"] and w["uid"] in s["attempts"]
    assert f"{w['mark']} progress note" in s["workspace"] and f"{w['mark']} demonstration" not in s["workspace"]
    assert "topic_demonstration" in s["evidence"]
    assert w["mark"] in s["interview"]
    if w["question"]:
        assert w["mark"] in s["questions"]
    detail = client.get(f"/api/v1/subjects/{w['sid']}").json()
    assert detail["roadmap_count"] == 1  # its own, and nobody else's


def test_no_preparation_means_none_of_them_never_all(world):
    s = _surfaces(None)
    for label, w in world["work"].items():
        for surface, text in s.items():
            assert w["mark"] not in text, f"{label}'s work appeared with no preparation, in {surface}"
    # ...and it is the work that belongs to no preparation.
    assert world["loose_uid"] in s["attempts"]
    assert str(world["loose_roadmap"]) in s["roadmaps"]


def test_an_attempt_list_with_no_preparation_returns_only_unowned_attempts(world):
    """Phase 8: the list used to return every preparation's attempts when subject_id was omitted."""
    listed = client.get("/api/v1/learning/attempts").json()
    assert listed, "the unowned attempt should be listed"
    assert all(a["subject_id"] is None for a in listed)
    assert world["loose_uid"] in {a["attempt_uid"] for a in listed}


def test_curriculum_never_crosses_preparations(world):
    """A roadmap's pack is its own preparation's: same pack twins map alike, others map nothing."""
    preps, work = world["preps"], world["work"]
    for label, w in work.items():
        detail = client.get(f"/api/v1/roadmaps/{w['roadmap']}", params={"subject_id": w["sid"]}).json()
        expected = {"adf": "adf", "adf_twin": "adf"}.get(label)  # ADLS has no roadmap alignment
        assert detail["linked_pack_id"] == expected, label
        topic = detail["phases"][0]["topics"][0]
        # A topic titled with a marker matches no chapter by title or number: nothing is guessed.
        assert topic["mapped_chapters"] == []
    packs = {label: {p["pack_id"] for p in client.get(f"/api/v1/subjects/{p['id']}").json()["content_packs"]}
             for label, p in preps.items()}
    assert packs["databricks"] == {"adls"} and packs["adf"] == packs["adf_twin"] == {"adf"}
    assert packs["psm"] == packs["kafka"] == packs["system_design"] == packs["agentic"] == set()


def test_a_deleted_preparations_reused_id_inherits_nothing():
    gone = _preparation("Gone", "skill", "adf")
    w = _work("gone", gone, False)
    deleted = delete_subject(client, gone["id"], gone["name"])
    assert deleted.status_code in (200, 204), deleted.text
    reborn = _preparation("Reborn", "skill", None)
    for surface, text in _surfaces(reborn["id"]).items():
        if surface == "roadmaps":
            continue
        assert w["mark"] not in text, f"a deleted preparation's work reached a new one through {surface}"
    # The roadmap definition outlives the preparation (Domains spec §6.6): it is now
    # associated with no context, listed as not linked, and carries none of the
    # deleted preparation's progress.
    listed = {r["id"]: r for r in client.get("/api/v1/roadmaps", params={"subject_id": reborn["id"]}).json()}
    gone_roadmap = listed[w["roadmap"]]
    assert gone_roadmap["status_here"] == "unassociated" and gone_roadmap["enrolment_id"] is None
    assert gone_roadmap["progress"]["not_started_count"] == gone_roadmap["progress"]["total_topics"]


def test_the_shared_interview_library_holds_no_preparations_own_questions(world):
    """Phase 8: a question a preparation saved (ADF's Say-it answers) is never the shared library's."""
    shared = client.get("/api/v1/interview-questions", params={"limit": 500}).json()
    assert all(q["subject_id"] is None for q in shared["items"])


@pytest.mark.parametrize("owner,reader", PAIRS, ids=[f"{a}->{b}" for a, b in PAIRS])
def test_no_preparation_reaches_anothers_interview_question_by_id(world, owner, reader):
    """Knowing an id grants nothing: detail, update and delete are refused like an unknown id,
    and the owner's question is left exactly as it was."""
    qid = world["work"][owner]["interview_question"]
    other = world["preps"][reader]["id"]
    path = f"/api/v1/interview-questions/{qid}"
    assert client.get(path, params={"subject_id": other}).status_code == 404
    assert client.put(path, params={"subject_id": other}, json={"question_text": "Overwritten"}).status_code == 404
    assert client.delete(path, params={"subject_id": other}).status_code == 404
    kept = client.get(path, params={"subject_id": world["work"][owner]["sid"]})
    assert kept.status_code == 200
    assert kept.json()["question_text"] == f"{world['work'][owner]['mark']} interview question"


@pytest.mark.parametrize("label", list(KINDS))
def test_no_preparation_cannot_reach_a_preparations_interview_question_by_id(world, label):
    qid = world["work"][label]["interview_question"]
    path = f"/api/v1/interview-questions/{qid}"
    assert client.get(path).status_code == 404
    assert client.put(path, json={"category": "Changed with no preparation"}).status_code == 404
    assert client.delete(path).status_code == 404
    assert client.get(path, params={"subject_id": world["work"][label]["sid"]}).json()["category"] == "Phase 8"


# ---- the Domain dimension (Domains spec v1.0 §10.2; phase A: attempts, interview questions, pins) ----
#
# Phase A has no Domain API yet, so the Domain and its rows are written straight to the
# test database, the way phase D's endpoints will write them. What phase A must already
# guarantee is the read side: "no preparation" means no Track AND no Domain, so a
# Domain's rows never reach the Chart Sandbox list, the shared interview library, a
# session plan or the no-preparation Workspace and Evidence panels -- and no preparation
# ever sees them either.


@pytest.fixture(scope="module")
def domain_world(world):
    from app.models.context_pack_pin import ContextPackPin
    from app.models.interview_question import InterviewQuestion, InterviewRoundType
    from app.models.learning_attempt import LearningAttempt
    from app.models.learning_domain import LearningDomain
    from tests.conftest import TestingSessionLocal

    mark = f"MARK-domain-{uuid.uuid4().hex[:8]}"
    db = TestingSessionLocal()
    try:
        domain = LearningDomain(name=f"P8 Domain {mark}")
        db.add(domain)
        db.flush()
        attempt = LearningAttempt(
            attempt_uid=f"{mark}-attempt", challenge_id="wip-limit-1", concept_id="wip",
            learning_domain_id=domain.id,
        )
        question = InterviewQuestion(
            round_type=InterviewRoundType.TECHNICAL, question_text=f"{mark} interview question",
            category=mark, prepared_answer=f"{mark} prepared answer",
            source_ref=f"adf@3/scenario/{mark}/lens/po", learning_domain_id=domain.id,
        )
        db.add_all([attempt, question, ContextPackPin(learning_domain_id=domain.id, pack_id="kafka", pack_version=1)])
        db.commit()
        return {"mark": mark, "domain_id": domain.id, "uid": attempt.attempt_uid, "question_id": question.id}
    finally:
        db.close()


def test_no_preparation_never_includes_a_domains_rows(domain_world):
    mark = domain_world["mark"]
    for surface, text in _surfaces(None).items():
        assert mark not in text, f"a Domain's work appeared with no preparation, in {surface}"


@pytest.mark.parametrize("label", list(KINDS))
def test_no_preparation_sees_a_domains_work(world, domain_world, label):
    mark = domain_world["mark"]
    for surface, text in _surfaces(world["preps"][label]["id"]).items():
        assert mark not in text, f"a Domain's work leaked into {label}'s {surface}"


def test_a_domains_attempt_is_unreachable_by_uid_from_any_track_or_none(world, domain_world):
    uid = domain_world["uid"]
    assert client.get(f"/api/v1/learning/attempts/{uid}").status_code == 404
    for prep in world["preps"].values():
        assert client.get(f"/api/v1/learning/attempts/{uid}", params={"subject_id": prep["id"]}).status_code == 404
    # A create that names its uid, with no preparation, is refused with none of its data:
    # "no preparation" does not own a Domain's attempt just because subject_id is NULL.
    taken = client.post("/api/v1/learning/attempts", json={
        "attempt_uid": uid, "challenge_id": "wip-limit-1", "concept_id": "wip",
    })
    assert taken.status_code == 409
    assert domain_world["mark"] not in taken.text.replace(uid, "")


def test_a_domains_interview_question_is_not_the_shared_librarys(world, domain_world):
    qid, mark = domain_world["question_id"], domain_world["mark"]
    assert client.get(f"/api/v1/interview-questions/{qid}").status_code == 404
    assert client.put(f"/api/v1/interview-questions/{qid}", json={"category": "Changed"}).status_code == 404
    for prep in world["preps"].values():
        assert client.get(f"/api/v1/interview-questions/{qid}", params={"subject_id": prep["id"]}).status_code == 404
    # A session plan in its category draws nothing from it, with or without a preparation.
    for scope in [{}] + [{"subject_id": p["id"]} for p in world["preps"].values()]:
        planned = client.get("/api/v1/interview-sessions/plan", params={
            "round_type": "technical", "category": mark, "question_count": 10, **scope,
        })
        assert planned.status_code == 200 and planned.json() == [], scope


def test_a_domains_pin_is_never_a_preparations(world, domain_world):
    for label, prep in world["preps"].items():
        packs = {p["pack_id"] for p in client.get(f"/api/v1/subjects/{prep['id']}").json()["content_packs"]}
        assert "kafka" not in packs, label


# ---- phase C: chapter reads and pins (§10.2) -----------------------------------------


PACKED = [label for label, (_, pack, _) in KINDS.items() if pack]


@pytest.fixture(scope="module")
def chapter_world(world, domain_world):
    """Each Track with a pack marks a different chapter read; the Domain marks one of its own."""
    from app.content import packs as pack_store
    from app.models.chapter_read import ChapterRead
    from tests.conftest import TestingSessionLocal

    own = {}
    for i, label in enumerate(PACKED):
        pack_id = KINDS[label][1]
        version = pack_store.latest(pack_id).version
        chapter = pack_store.get(pack_id, version).chapters[i].id
        res = client.put("/api/v1/chapter-reads", json={
            "subject_id": world["preps"][label]["id"], "pack_id": pack_id, "pack_version": version, "chapter_id": chapter,
        })
        assert res.status_code == 200, res.text
        own[label] = (pack_id, version, chapter)
    db = TestingSessionLocal()
    try:
        db.add(ChapterRead(learning_domain_id=domain_world["domain_id"], pack_id="adf",
                           pack_version=pack_store.latest("adf").version, chapter_id="domain-only"))
        db.commit()
    finally:
        db.close()
    return own


def _chapter_reads(pack_id, version, **ctx):
    res = client.get("/api/v1/chapter-reads", params={"pack_id": pack_id, "pack_version": version, **ctx})
    assert res.status_code == 200, res.text
    return {r["chapter_id"] for r in res.json()}


@pytest.mark.parametrize("reader", PACKED)
def test_a_track_sees_only_its_own_chapter_reads(world, chapter_world, reader):
    for owner, (pack_id, version, chapter) in chapter_world.items():
        seen = _chapter_reads(pack_id, version, subject_id=world["preps"][reader]["id"])
        assert (chapter in seen) == (owner == reader), (owner, reader)
        assert "domain-only" not in seen


def test_no_context_and_the_domain_see_no_tracks_chapter_reads(world, domain_world, chapter_world):
    for pack_id, version, chapter in chapter_world.values():
        assert _chapter_reads(pack_id, version) == set()
        assert chapter not in _chapter_reads(pack_id, version, learning_domain_id=domain_world["domain_id"])


def test_a_tracks_pin_is_never_its_domains(world, domain_world):
    listed = client.get(f"/api/v1/learning-domains/{domain_world['domain_id']}/content-packs").json()
    assert [p["pack_id"] for p in listed] == ["kafka"]


# ---- phase E: the full Domain dimension, through the API (Domains spec v1.0 §10.2) ------
#
# The contexts: the `adf` and `adf_twin` Tracks above, Domain A (live, pinning adf), a
# certification inside Domain A, Domain B (deleted with history, so a tombstone) and no
# context. Each keeps its own work, written through the endpoints the screens use.
#
# Two kinds of marker. A roadmap's title and a shared section are its *definition*
# (`DEF-...`): a Domain's roadmap is meant to be available to its Tracks, and a deleted
# Domain's becomes a loose roadmap anyone may link. Everything a context *did* carries
# its work marker (`MARK-...`): progress notes, demonstrations, private sections, section
# and chapter reads, attempts, Say-it answers. Work never crosses, whatever the pair.

E_DOMAIN_TRACKS = ("adf", "adf_twin")
E_CONTEXTS = ("adf", "adf_twin", "domain_a", "cert_in_a", "domain_b", "none")


def _ctx_params(ctx) -> dict:
    kind, cid = ctx
    return {} if kind == "none" else ({"subject_id": cid} if kind == "track" else {"learning_domain_id": cid})


def _domain_work(label: str, domain_id: int, chapter_index: int | None) -> dict:
    """A Domain's own work, through the API: a roadmap made there (and so started there),
    its progress, demonstration, private section and section read, an attempt, a Say-it
    answer and, when it pins a guide, a chapter read."""
    scope = {"learning_domain_id": domain_id}
    tag = uuid.uuid4().hex[:8]
    m, d = f"MARK-{label}-{tag}", f"DEF-{label}-{tag}"
    made = client.post("/api/v1/roadmaps", json={"title": f"{d} roadmap", **scope})
    assert made.status_code in (200, 201), made.text
    rid, eid = made.json()["id"], made.json()["enrolment_id"]
    assert eid is not None, "a roadmap made in a Domain is started there"
    phase = client.post(f"/api/v1/roadmaps/{rid}/phases", json={"name": f"{d} phase"}).json()["id"]
    tid = client.post(f"/api/v1/roadmaps/{rid}/topics", json={
        "phase_id": phase, "title": f"{d} topic", "success_criteria": "Explain it.",
    }).json()["id"]
    shared = client.post(f"/api/v1/roadmaps/{rid}/topics/{tid}/guide/sections",
                         json={"title": f"{d} shared section", "body": "Notes."})
    assert shared.status_code in (200, 201), shared.text
    base = f"/api/v1/roadmaps/{rid}/enrolments/{eid}"
    assert client.post(f"{base}/topics/{tid}/demonstrations", params=scope,
                       json={"response_text": f"{m} demonstration", "self_grade": "partial"}).status_code in (200, 201)
    assert client.patch(f"{base}/topics/{tid}", params=scope,
                        json={"evidence_notes": f"{m} progress note"}).status_code == 200
    assert client.post(f"/api/v1/roadmaps/{rid}/topics/{tid}/guide/sections", params=scope,
                       json={"title": f"{m} private section", "body": "Mine.", "enrolment_id": eid}).status_code in (200, 201)
    assert client.put(f"{base}/sections/{shared.json()['id']}/read", params=scope).status_code == 200
    uid = f"pe:{label}:{tag}"
    assert client.post("/api/v1/learning/attempts", json={
        "attempt_uid": uid, "challenge_id": "wip-limit-1", "concept_id": "wip", **scope,
    }).status_code == 201
    assert client.patch(f"/api/v1/learning/attempts/{uid}", params=scope, json={
        "prediction": "option-a", "completed": True, "correct": True, "explanation_text": f"{m} explanation",
    }).status_code == 200
    saved = client.put("/api/v1/interview-questions/by-source", json={
        "source_ref": f"pe/{label}/{tag}", "question_text": f"{m} interview question", "category": "Phase E", **scope,
    })
    assert saved.status_code == 200, saved.text
    chapter = None
    if chapter_index is not None:
        chapter = _read_chapter(scope, chapter_index)
    return {"mark": m, "definition": d, "roadmap": rid, "enrolment": eid, "topic": tid,
            "shared_section": shared.json()["id"], "uid": uid,
            "interview_question": saved.json()["question"]["id"], "chapter": chapter}


def _read_chapter(scope: dict, chapter_index: int) -> str:
    from app.content import packs as pack_store
    version = pack_store.latest("adf").version
    chapter = pack_store.get("adf", version).chapters[chapter_index].id
    res = client.put("/api/v1/chapter-reads", json={"pack_id": "adf", "pack_version": version,
                                                    "chapter_id": chapter, **scope})
    assert res.status_code == 200, res.text
    return chapter


@pytest.fixture(scope="module")
def e_world(world):
    tag = uuid.uuid4().hex[:8]
    a = client.post("/api/v1/learning-domains", json={"name": f"PE Domain A {tag}"})
    assert a.status_code == 201, a.text
    a_id = a.json()["id"]
    assert client.post(f"/api/v1/learning-domains/{a_id}/content-packs", json={"pack_id": "adf"}).status_code == 201

    # A certification inside Domain A: its own work, as any Track's, plus a chapter read
    # of the guide it reads through its Domain.
    cert = _preparation("CertInA", "certification", None)
    joined = client.put(f"/api/v1/subjects/{cert['id']}/learning-domain", json={"learning_domain_id": a_id})
    assert joined.status_code == 200, joined.text
    cert_work = _work("cert_in_a", cert, True)
    cert_work["chapter"] = _read_chapter({"subject_id": cert["id"]}, 7)

    a_work = _domain_work("domain_a", a_id, 6)

    b = client.post("/api/v1/learning-domains", json={"name": f"PE Domain B {tag}"})
    assert b.status_code == 201, b.text
    b_id = b.json()["id"]
    b_work = _domain_work("domain_b", b_id, None)
    gone = client.delete(f"/api/v1/learning-domains/{b_id}")
    assert gone.status_code == 200 and gone.json()["outcome"] == "tombstoned", gone.text

    ctx = {
        "adf": ("track", world["preps"]["adf"]["id"]),
        "adf_twin": ("track", world["preps"]["adf_twin"]["id"]),
        "domain_a": ("domain", a_id),
        "cert_in_a": ("track", cert["id"]),
        "domain_b": ("domain", b_id),
        "none": ("none", None),
    }
    work = {
        "adf": world["work"]["adf"], "adf_twin": world["work"]["adf_twin"],
        "domain_a": a_work, "cert_in_a": cert_work, "domain_b": b_work,
        # No context's own work is the Chart Sandbox's kind: an attempt with no owner.
        "none": {"mark": world["loose_uid"], "uid": world["loose_uid"]},
    }
    return {"ctx": ctx, "work": work}


def _e_surfaces(ctx) -> dict:
    kind, cid = ctx
    scope = _ctx_params(ctx)
    reads = {
        "roadmaps": client.get("/api/v1/roadmaps", params={"unassigned": "true"} if kind == "none" else scope),
        "workspace": client.get("/api/v1/workspace", params=scope),
        "evidence": client.get("/api/v1/evidence", params=scope),
        "attempts": client.get("/api/v1/learning/attempts", params=scope),
        "interview": client.get("/api/v1/interview-questions", params={**scope, "limit": 500}),
    }
    if kind == "track":
        reads["questions"] = client.get("/api/v1/questions", params={"subject_id": cid, "limit": 200})
        reads["review"] = client.get("/api/v1/review/queue", params={"subject_id": cid})
    out = {}
    for name, r in reads.items():
        assert r.status_code == 200, f"{name} for {ctx}: {r.status_code} {r.text[:200]}"
        out[name] = json.dumps(r.json())
    return out


E_PAIRS = [(o, r) for o in E_CONTEXTS for r in E_CONTEXTS if o != r]


@pytest.mark.parametrize("owner,reader", E_PAIRS, ids=[f"{o}->{r}" for o, r in E_PAIRS])
def test_no_context_sees_anothers_work_on_any_surface(e_world, owner, reader):
    mark = e_world["work"][owner]["mark"]
    for surface, text in _e_surfaces(e_world["ctx"][reader]).items():
        assert mark not in text, f"{owner}'s work leaked into {reader}'s {surface}"


@pytest.mark.parametrize("owner,reader", [(o, r) for o, r in E_PAIRS if o != "none"],
                         ids=[f"{o}->{r}" for o, r in E_PAIRS if o != "none"])
def test_another_contexts_ids_are_unknown_and_its_uids_are_held(e_world, owner, reader):
    """By id, another context's attempt and interview question answer exactly as an
    unknown one (404); creating an attempt under its uid is a 409 with none of its data."""
    w, scope = e_world["work"][owner], _ctx_params(e_world["ctx"][reader])
    assert client.get(f"/api/v1/learning/attempts/{w['uid']}", params=scope).status_code == 404
    assert client.get(f"/api/v1/interview-questions/{w['interview_question']}", params=scope).status_code == 404
    taken = client.post("/api/v1/learning/attempts", json={
        "attempt_uid": w["uid"], "challenge_id": "wip-limit-1", "concept_id": "wip", **scope,
    })
    assert taken.status_code == 409, taken.text
    assert w["mark"] not in taken.text


@pytest.mark.parametrize("label", E_CONTEXTS)
def test_each_context_still_sees_its_own_work(e_world, label):
    """The positive control, a deleted Domain included: its rows stay readable."""
    w, ctx = e_world["work"][label], e_world["ctx"][label]
    s = _e_surfaces(ctx)
    assert w["uid"] in s["attempts"]
    if label == "none":
        return
    assert w["mark"] in s["interview"]
    if label in ("domain_a", "domain_b"):
        scope = _ctx_params(ctx)
        assert client.get(f"/api/v1/learning/attempts/{w['uid']}", params=scope).status_code == 200
        assert client.get(f"/api/v1/interview-questions/{w['interview_question']}", params=scope).status_code == 200
    if label != "domain_b":  # a tombstone's enrolment is archived: Workspace lists active work
        assert f"{w['mark']} progress note" in s["workspace"]


def test_no_context_never_includes_any_domains_rows(e_world):
    """Pinned (§10.2): "no context" means no Track and no Domain, a deleted one included."""
    s = _e_surfaces(e_world["ctx"]["none"])
    for label in ("domain_a", "domain_b"):
        w = e_world["work"][label]
        for surface, text in s.items():
            assert w["mark"] not in text and w["uid"] not in text, f"{label} in no context's {surface}"


def test_a_domain_and_its_tracks_never_see_each_others_rows(e_world):
    """Pinned (§10.2): the certification inside Domain A and Domain A, both ways."""
    domain, track = e_world["work"]["domain_a"], e_world["work"]["cert_in_a"]
    in_domain, in_track = _e_surfaces(e_world["ctx"]["domain_a"]), _e_surfaces(e_world["ctx"]["cert_in_a"])
    for surface, text in in_track.items():
        assert domain["mark"] not in text, f"Domain A's work in its certification's {surface}"
    for surface, text in in_domain.items():
        assert track["mark"] not in text, f"the certification's work in Domain A's {surface}"


def test_a_track_reads_its_domains_roadmap_with_none_of_the_domains_work(e_world):
    """The roadmap is available to the Track (inherited), with only its definition: the
    Domain's progress, demonstration, private section and section read stay the Domain's."""
    a, cert = e_world["work"]["domain_a"], e_world["ctx"]["cert_in_a"]
    scope = _ctx_params(cert)
    detail = client.get(f"/api/v1/roadmaps/{a['roadmap']}", params=scope)
    assert detail.status_code == 200, detail.text
    assert detail.json()["status_here"] == "inherited" and detail.json()["enrolment_id"] is None
    assert a["mark"] not in detail.text
    guide = client.get(f"/api/v1/roadmaps/{a['roadmap']}/topics/{a['topic']}/guide", params=scope)
    assert guide.status_code == 200, guide.text
    assert a["mark"] not in guide.text
    sections = {s["id"]: s for s in guide.json()["sections"]}
    assert sections[a["shared_section"]]["read_at"] is None, "the Domain's read is its own"
    # ...and the Domain itself sees all of it.
    own = client.get(f"/api/v1/roadmaps/{a['roadmap']}/topics/{a['topic']}/guide",
                     params=_ctx_params(e_world["ctx"]["domain_a"])).json()
    assert f"{a['mark']} private section" in json.dumps(own)
    assert {s["id"]: s for s in own["sections"]}[a["shared_section"]]["read_at"] is not None


def test_chapter_reads_are_each_contexts_own(e_world):
    from app.content import packs as pack_store
    version = pack_store.latest("adf").version

    def reads(label):
        res = client.get("/api/v1/chapter-reads", params={"pack_id": "adf", "pack_version": version,
                                                         **_ctx_params(e_world["ctx"][label])})
        assert res.status_code == 200, res.text
        return {r["chapter_id"] for r in res.json()}

    a, cert = e_world["work"]["domain_a"]["chapter"], e_world["work"]["cert_in_a"]["chapter"]
    assert a in reads("domain_a") and cert not in reads("domain_a")
    assert cert in reads("cert_in_a") and a not in reads("cert_in_a")
    for label in ("adf", "adf_twin", "none"):
        assert {a, cert}.isdisjoint(reads(label)), label


def test_a_deleted_domain_keeps_no_pin_and_takes_no_new_work(e_world):
    b_id = e_world["ctx"]["domain_b"][1]
    assert client.get(f"/api/v1/learning-domains/{b_id}/content-packs").json() == []
    scope = {"learning_domain_id": b_id}
    tag = uuid.uuid4().hex[:8]
    assert client.post("/api/v1/learning/attempts", json={
        "attempt_uid": f"pe:b-new:{tag}", "challenge_id": "wip-limit-1", "concept_id": "wip", **scope,
    }).status_code == 409
    assert client.put("/api/v1/interview-questions/by-source", json={
        "source_ref": f"pe/b-new/{tag}", "question_text": "New?", **scope,
    }).status_code == 409
