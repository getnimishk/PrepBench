# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
A consistent copy of a live SQLite database, written to a file.

One routine for both callers: the backup download (`SystemService.backup_to`)
and the backup taken at startup before a data migration (`database.py`,
Domains spec §9.4 step 0). That second caller runs before any session exists,
so this works from a raw DBAPI connection, which either an engine or a
session can give.

SQLite's online backup API rather than copying the file: a copy taken while
the server writes can catch a page half-written, and the recent writes still
sitting in the WAL would be missing from it.
"""
import sqlite3
from pathlib import Path
from typing import Optional

from sqlalchemy.engine import Engine


def backup_raw_connection(raw, destination: Path) -> None:
    """Copy the database behind `raw` (a SQLAlchemy pooled DBAPI connection) to
    `destination`. A failure leaves no partial file behind."""
    destination = Path(destination)
    source = getattr(raw, "driver_connection", None) or raw.connection
    try:
        target = sqlite3.connect(str(destination))
        try:
            source.backup(target)
        finally:
            target.close()
    except BaseException:
        destination.unlink(missing_ok=True)
        raise


def sqlite_file_path(engine: Engine) -> Optional[Path]:
    """The database file an engine uses, or None when it isn't a SQLite file
    (another engine, or an in-memory database)."""
    if engine.url.get_backend_name() != "sqlite":
        return None
    database = engine.url.database
    if not database or database == ":memory:" or database.startswith("file::memory:"):
        return None
    return Path(database)
