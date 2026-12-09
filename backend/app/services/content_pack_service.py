# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Attaching, upgrading and detaching a Skill preparation's built-in content pack.

Packs themselves are read-only files (`app/content/packs.py`); this is the one
place that touches the database link (D3/D4/D5): a Track pins a pack version
in `context_pack_pins` (Domains spec v1.0 §4.2; `subject_content_packs` is
kept, unread, for one release), and upgrading is something the learner
chooses, never something that happens under them. Domains pin packs from
phase C; until then every pin is a Track's.
"""
import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Dict, List, Optional, Tuple

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.content import packs as pack_store
from app.core.exceptions import ConflictException, InvalidExamStateException, ResourceNotFoundException
from app.models.roadmap import Roadmap, RoadmapTopic
from app.models.subject import Subject, SubjectKind
from app.models.context_pack_pin import PIN_ORIGIN_LEARNER, PIN_ORIGIN_MIGRATED, ContextPackPin
from app.models.learning_domain import LearningDomain
from app.schemas.content_pack import (
    ContentPackSummary,
    PackFollower,
    PackFollowersResponse,
    SubjectContentPackResponse,
)
from app.services.context_resolver import ContextRef, owned_by
from app.schemas.roadmap import MappedGuideChapter


def list_packs() -> List[ContentPackSummary]:
    """Every shipped pack, latest version, for the "start from a built-in
    guide" step."""
    return [
        ContentPackSummary(
            pack_id=pack.pack_id,
            latest_version=pack.version,
            title=pack.title,
            summary=pack.summary,
            chapter_count=pack.chapter_count,
            scenario_count=pack.scenario_count,
            written_scenario_count=pack.written_scenario_count,
        )
        for pack in pack_store.all_latest()
    ]


def get_pack(pack_id: str, version: Optional[int] = None):
    pack = pack_store.get(pack_id, version)
    if pack is None:
        raise ResourceNotFoundException("Content pack", f"{pack_id}@{version or 'latest'}")
    return pack


def _require_subject(db: Session, subject_id: int) -> Subject:
    subject = db.query(Subject).filter(Subject.id == subject_id).first()
    if subject is None:
        raise ResourceNotFoundException("Subject", subject_id)
    return subject


def _require_domain(db: Session, learning_domain_id: int) -> LearningDomain:
    domain = db.get(LearningDomain, learning_domain_id)
    if domain is None:
        raise ResourceNotFoundException("Domain", learning_domain_id)
    return domain


def _to_response(
    link: ContextPackPin,
    source: str = "own",
    domain_name: Optional[str] = None,
    domain_version: Optional[int] = None,
) -> SubjectContentPackResponse:
    pack = pack_store.get(link.pack_id, link.pack_version)
    latest_pack = pack_store.latest(link.pack_id)
    return SubjectContentPackResponse(
        pack_id=link.pack_id,
        pack_version=link.pack_version,
        latest_version=latest_pack.version if latest_pack else link.pack_version,
        title=(pack or latest_pack).title if (pack or latest_pack) else link.pack_id,
        chapter_count=len(pack.chapters) if pack else 0,
        written_scenario_count=(
            sum(1 for level in pack.scenario_levels for s in level.scenarios if s.content) if pack else 0
        ),
        source=source,
        origin=link.origin if link.origin in (PIN_ORIGIN_MIGRATED, PIN_ORIGIN_LEARNER) else PIN_ORIGIN_LEARNER,
        domain_name=domain_name,
        domain_version=domain_version,
    )


def _own_pins(db: Session, ctx: ContextRef) -> List[ContextPackPin]:
    return (
        db.query(ContextPackPin)
        .filter(owned_by(ContextPackPin, ctx))
        .order_by(ContextPackPin.attached_at.asc(), ContextPackPin.id.asc())
        .all()
    )


@dataclass(frozen=True)
class EffectivePin:
    """One pack as a context reads it, and where its version comes from (§6.2)."""

    pin: ContextPackPin
    source: str  # "own" | "domain"
    domain_name: Optional[str] = None
    domain_version: Optional[int] = None

    @property
    def pack_id(self) -> str:
        return self.pin.pack_id

    @property
    def pack_version(self) -> int:
        return self.pin.pack_version


def effective_pins(db: Session, ctx: Optional[ContextRef]) -> List[EffectivePin]:
    """The packs a context reads, each at its effective version (decisions 5 and 6).

    - A Domain: its own pins.
    - A skill Track: its own pin of a pack, if it has one (an explicit override of
      its Domain's); else its Domain's pin; else nothing.
    - A certification: only its Domain's pins. A certification never owns a pin
      (decision 6), so a standalone one reads no guide (finding c).
    - No context: nothing -- never "all".

    The one rule: every guide, scenario, lab and alignment view, and the
    capabilities a Track gets from packs, read it through here.
    """
    if ctx is None:
        return []
    if ctx.kind == "domain":
        return [EffectivePin(pin, "own") for pin in _own_pins(db, ctx)]

    subject = db.get(Subject, ctx.id)
    if subject is None:
        return []
    domain = db.get(LearningDomain, subject.learning_domain_id) if subject.learning_domain_id else None
    if domain is not None and domain.deleted_at is not None:
        domain = None  # a tombstone's pins are removed; never read one that survived
    domain_pins = {pin.pack_id: pin for pin in _own_pins(db, ContextRef.domain(domain.id))} if domain else {}
    own = [] if subject.kind == SubjectKind.CERTIFICATION else _own_pins(db, ctx)

    out: List[EffectivePin] = []
    for pin in own:
        above = domain_pins.get(pin.pack_id)
        out.append(EffectivePin(
            pin, "own",
            domain_name=domain.name if above is not None else None,
            domain_version=above.pack_version if above is not None else None,
        ))
    overridden = {pin.pack_id for pin in own}
    for pack_id, pin in domain_pins.items():
        if pack_id not in overridden:
            out.append(EffectivePin(pin, "domain", domain_name=domain.name, domain_version=pin.pack_version))
    return out


def effective_packs(db: Session, ctx: Optional[ContextRef]) -> List[SubjectContentPackResponse]:
    return [_to_response(e.pin, e.source, e.domain_name, e.domain_version) for e in effective_pins(db, ctx)]


def content_packs_for(db: Session, subject_id: int) -> List[SubjectContentPackResponse]:
    """A Track's packs as it reads them: effective, with their source."""
    return effective_packs(db, ContextRef.track(subject_id))


def domain_content_packs(db: Session, learning_domain_id: int) -> List[SubjectContentPackResponse]:
    _require_domain(db, learning_domain_id)
    return effective_packs(db, ContextRef.domain(learning_domain_id))


def _pin_of(db: Session, ctx: ContextRef, pack_id: str) -> Optional[ContextPackPin]:
    return (
        db.query(ContextPackPin)
        .filter(owned_by(ContextPackPin, ctx), ContextPackPin.pack_id == pack_id)
        .first()
    )


def _attach(db: Session, ctx: ContextRef, owner_name: str, pack_id: str, version: Optional[int]) -> ContextPackPin:
    pack = pack_store.get(pack_id, version) if version is not None else pack_store.latest(pack_id)
    if pack is None:
        raise ResourceNotFoundException("Content pack", f"{pack_id}@{version}" if version else pack_id)

    already = ConflictException(f"{owner_name!r} already has the {pack.title!r} pack attached.")
    if _pin_of(db, ctx, pack_id) is not None:
        raise already

    link = ContextPackPin(
        subject_id=ctx.id if ctx.kind == "track" else None,
        learning_domain_id=ctx.id if ctx.kind == "domain" else None,
        pack_id=pack_id, pack_version=pack.version, origin=PIN_ORIGIN_LEARNER,
    )
    db.add(link)
    try:
        db.commit()
    except IntegrityError:
        # Two attaches of the same pack arrived together (a double-click), both
        # passed the check above, and the other insert won. That is the same
        # answer as the check's -- already attached -- not a 500.
        db.rollback()
        if _pin_of(db, ctx, pack_id) is not None:
            raise already
        raise
    db.refresh(link)
    return link


def _upgrade(db: Session, ctx: ContextRef, pack_id: str, version: int) -> ContextPackPin:
    link = _pin_of(db, ctx, pack_id)
    if link is None:
        raise ResourceNotFoundException("Content pack link", pack_id)
    target = pack_store.get(pack_id, version)
    if target is None:
        raise ResourceNotFoundException("Content pack version", f"{pack_id}@{version}")
    if version <= link.pack_version:
        raise InvalidExamStateException(
            f"{pack_id!r} is already pinned at version {link.pack_version}; "
            f"version {version} is not newer, so there's nothing to upgrade to."
        )
    link.pack_version = version
    db.commit()
    db.refresh(link)
    return link


def _detach(db: Session, ctx: ContextRef, pack_id: str) -> None:
    link = _pin_of(db, ctx, pack_id)
    if link is None:
        raise ResourceNotFoundException("Content pack link", pack_id)
    db.delete(link)
    db.commit()


def _track_response(db: Session, subject_id: int, pack_id: str) -> SubjectContentPackResponse:
    """The Track's pack as it reads it now: its own pin, or its Domain's once the
    override is gone."""
    for e in effective_pins(db, ContextRef.track(subject_id)):
        if e.pack_id == pack_id:
            return _to_response(e.pin, e.source, e.domain_name, e.domain_version)
    raise ResourceNotFoundException("Content pack link", pack_id)


def attach(db: Session, subject_id: int, pack_id: str, version: Optional[int] = None) -> SubjectContentPackResponse:
    """Pin a pack to a skill Track: the latest version, or the one asked for.

    In a Domain that pins the same pack, this is an explicit override: the Track
    keeps its own version whatever the Domain does (decision 5).
    """
    subject = _require_subject(db, subject_id)
    if subject.kind != SubjectKind.SKILL:
        raise InvalidExamStateException(
            f"{subject.name!r} is a certification, and a certification reads guides "
            "through its Domain. Its own content is its questions, not a built-in pack."
        )
    _attach(db, ContextRef.track(subject_id), subject.name, pack_id, version)
    return _track_response(db, subject_id, pack_id)


def upgrade(db: Session, subject_id: int, pack_id: str, version: int) -> SubjectContentPackResponse:
    _require_subject(db, subject_id)
    _upgrade(db, ContextRef.track(subject_id), pack_id, version)
    return _track_response(db, subject_id, pack_id)


def detach(db: Session, subject_id: int, pack_id: str) -> None:
    """Removes the Track's own pin only. Anything already recorded against the
    pack -- learning attempts, saved interview questions, chapter reads -- is
    kept, per D7. A Track in a Domain that pins the pack follows the Domain's
    version again."""
    _require_subject(db, subject_id)
    _detach(db, ContextRef.track(subject_id), pack_id)


def _writable_domain(db: Session, learning_domain_id: int) -> LearningDomain:
    domain = _require_domain(db, learning_domain_id)
    if domain.deleted_at is not None:
        raise ConflictException("This Domain was deleted and is kept read-only.")
    return domain


def attach_to_domain(
    db: Session, learning_domain_id: int, pack_id: str, version: Optional[int] = None
) -> SubjectContentPackResponse:
    domain = _writable_domain(db, learning_domain_id)
    return _to_response(_attach(db, ContextRef.domain(domain.id), domain.name, pack_id, version))


def upgrade_domain(db: Session, learning_domain_id: int, pack_id: str, version: int) -> SubjectContentPackResponse:
    """Move a Domain's pin. Every following Track moves with it; a Track with its
    own pin does not (decision 5). The learner saw who moves first
    (`pack_followers`)."""
    domain = _writable_domain(db, learning_domain_id)
    return _to_response(_upgrade(db, ContextRef.domain(domain.id), pack_id, version))


def detach_from_domain(db: Session, learning_domain_id: int, pack_id: str) -> None:
    domain = _writable_domain(db, learning_domain_id)
    _detach(db, ContextRef.domain(domain.id), pack_id)


def pack_followers(db: Session, learning_domain_id: int, pack_id: str) -> PackFollowersResponse:
    """Who a change to the Domain's pin of `pack_id` moves, and who it leaves alone."""
    domain = _require_domain(db, learning_domain_id)
    if pack_store.latest(pack_id) is None:
        raise ResourceNotFoundException("Content pack", pack_id)
    domain_pin = _pin_of(db, ContextRef.domain(domain.id), pack_id)
    tracks = (
        db.query(Subject)
        .filter(Subject.learning_domain_id == domain.id)
        .order_by(Subject.display_order.asc(), Subject.name.asc())
        .all()
    )
    following: List[PackFollower] = []
    overriding: List[PackFollower] = []
    for t in tracks:
        own = None if t.kind == SubjectKind.CERTIFICATION else _pin_of(db, ContextRef.track(t.id), pack_id)
        row = PackFollower(
            subject_id=t.id, name=t.name, kind=t.kind.value,
            own_version=own.pack_version if own is not None else None,
        )
        (overriding if own is not None else following).append(row)
    return PackFollowersResponse(
        learning_domain_id=domain.id,
        pack_id=pack_id,
        domain_version=domain_pin.pack_version if domain_pin is not None else None,
        following=following,
        overriding=overriding,
    )


# --------------------------------------------------- Roadmap Study Guide Alignment

_ALIGNMENT_PATTERN = re.compile(
    r"-\s+\*\*Topic\s+(\d+)\s+[—–-]\s+([^*]+)\*\*\s+\(([^)]+)\)"
    r"(?:[^\n]*\n\s+-\s+\*Relevant sections:\*\s*([^\n]+))?"
    r"(?:[^\n]*\n\s+-\s+\*Learning evidence:\*\s*([^\n]+))?"
)


def normalize_topic_title(title: str) -> str:
    cleaned = re.sub(r"^(?:topic\s*)?\d+[\s.:–-]+", "", title.strip(), flags=re.IGNORECASE)
    return cleaned.strip().lower()


@lru_cache(maxsize=32)
def get_pack_roadmap_alignments(pack_id: str, version: Optional[int] = None) -> Dict[str, List[MappedGuideChapter]]:
    """Index of mapped chapters by normalized topic title and topic number string."""
    pack = pack_store.get(pack_id, version)
    if not pack:
        return {}

    mapping: Dict[str, List[MappedGuideChapter]] = {}
    for ch_idx, ch in enumerate(pack.chapters, 1):
        for b in ch.blocks:
            if b.heading == "Roadmap alignment" and b.md:
                for m in _ALIGNMENT_PATTERN.finditer(b.md):
                    t_num = int(m.group(1))
                    t_title = m.group(2).strip()
                    t_cov = m.group(3).strip()
                    rel_sec = m.group(4).strip() if m.group(4) else None
                    lrn_evi = m.group(5).strip() if m.group(5) else None

                    item = MappedGuideChapter(
                        pack_id=pack.pack_id,
                        pack_title=pack.title,
                        chapter_id=ch.id,
                        chapter_number=ch_idx,
                        chapter_title=ch.title,
                        chapter_summary=ch.summary,
                        topic_number=t_num,
                        topic_title=t_title,
                        coverage=t_cov,
                        relevant_sections=rel_sec,
                        learning_evidence=lrn_evi,
                    )
                    norm_key = normalize_topic_title(t_title)
                    mapping.setdefault(norm_key, []).append(item)
                    mapping.setdefault(str(t_num), []).append(item)
    return mapping


# A topic's own number, when its title states one: a bare "12", or "Topic 12" with
# or without a name after it. Anything else -- "3D Printing", "10 Things" -- is a
# title, not a number, and is never read as one.
_TOPIC_NUMBER = re.compile(r"^\s*(?:topic\s+(\d+)\b.*|(\d+))\s*$", re.IGNORECASE)


def linked_pack_for_roadmap(db: Session, roadmap: Roadmap, ctx=None) -> Optional[Tuple[str, str, int]]:
    """The content pack a roadmap's topics are mapped against, as one context sees
    it: (pack_id, title, version).

    Only a pack the viewing context reads, at the version it reads, and only
    one whose chapters carry "Roadmap alignment" blocks (Domains spec §6.3: from the
    viewing context, never from the roadmap's owner -- a roadmap has none now).
    With no context, nothing. Nothing is guessed: never a pack whose name happens
    to appear in the roadmap's title, filename or topics.

    These are the context's effective packs (a Track's own pin, else its
    Domain's), at their effective versions.
    """
    for e in effective_pins(db, ctx):
        pack = pack_store.get(e.pack_id, e.pack_version)
        if pack and get_pack_roadmap_alignments(pack.pack_id, pack.version):
            return (pack.pack_id, pack.title, pack.version)
    return None


def chapters_for_topic_title(
    alignments: Dict[str, List[MappedGuideChapter]], title: str
) -> List[MappedGuideChapter]:
    """A topic's chapters, from the pack's own alignment: by its title, or by the
    number its title explicitly states. Never by position."""
    if not alignments:
        return []
    by_title = alignments.get(normalize_topic_title(title or ""))
    if by_title:
        return by_title
    m = _TOPIC_NUMBER.match(title or "")
    if m:
        return alignments.get(m.group(1) or m.group(2), [])
    return []


def find_mapped_chapters_for_topic(
    db: Session, roadmap_id: int, topic: RoadmapTopic, ctx=None
) -> List[MappedGuideChapter]:
    """Built-in study guide chapters mapped to one roadmap topic, as the viewing
    context's pins map it, or none."""
    roadmap = getattr(topic, "roadmap", None)
    if not roadmap:
        roadmap = db.query(Roadmap).filter(Roadmap.id == roadmap_id).first()
    if not roadmap:
        return []
    linked = linked_pack_for_roadmap(db, roadmap, ctx)
    if not linked:
        return []
    return chapters_for_topic_title(get_pack_roadmap_alignments(linked[0], linked[2]), topic.title)

