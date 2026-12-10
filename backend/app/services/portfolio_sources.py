# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
What Workspace and Evidence read, and whose it is.

Both surfaces are read models over rows other features already write. This
module holds the two things they share, written once:

  * ownership -- which rows a scope reaches. A scope is a preparation id, or
    None for "no preparation" (work that belongs to none). None is never "every
    preparation": the same rule as LearningAttempt's direct-uid requests.
  * reading a learning attempt -- which feature wrote it, told apart by the id
    conventions those features already use (frontend/src/services/*/attempts.ts),
    never by guessing.

Nothing here writes, and nothing is stored: an item is computed from its row on
every read, so it cannot disagree with the feature that owns the row.
"""
import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Dict, Iterable, List, Optional, Tuple

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.content import packs as pack_store
from app.models.interview_question import InterviewQuestion
from app.models.learning_attempt import LearningAttempt
from app.models.roadmap import Roadmap, RoadmapAssociation, RoadmapEnrolment
from app.models.subject import Subject
from app.services.context_resolver import ContextRef, Scope, as_ref, owned_by, owner_of

# ---- ownership --------------------------------------------------------------------------------


def roadmaps_associated_with(db: Session, subject_id: Scope) -> List[int]:
    """The roadmaps whose shared material (sections everyone using the roadmap sees)
    belongs to a scope: with a preparation, those associated with it or with its
    Domain, archived here or not; with none, those associated with no context
    (Domains spec §4, M-3). A roadmap two preparations use is in both."""
    ref = as_ref(subject_id)
    if ref is None:
        held = {rid for (rid,) in db.query(RoadmapAssociation.roadmap_id).distinct()}
        return [rid for (rid,) in db.query(Roadmap.id) if rid not in held]
    if ref.kind == "domain":
        # A Domain's own associations only: never its Tracks' (Domains spec §6.11).
        return [rid for (rid,) in db.query(RoadmapAssociation.roadmap_id).filter(
            owned_by(RoadmapAssociation, ref)).distinct()]
    subject_id = ref.id
    subject = db.get(Subject, subject_id)
    contexts = [owned_by(RoadmapAssociation, ContextRef.track(subject_id))]
    if subject is not None and subject.learning_domain_id is not None:
        contexts.append(owned_by(RoadmapAssociation, ContextRef.domain(subject.learning_domain_id)))
    return [rid for (rid,) in db.query(RoadmapAssociation.roadmap_id).filter(or_(*contexts)).distinct()]


def enrolments_owned_by(db: Session, subject_id: Scope) -> List[int]:
    """A scope's roadmap enrolments, active and archived: what its progress, notes,
    reads, private sections and demonstrations hang off. None: no enrolment (each
    one belongs to a context)."""
    ref = as_ref(subject_id)
    if ref is None:
        return []
    return [eid for (eid,) in db.query(RoadmapEnrolment.id).filter(owned_by(RoadmapEnrolment, ref))]


def question_owned_by(subject_id: Scope):
    """An interview question's preparation -- the only owner a recording has. None: the
    shared library, no Track and no Domain (Domains spec §5)."""
    return owned_by(InterviewQuestion, as_ref(subject_id))


def context_segment(row) -> str:
    """The context part of an id built from a row: the Track's id, or d<id> for a
    Domain's (the labs' own convention, Domains spec §6.9)."""
    if row.subject_id is not None:
        return str(row.subject_id)
    if row.learning_domain_id is not None:
        return f"d{row.learning_domain_id}"
    return "None"


# ---- reading a learning attempt ----------------------------------------------------------------

# The labs on the shared experiment runner, each with its own attempt ids (frontend services/adfLab/attempts.ts
# LabIds): the ADF Behaviour Lab (`ab:`, `adf.lab.`), the Kafka Lab (`kb:`, `kafka.lab.`) and the Databricks Lab
# (`dbl:`, `databricks.lab.`).
ADF_LAB = re.compile(r"^ab:(d?\d+):([a-z][a-z.-]*):r(\d+):([a-z]+)$")
KAFKA_LAB = re.compile(r"^kb:(d?\d+):([a-z][a-z.-]*):r(\d+):([a-z]+)$")
DATABRICKS_LAB = re.compile(r"^dbl:(d?\d+):([a-z][a-z.-]*):r(\d+):([a-z]+)$")
_LABS = (
    ("adf", "adf.lab.", ADF_LAB, "/lab/adf"),
    ("kafka", "kafka.lab.", KAFKA_LAB, "/lab/kafka"),
    ("databricks", "databricks.lab.", DATABRICKS_LAB, "/lab/databricks"),
)
SCENARIO_CHECK = re.compile(r"^([a-z0-9][a-z0-9_-]*)/([^/]+)/check/(\d+)$")
SCENARIO_LENS = re.compile(r"^([a-z0-9][a-z0-9_-]*)/([^/]+)/lens/([a-z-]+)$")
PACK_VERSION = re.compile(r"pack_version=(\d+)")
UID_PACK_VERSION = re.compile(r"^[sd]\d+:[a-z0-9_-]+@(\d+):")


@dataclass(frozen=True)
class AttemptKind:
    """Which feature wrote an attempt, and how to name and reach it."""

    family: str              # adf_lab (any lab on the shared runner) | lakehouse | scenario_check | scenario_lens | chart_sandbox | other
    ref: Dict[str, str]      # the identifiers a client needs to name it (track, run, challenge_id, ...)
    href: str
    stage: Optional[str] = None      # ADF lab stage: predict | reason | apply | retrieve
    title: str = "Learning attempt"  # a plain fallback; the frontend names lab work from its registries


def _humanise(slug: str) -> str:
    return slug.replace("-", " ").replace("_", " ").strip().capitalize() or "Untitled"


@lru_cache(maxsize=64)
def _scenario_title(pack_id: str, version: Optional[int], scenario_id: str) -> Optional[str]:
    """A scenario's title from its content pack, or None when the pack does not have it."""
    try:
        pack = pack_store.get(pack_id, version) or pack_store.get(pack_id, None)
    except Exception:  # an unreadable pack names nothing; it never fails the page
        return None
    if pack is None:
        return None
    for level in getattr(pack, "scenario_levels", []) or []:
        for scenario in getattr(level, "scenarios", []) or []:
            if str(getattr(scenario, "id", "")) == scenario_id:
                return getattr(scenario, "title", None)
    return None


def _pack_version(attempt: LearningAttempt) -> Optional[int]:
    match = PACK_VERSION.search(attempt.scenario_fingerprint or "") or UID_PACK_VERSION.match(attempt.attempt_uid)
    return int(match.group(1)) if match else None


def classify(attempt: LearningAttempt) -> AttemptKind:
    challenge = attempt.challenge_id or ""
    for lab, prefix, pattern, base in _LABS:
        if challenge.startswith(prefix) and (m := pattern.match(attempt.attempt_uid)):
            track, run, stage = m.group(2), m.group(3), m.group(4)
            slug, _, mode = track.partition(".")
            href = f"{base}/{slug}" + (f"?mode={mode}" if mode else "")
            title = _humanise(slug) + (f" ({_humanise(mode).lower()})" if mode else "")
            # The ADF lab's ref is as it always was; another lab names itself, so the frontend titles it from its registry.
            ref = {"track": track, "run": run, "stage": stage, **({} if lab == "adf" else {"lab": lab})}
            return AttemptKind("adf_lab", ref, href, stage, title)
    if challenge.startswith("lakehouse."):
        return AttemptKind("lakehouse", {"challenge_id": challenge}, "/databricks-sandbox",
                           title=_humanise(challenge.rsplit(".", 1)[-1]))
    if m := SCENARIO_CHECK.match(challenge):
        pack_id, scenario_id, index = m.groups()
        title = _scenario_title(pack_id, _pack_version(attempt), scenario_id) or f"Scenario {scenario_id}"
        return AttemptKind("scenario_check", {"pack_id": pack_id, "scenario_id": scenario_id, "check": index},
                           f"/scenarios/{pack_id}/{scenario_id}", title=title)
    if m := SCENARIO_LENS.match(challenge):
        pack_id, scenario_id, role = m.groups()
        title = _scenario_title(pack_id, _pack_version(attempt), scenario_id) or f"Scenario {scenario_id}"
        return AttemptKind("scenario_lens", {"pack_id": pack_id, "scenario_id": scenario_id, "role": role},
                           f"/scenarios/{pack_id}/{scenario_id}", title=title)
    if owner_of(attempt) is None:
        # The Chart Sandbox is the one writer of attempts with no preparation.
        return AttemptKind("chart_sandbox", {"concept_id": attempt.concept_id}, "/chart-sandbox",
                           title=_humanise(attempt.concept_id))
    return AttemptKind("other", {"challenge_id": challenge}, "/lab", title=_humanise(challenge))


def adf_runs(
    attempts: Iterable[Tuple[LearningAttempt, AttemptKind]],
) -> Dict[Tuple[str, str, str], Dict[str, LearningAttempt]]:
    """The labs' attempts by run: (lab, track, run) -> {stage: attempt}. The lab is "adf" or "kafka"."""
    runs: Dict[Tuple[str, str, str], Dict[str, LearningAttempt]] = {}
    for attempt, kind in attempts:
        if kind.family == "adf_lab" and kind.stage:
            key = (kind.ref.get("lab", "adf"), kind.ref["track"], kind.ref["run"])
            runs.setdefault(key, {})[kind.stage] = attempt
    return runs


def excerpt(text: Optional[str], limit: int = 280) -> Optional[str]:
    """The start of a learner's text, cut at a word, or None when there is none."""
    if not text or not text.strip():
        return None
    flat = " ".join(text.split())
    if len(flat) <= limit:
        return flat
    cut = flat[:limit].rsplit(" ", 1)[0]
    return f"{cut}…"


def latest(*moments) -> Optional[object]:
    present: List = [m for m in moments if m is not None]
    return max(present) if present else None
