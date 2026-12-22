# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Recording and listing a certification's exam sittings (plan §5.2, §6).

Append-only: a mistake is fixed by recording a correction that supersedes the entry,
at most once per entry. The database enforces every rule (test_exam_sittings_db.py);
this service turns them into the API's answers. Sittings never feed readiness or
evidence.
"""
from datetime import date, timedelta
from typing import List, Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import (
    ConflictException,
    InvalidExamStateException,
    ResourceNotFoundException,
    UnprocessableException,
)
from app.core.timeutils import to_local_date, utc_now_naive
from app.models.exam_sitting import ExamSitting
from app.models.subject import Subject, SubjectKind
from app.schemas.exam_sitting import ExamSittingCreate, ExamSittingResponse

ALREADY_CORRECTED = "That entry was already corrected: correct the newer entry."


def utc_today() -> date:
    """The server's UTC date. A function so a test can freeze it."""
    return utc_now_naive().date()


class ExamSittingService:
    def __init__(self, db: Session):
        self.db = db

    def list(self, subject_id: int) -> List[ExamSittingResponse]:
        """Newest first (`sat_on desc, id desc`), each with whether it is in effect."""
        self._require(subject_id)
        rows = (
            self.db.query(ExamSitting)
            .filter(ExamSitting.subject_id == subject_id)
            .order_by(ExamSitting.sat_on.desc(), ExamSitting.id.desc())
            .all()
        )
        superseded_by = {row.supersedes_id: row for row in rows if row.supersedes_id is not None}
        return [self._response(row, superseded_by.get(row.id)) for row in rows]

    def record(self, subject_id: int, req: ExamSittingCreate) -> ExamSittingResponse:
        subject = self._require(subject_id)
        if subject.kind != SubjectKind.CERTIFICATION:
            raise InvalidExamStateException(
                f"{subject.name!r} is a skill: only a certification has exam sittings."
            )
        if req.sat_on > utc_today() + timedelta(days=1):
            # Tomorrow is allowed: the learner may be a day ahead of UTC (plan §6).
            raise UnprocessableException("The date sat cannot be later than tomorrow (UTC).")

        if req.supersedes_id is not None:
            target = (
                self.db.query(ExamSitting)
                .filter(ExamSitting.id == req.supersedes_id, ExamSitting.subject_id == subject_id)
                .first()
            )
            if target is None:
                # Another preparation's sitting gets the same answer as an unknown one.
                raise ResourceNotFoundException("Exam sitting", req.supersedes_id)
            if self._superseded_by(target.id) is not None:
                raise ConflictException(ALREADY_CORRECTED)

        sitting = ExamSitting(
            subject_id=subject_id,
            sat_on=req.sat_on,
            result=req.result,
            valid_until=req.valid_until,
            supersedes_id=req.supersedes_id,
            note=req.note,
        )
        self.db.add(sitting)
        try:
            self.db.commit()
        except IntegrityError:
            # Two corrections of one entry arriving together: the second hits the
            # unique key. Re-read before answering, so only a real collision is a 409.
            self.db.rollback()
            if req.supersedes_id is not None and self._superseded_by(req.supersedes_id) is not None:
                raise ConflictException(ALREADY_CORRECTED)
            # The preparation deleted after it was read: the same answer as an unknown one.
            if self.db.get(Subject, subject_id) is None:
                raise ResourceNotFoundException("Subject", subject_id)
            raise
        self.db.refresh(sitting)
        return self._response(sitting, None)

    def _superseded_by(self, sitting_id: int) -> Optional[ExamSitting]:
        """The correction that supersedes this entry, if one is stored."""
        return self.db.query(ExamSitting).filter(ExamSitting.supersedes_id == sitting_id).first()

    @staticmethod
    def _response(row: ExamSitting, correction: Optional[ExamSitting]) -> ExamSittingResponse:
        return ExamSittingResponse(
            id=row.id,
            subject_id=row.subject_id,
            sat_on=row.sat_on,
            result=row.result,
            valid_until=row.valid_until,
            supersedes_id=row.supersedes_id,
            note=row.note,
            created_at=row.created_at,
            effective=correction is None,
            superseded_by_id=correction.id if correction is not None else None,
            corrected_on=to_local_date(correction.created_at) if correction is not None else None,
        )

    def _require(self, subject_id: int) -> Subject:
        subject = self.db.get(Subject, subject_id)
        if subject is None:
            raise ResourceNotFoundException("Subject", subject_id)
        return subject
