# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
A Domain: a group of Tracks (preparations) that is a learning context of its own.

Domains spec v1.0 §4.2 (docs/product/domains-architecture-spec-v1.md). The code
name is `learning_domain` because "domain" already means an exam domain
(questions.domain), a design review's domain and a system design prompt's.

A Domain is never hard-deleted while anything it owns points at it: deleting
one with history sets `deleted_at` (a tombstone, decision 10), and the row
stays, read-only, so its id is never reused under that history.

Phase A adds the table only. Nothing creates a Domain until phase D.
"""
from datetime import datetime, UTC

from sqlalchemy import Column, DateTime, Index, Integer, String, text

from app.core.database import Base


class LearningDomain(Base):
    __tablename__ = "learning_domains"
    __table_args__ = (
        # Unique among live Domains, ignoring case. A tombstone keeps its name
        # without blocking a new Domain from taking it.
        Index(
            "uq_learning_domains_live_name",
            text("lower(name)"),
            unique=True,
            sqlite_where=text("deleted_at IS NULL"),
        ),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String(150), nullable=False)
    description = Column(String(300), nullable=True)
    display_order = Column(Integer, nullable=False, default=100)
    created_at = Column(DateTime, default=lambda: datetime.now(UTC).replace(tzinfo=None), nullable=False)
    # Set when tombstoned. A tombstoned Domain is read-only.
    deleted_at = Column(DateTime, nullable=True)


def _attach_name_triggers() -> None:
    from app.core.context_triggers import attach_statements, domain_name_triggers

    attach_statements(LearningDomain.__table__, domain_name_triggers())


_attach_name_triggers()
