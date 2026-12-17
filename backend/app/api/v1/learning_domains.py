# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""Domains (Domains spec v1.0 §6.1, §7). A Domain's guide pins are in content_packs.py."""
from typing import List

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.learning_domain import (
    LearningDomainCreate,
    LearningDomainDeletePreview,
    LearningDomainDeleteResult,
    LearningDomainOrder,
    LearningDomainResponse,
    LearningDomainUpdate,
    SubjectDomainResult,
    SubjectDomainUpdate,
)
from app.services.learning_domain_service import LearningDomainService

router = APIRouter(tags=["Domains"])


@router.get("/learning-domains", response_model=List[LearningDomainResponse])
def list_learning_domains(include_deleted: bool = Query(default=False), db: Session = Depends(get_db)):
    """Live Domains with their Tracks; with `include_deleted`, the tombstones too, last."""
    return LearningDomainService(db).list(include_deleted)


@router.post("/learning-domains", response_model=LearningDomainResponse, status_code=201)
def create_learning_domain(req: LearningDomainCreate, db: Session = Depends(get_db)):
    """Create a Domain. It moves nothing: Tracks go in only when put there."""
    return LearningDomainService(db).create(req)


@router.get("/learning-domains/{learning_domain_id}", response_model=LearningDomainResponse)
def get_learning_domain(learning_domain_id: int, db: Session = Depends(get_db)):
    return LearningDomainService(db).get(learning_domain_id)


@router.put("/learning-domains/{learning_domain_id}", response_model=LearningDomainResponse)
def update_learning_domain(learning_domain_id: int, req: LearningDomainUpdate, db: Session = Depends(get_db)):
    """Rename or describe a live Domain. A tombstone is read-only (409)."""
    return LearningDomainService(db).update(learning_domain_id, req)


@router.get("/learning-domains/{learning_domain_id}/delete-preview", response_model=LearningDomainDeletePreview)
def preview_learning_domain_delete(learning_domain_id: int, db: Session = Depends(get_db)):
    """What deleting the Domain does. Changes nothing."""
    return LearningDomainService(db).delete_preview(learning_domain_id)


@router.delete("/learning-domains/{learning_domain_id}", response_model=LearningDomainDeleteResult)
def delete_learning_domain(learning_domain_id: int, db: Session = Depends(get_db)):
    """A tombstone when it has history of its own, removed when it has none."""
    return LearningDomainService(db).delete(learning_domain_id)


@router.put("/subjects/{subject_id}/learning-domain", response_model=SubjectDomainResult)
def set_subject_learning_domain(subject_id: int, req: SubjectDomainUpdate, db: Session = Depends(get_db)):
    """Put a Track in a Domain, move it, or make it standalone (`null`)."""
    return LearningDomainService(db).set_track_domain(subject_id, req.learning_domain_id)


@router.put("/learning-domains/{learning_domain_id}/order", response_model=LearningDomainResponse)
def set_learning_domain_order(learning_domain_id: int, req: LearningDomainOrder, db: Session = Depends(get_db)):
    """The learner's order of the Domain's preparations: every member, once (plan §6)."""
    return LearningDomainService(db).set_order(learning_domain_id, req.subject_ids)
