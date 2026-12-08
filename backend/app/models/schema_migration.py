# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
The once-only marker for a data migration step (Domains spec v1.0 §9.3).

Most steps in `apply_lightweight_migrations` are idempotent by inspection and
run on every start. A step that moves data can't always tell from the data
whether it has already run, so it runs only while its row is absent here and
writes the row in the same transaction as the data. `detail` holds the counts
the step verified before committing.
"""
from datetime import datetime, UTC

from sqlalchemy import Column, DateTime, JSON, String

from app.core.database import Base


class SchemaMigration(Base):
    __tablename__ = "schema_migrations"

    name = Column(String(100), primary_key=True)
    applied_at = Column(DateTime, default=lambda: datetime.now(UTC).replace(tzinfo=None), nullable=False)
    detail = Column(JSON, nullable=True)
