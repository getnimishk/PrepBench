# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
"Mark read here" on a built-in guide chapter (Domains spec v1.0 §4.2, §6.8,
decision 21).

Per context and per pack version: a chapter read in one Track is unread in
another, and upgrading the pin shows the new version's chapters unread while
the old marks stay as history. A mark is activity, never evidence, and never
changes a topic's status.

Exactly one owner, by real foreign keys. Uniqueness is one partial index per
side: SQLite treats NULLs as distinct, so a single index over both context
columns would let a Track (or a Domain) record the same chapter twice.

Nothing is migrated: the app recorded no chapter reads before this table.
"""
from datetime import datetime, UTC

from sqlalchemy import CheckConstraint, Column, DateTime, ForeignKey, Index, Integer, String, text

from app.core.database import Base


class ChapterRead(Base):
    __tablename__ = "chapter_reads"
    __table_args__ = (
        CheckConstraint(
            "(subject_id IS NULL) <> (learning_domain_id IS NULL)",
            name="ck_chapter_reads_one_context",
        ),
        Index(
            "uq_chapter_reads_subject", "subject_id", "pack_id", "pack_version", "chapter_id",
            unique=True, sqlite_where=text("subject_id IS NOT NULL"),
        ),
        Index(
            "uq_chapter_reads_domain", "learning_domain_id", "pack_id", "pack_version", "chapter_id",
            unique=True, sqlite_where=text("learning_domain_id IS NOT NULL"),
        ),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=True, index=True)
    learning_domain_id = Column(
        Integer, ForeignKey("learning_domains.id", ondelete="CASCADE"), nullable=True, index=True,
    )
    pack_id = Column(String(50), nullable=False)
    pack_version = Column(Integer, nullable=False)
    chapter_id = Column(String(100), nullable=False)
    read_at = Column(DateTime, default=lambda: datetime.now(UTC).replace(tzinfo=None), nullable=False)
