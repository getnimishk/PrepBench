# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
"Mark read here" on a built-in guide chapter (Domains spec v1.0 §6.8,
decision 21).

A mark belongs to one context and one pack version. It is written only for the
version the context reads now (its effective pin), so upgrading shows the new
version's chapters unread, and the old marks stay readable as history. A mark
is activity, never evidence: nothing here touches a topic's status.
"""
from typing import List, Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.content import packs as pack_store
from app.core.exceptions import InvalidExamStateException, ResourceNotFoundException
from app.models.chapter_read import ChapterRead
from app.schemas.content_pack import ChapterReadRequest
from app.services import content_pack_service
from app.services.context_resolver import Context, owned_by, require_writable, resolve


def _context(db: Session, subject_id: Optional[int], learning_domain_id: Optional[int]) -> Context:
    ctx = resolve(db, subject_id, learning_domain_id)
    if ctx is None:
        raise InvalidExamStateException(
            "A chapter is marked read in a preparation. Choose one first: nothing was recorded."
        )
    return ctx


def _query(db: Session, ctx: Context, pack_id: str, pack_version: int, chapter_id: Optional[str] = None):
    q = db.query(ChapterRead).filter(
        owned_by(ChapterRead, ctx),
        ChapterRead.pack_id == pack_id,
        ChapterRead.pack_version == pack_version,
    )
    if chapter_id is not None:
        q = q.filter(ChapterRead.chapter_id == chapter_id)
    return q


def list_reads(
    db: Session, subject_id: Optional[int], learning_domain_id: Optional[int], pack_id: str, pack_version: int
) -> List[ChapterRead]:
    """One context's marks for one pack version. No context: none -- never all."""
    ctx = resolve(db, subject_id, learning_domain_id)
    if ctx is None:
        return []
    return _query(db, ctx, pack_id, pack_version).order_by(ChapterRead.read_at.asc(), ChapterRead.id.asc()).all()


def mark(db: Session, req: ChapterReadRequest) -> ChapterRead:
    """Mark a chapter read here. A repeated or concurrent mark ends as one row."""
    ctx = _context(db, req.subject_id, req.learning_domain_id)
    require_writable(ctx)

    reads = next((e for e in content_pack_service.effective_pins(db, ctx) if e.pack_id == req.pack_id), None)
    if reads is None:
        raise InvalidExamStateException(
            f"{ctx.name!r} doesn't read this guide, so a chapter of it can't be marked read there."
        )
    if reads.pack_version != req.pack_version:
        raise InvalidExamStateException(
            f"{ctx.name!r} reads version {reads.pack_version} of this guide, not version "
            f"{req.pack_version}. A chapter is marked read in the version you read."
        )
    pack = pack_store.get(req.pack_id, req.pack_version)
    if pack is None or not any(c.id == req.chapter_id for c in pack.chapters):
        raise ResourceNotFoundException("Chapter", f"{req.pack_id}@{req.pack_version}/{req.chapter_id}")

    existing = _query(db, ctx, req.pack_id, req.pack_version, req.chapter_id).first()
    if existing is not None:
        return existing
    row = ChapterRead(
        subject_id=ctx.id if ctx.kind == "track" else None,
        learning_domain_id=ctx.id if ctx.kind == "domain" else None,
        pack_id=req.pack_id,
        pack_version=req.pack_version,
        chapter_id=req.chapter_id,
    )
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        # Two marks of one chapter arrived together and the other insert won:
        # the chapter is read here, which is what was asked.
        db.rollback()
        won = _query(db, ctx, req.pack_id, req.pack_version, req.chapter_id).first()
        if won is not None:
            return won
        raise
    db.refresh(row)
    return row


def unmark(db: Session, req: ChapterReadRequest) -> None:
    """Undo: delete the mark. Undoing a mark that isn't there changes nothing."""
    ctx = _context(db, req.subject_id, req.learning_domain_id)
    require_writable(ctx)
    _query(db, ctx, req.pack_id, req.pack_version, req.chapter_id).delete(synchronize_session=False)
    db.commit()
