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
from functools import lru_cache
from typing import Dict, List, Optional, Tuple

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.content import packs as pack_store
from app.core.exceptions import ConflictException, InvalidExamStateException, ResourceNotFoundException
from app.models.roadmap import Roadmap, RoadmapTopic
from app.models.subject import Subject, SubjectKind
from app.models.context_pack_pin import PIN_ORIGIN_LEARNER, ContextPackPin
from app.schemas.content_pack import ContentPackSummary, SubjectContentPackResponse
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


def _to_response(link: ContextPackPin) -> SubjectContentPackResponse:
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
    )


def content_packs_for(db: Session, subject_id: int) -> List[SubjectContentPackResponse]:
    links = (
        db.query(ContextPackPin)
        .filter(ContextPackPin.subject_id == subject_id)
        .order_by(ContextPackPin.attached_at.asc())
        .all()
    )
    return [_to_response(link) for link in links]


def attach(db: Session, subject_id: int, pack_id: str) -> SubjectContentPackResponse:
    subject = _require_subject(db, subject_id)
    if subject.kind != SubjectKind.SKILL:
        raise InvalidExamStateException(
            "Content packs are for Skill preparations, and "
            f"{subject.name!r} is a certification. A certification's content "
            "is its own questions, not a built-in pack."
        )

    pack = pack_store.latest(pack_id)
    if pack is None:
        raise ResourceNotFoundException("Content pack", pack_id)

    already = ConflictException(f"{subject.name!r} already has the {pack.title!r} pack attached.")
    if _attached(db, subject_id, pack_id) is not None:
        raise already

    link = ContextPackPin(
        subject_id=subject_id, pack_id=pack_id, pack_version=pack.version, origin=PIN_ORIGIN_LEARNER,
    )
    db.add(link)
    try:
        db.commit()
    except IntegrityError:
        # Two attaches of the same pack arrived together (a double-click), both
        # passed the check above, and the other insert won. That is the same
        # answer as the check's -- already attached -- not a 500.
        db.rollback()
        if _attached(db, subject_id, pack_id) is not None:
            raise already
        raise
    db.refresh(link)
    return _to_response(link)


def _attached(db: Session, subject_id: int, pack_id: str) -> Optional[ContextPackPin]:
    return (
        db.query(ContextPackPin)
        .filter(
            ContextPackPin.subject_id == subject_id,
            ContextPackPin.pack_id == pack_id,
        )
        .first()
    )


def upgrade(db: Session, subject_id: int, pack_id: str, version: int) -> SubjectContentPackResponse:
    _require_subject(db, subject_id)
    link = (
        db.query(ContextPackPin)
        .filter(
            ContextPackPin.subject_id == subject_id,
            ContextPackPin.pack_id == pack_id,
        )
        .first()
    )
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
    return _to_response(link)


def detach(db: Session, subject_id: int, pack_id: str) -> None:
    """Removes the link only. Anything already recorded against the pack --
    learning attempts, saved interview questions -- is kept, per D7."""
    _require_subject(db, subject_id)
    link = (
        db.query(ContextPackPin)
        .filter(
            ContextPackPin.subject_id == subject_id,
            ContextPackPin.pack_id == pack_id,
        )
        .first()
    )
    if link is None:
        raise ResourceNotFoundException("Content pack link", pack_id)
    db.delete(link)
    db.commit()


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

    Only a pack the viewing context has pinned, at the version it pinned, and only
    one whose chapters carry "Roadmap alignment" blocks (Domains spec §6.3: from the
    viewing context, never from the roadmap's owner -- a roadmap has none now).
    With no context, nothing. Nothing is guessed: never a pack whose name happens
    to appear in the roadmap's title, filename or topics.

    Phase C makes this the context's effective packs (a Track's own pin, else its
    Domain's); until then, its own pins.
    """
    if ctx is None:
        return None
    from app.services.context_resolver import owned_by

    links = (
        db.query(ContextPackPin)
        .filter(owned_by(ContextPackPin, ctx))
        .order_by(ContextPackPin.id)
        .all()
    )
    for link in links:
        pack = pack_store.get(link.pack_id, link.pack_version)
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

