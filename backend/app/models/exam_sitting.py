# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
An exam sitting the learner recorded: the real exam, sat on a date, passed or not.

Append-only, and the database holds it so (Domain navigation spec §5.8, plan §5.2):
a sitting is never updated, never deleted while its preparation exists, and a
mistake is fixed by recording a correction that names the entry it replaces
(`supersedes_id`, at most once per entry, always the same preparation's). The
only deletion is the preparation's own, by `ON DELETE CASCADE` -- the one deliberate
exception to "a preparation's rows are deleted explicitly". Only a certification
has sittings.

Sittings never feed readiness or evidence. `Subject` has no relationship to this
model on purpose: an ORM relationship would make the session null out or delete
these rows itself, and the update and delete triggers refuse both.
"""
from sqlalchemy import (
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    String,
    UniqueConstraint,
)

from app.core.database import Base
from app.core.timeutils import utc_now_naive


class ExamSitting(Base):
    __tablename__ = "exam_sittings"

    id = Column(Integer, primary_key=True, autoincrement=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    sat_on = Column(Date, nullable=False)
    result = Column(String(10), nullable=False)
    valid_until = Column(Date, nullable=True)
    supersedes_id = Column(Integer, nullable=True)
    note = Column(String(300), nullable=True)
    created_at = Column(DateTime, nullable=False, default=utc_now_naive)

    __table_args__ = (
        CheckConstraint("result IN ('passed', 'failed')", name="ck_exam_sittings_result"),
        CheckConstraint(
            "valid_until IS NULL OR (result = 'passed' AND valid_until > sat_on)",
            name="ck_exam_sittings_valid_until",
        ),
        # The parent key the correction's composite foreign key points at.
        UniqueConstraint("id", "subject_id", name="uq_exam_sittings_id_subject"),
        # An entry is corrected at most once.
        UniqueConstraint("supersedes_id", name="uq_exam_sittings_supersedes"),
        # A correction names a sitting of the same preparation.
        ForeignKeyConstraint(
            ["supersedes_id", "subject_id"],
            ["exam_sittings.id", "exam_sittings.subject_id"],
            name="fk_exam_sittings_supersedes",
        ),
    )


def _attach_triggers() -> None:
    from app.core.context_triggers import attach_statements, exam_sitting_triggers

    attach_statements(ExamSitting.__table__, exam_sitting_triggers())


_attach_triggers()
