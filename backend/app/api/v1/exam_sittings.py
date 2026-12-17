# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""A certification's exam sittings: list and record only. There is no route that
changes or deletes one (plan §6): a mistake is fixed by recording a correction."""
from typing import List

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.exam_sitting import ExamSittingCreate, ExamSittingResponse
from app.services.exam_sitting_service import ExamSittingService

router = APIRouter(prefix="/subjects", tags=["Exam sittings"])


@router.get("/{subject_id}/sittings", response_model=List[ExamSittingResponse])
def list_sittings(subject_id: int, db: Session = Depends(get_db)):
    """This preparation's sittings, newest first; a skill has none."""
    return ExamSittingService(db).list(subject_id)


@router.post("/{subject_id}/sittings", response_model=ExamSittingResponse, status_code=status.HTTP_201_CREATED)
def record_sitting(subject_id: int, req: ExamSittingCreate, db: Session = Depends(get_db)):
    """Record a sitting, or a correction of one (`supersedes_id`)."""
    return ExamSittingService(db).record(subject_id, req)
