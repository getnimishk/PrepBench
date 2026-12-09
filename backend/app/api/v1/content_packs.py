# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.content_pack import (
    ChapterReadRequest,
    ChapterReadResponse,
    ContentPackAttachRequest,
    ContentPackDetail,
    ContentPackSummary,
    ContentPackUpgradeRequest,
    PackFollowersResponse,
    SubjectContentPackResponse,
)
from app.services import chapter_read_service, content_pack_service

router = APIRouter(tags=["Content Packs"])


@router.get("/content-packs", response_model=List[ContentPackSummary])
def list_content_packs():
    """Every shipped pack, for the "start from a built-in guide" step."""
    return content_pack_service.list_packs()


@router.get("/content-packs/{pack_id}", response_model=ContentPackDetail)
def get_content_pack(pack_id: str, version: Optional[int] = Query(default=None, ge=1)):
    """The full pack -- its latest version, or a specific one."""
    pack = content_pack_service.get_pack(pack_id, version)
    return ContentPackDetail(**pack.model_dump())


@router.post("/subjects/{subject_id}/content-packs", response_model=SubjectContentPackResponse, status_code=201)
def attach_content_pack(subject_id: int, req: ContentPackAttachRequest, db: Session = Depends(get_db)):
    """Attach a built-in pack to a skill Track, at its latest version or the one
    asked for. A certification is refused: it reads guides through its Domain."""
    return content_pack_service.attach(db, subject_id, req.pack_id, req.version)


@router.put("/subjects/{subject_id}/content-packs/{pack_id}", response_model=SubjectContentPackResponse)
def upgrade_content_pack(
    subject_id: int, pack_id: str, req: ContentPackUpgradeRequest, db: Session = Depends(get_db)
):
    """Move the pin to a newer version. Never silent -- the learner asked for this."""
    return content_pack_service.upgrade(db, subject_id, pack_id, req.version)


@router.delete("/subjects/{subject_id}/content-packs/{pack_id}", status_code=204)
def detach_content_pack(subject_id: int, pack_id: str, db: Session = Depends(get_db)):
    """Detach the pack. Learning attempts and saved interview questions stay."""
    content_pack_service.detach(db, subject_id, pack_id)


# ------------------------------------------------------------- Domain pins (§6.2)


@router.get("/learning-domains/{learning_domain_id}/content-packs", response_model=List[SubjectContentPackResponse])
def list_domain_content_packs(learning_domain_id: int, db: Session = Depends(get_db)):
    """The packs a Domain pins. Its Tracks follow these unless they pin their own."""
    return content_pack_service.domain_content_packs(db, learning_domain_id)


@router.post(
    "/learning-domains/{learning_domain_id}/content-packs",
    response_model=SubjectContentPackResponse,
    status_code=201,
)
def attach_domain_content_pack(learning_domain_id: int, req: ContentPackAttachRequest, db: Session = Depends(get_db)):
    """Pin a pack to a Domain, at its latest version or the one asked for."""
    return content_pack_service.attach_to_domain(db, learning_domain_id, req.pack_id, req.version)


@router.put("/learning-domains/{learning_domain_id}/content-packs/{pack_id}", response_model=SubjectContentPackResponse)
def upgrade_domain_content_pack(
    learning_domain_id: int, pack_id: str, req: ContentPackUpgradeRequest, db: Session = Depends(get_db)
):
    """Move a Domain's pin. Following Tracks move too; read `pack-followers` first."""
    return content_pack_service.upgrade_domain(db, learning_domain_id, pack_id, req.version)


@router.delete("/learning-domains/{learning_domain_id}/content-packs/{pack_id}", status_code=204)
def detach_domain_content_pack(learning_domain_id: int, pack_id: str, db: Session = Depends(get_db)):
    content_pack_service.detach_from_domain(db, learning_domain_id, pack_id)


@router.get("/contexts/pack-followers", response_model=PackFollowersResponse)
def get_pack_followers(
    learning_domain_id: int = Query(...), pack_id: str = Query(..., min_length=1), db: Session = Depends(get_db)
):
    """The upgrade dialog's lists: Tracks that move with the Domain, and Tracks
    with their own pin that don't."""
    return content_pack_service.pack_followers(db, learning_domain_id, pack_id)


# ------------------------------------------------------------- Chapter reads (§6.8)


@router.get("/chapter-reads", response_model=List[ChapterReadResponse])
def list_chapter_reads(
    pack_id: str = Query(..., min_length=1),
    pack_version: int = Query(..., ge=1),
    subject_id: Optional[int] = Query(default=None),
    learning_domain_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
):
    """One context's chapter marks for one pack version. No context: none."""
    return chapter_read_service.list_reads(db, subject_id, learning_domain_id, pack_id, pack_version)


@router.put("/chapter-reads", response_model=ChapterReadResponse)
def mark_chapter_read(req: ChapterReadRequest, db: Session = Depends(get_db)):
    """Mark a chapter read here, in the version this context reads."""
    return chapter_read_service.mark(db, req)


@router.delete("/chapter-reads", status_code=204)
def unmark_chapter_read(req: ChapterReadRequest, db: Session = Depends(get_db)):
    """Undo a mark."""
    chapter_read_service.unmark(db, req)
