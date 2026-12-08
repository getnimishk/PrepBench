# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
A context's pinned built-in content pack: a Track's or a Domain's.

Replaces `subject_content_packs` (Domains spec v1.0 §4.2), which is kept,
unread, for one release and dropped in a later cleanup. The migration step
`domains_pins_v1` copies every old pin here once, unchanged (`origin =
'migrated'`).

The version is pinned: a context's guide chapters and scenarios keep pointing
at the exact text they were attached to until the learner upgrades.

Exactly one owner, by real foreign keys rather than a polymorphic column. A pin
means nothing without its owner, so deleting a Track deletes its pins
(CASCADE). A Domain with history is tombstoned instead, and the service removes
its pins then (Issue 6); CASCADE covers a hard delete.
"""
from datetime import datetime, UTC

from sqlalchemy import CheckConstraint, Column, DateTime, ForeignKey, Integer, String, UniqueConstraint

from app.core.database import Base

PIN_ORIGIN_MIGRATED = "migrated"
PIN_ORIGIN_LEARNER = "learner"


class ContextPackPin(Base):
    __tablename__ = "context_pack_pins"
    __table_args__ = (
        CheckConstraint(
            "(subject_id IS NULL) <> (learning_domain_id IS NULL)",
            name="ck_context_pack_pins_one_context",
        ),
        # One pin per pack on each side. NULLs never collide, so each holds on
        # its own side: Track rows on the first, Domain rows on the second.
        UniqueConstraint("subject_id", "pack_id", name="uq_context_pack_pins_subject"),
        UniqueConstraint("learning_domain_id", "pack_id", name="uq_context_pack_pins_domain"),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    subject_id = Column(
        Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=True, index=True,
    )
    learning_domain_id = Column(
        Integer, ForeignKey("learning_domains.id", ondelete="CASCADE"), nullable=True, index=True,
    )
    pack_id = Column(String(50), nullable=False)
    pack_version = Column(Integer, nullable=False)
    # `migrated` (a Track's pin from before Domains) or `learner`.
    origin = Column(String(10), nullable=False, default=PIN_ORIGIN_LEARNER)
    attached_at = Column(
        DateTime, default=lambda: datetime.now(UTC).replace(tzinfo=None), nullable=False,
    )
