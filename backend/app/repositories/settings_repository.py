# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

from typing import Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import Base
from app.models.settings import AppSettings

# The settings row is a singleton; everything addresses it by this id.
SETTINGS_ID = 1

# Tables a reset leaves as they are: the schema's own record, not learner data.
KEPT_ON_RESET = frozenset({"schema_migrations"})

# Emptied by the preparation's cascade, never directly: a sitting's delete trigger
# refuses a delete while its preparation exists, so `subjects`' delete empties them.
CASCADED_ON_RESET = frozenset({"exam_sittings"})


class SettingsRepository:
    def __init__(self, db: Session):
        self.db = db

    def get(self) -> Optional[AppSettings]:
        return self.db.query(AppSettings).filter(AppSettings.id == SETTINGS_ID).first()

    def get_or_create(self) -> AppSettings:
        """
        The settings row on a fresh install, created from column defaults.

        Nothing is passed but the id, so the defaults declared on the model stay
        the single source of truth for what "default" means -- the same values a
        reset restores.
        """
        existing = self.get()
        if existing:
            return existing

        created = AppSettings(id=SETTINGS_ID)
        self.db.add(created)
        try:
            self.db.commit()
        except IntegrityError:
            # Another request created the row between the read above and this
            # write. On a fresh install several screens read settings at once
            # (the theme, the notification bell, Settings itself), and one of
            # them failing with a 500 for losing that race helps nobody.
            self.db.rollback()
            existing = self.get()
            if existing:
                return existing
            raise
        self.db.refresh(created)
        return created

    def update(self, fields: dict) -> AppSettings:
        # Through get_or_create, not its own add: a save racing the first read
        # on a fresh install would otherwise insert the singleton row twice,
        # and the loser fail with a 500 for the reason get_or_create explains.
        settings = self.get_or_create()

        for field, value in fields.items():
            setattr(settings, field, value)

        self.db.commit()
        self.db.refresh(settings)
        return settings

    def delete_all_rows(self) -> None:
        """
        Empty every table in the schema.

        Driven from the mapper metadata rather than a hand-written list, because
        the hand-written list is what went stale: it covered seven tables while
        the schema grew to nineteen, and a reset silently kept recordings,
        roadmaps and the configured AI provider. A new model now joins this
        automatically.

        sorted_tables orders parents before children, so deletion walks it
        backwards -- children first -- and never trips a foreign key with
        SQLite's foreign_keys pragma on.

        Except `schema_migrations`: its markers record which data steps this
        file's schema has been through, not anything the learner made. Emptied,
        the next startup would run those steps again over data already in the
        new shape -- and the M-3 step refuses learner sections on a roadmap with
        no preparation, which after M-3 are ordinary shared sections, so
        PrepBench would not start.

        And except `CASCADED_ON_RESET`: exam sittings go with their preparation
        (ON DELETE CASCADE), which is the only delete their trigger allows.
        """
        for table in reversed(Base.metadata.sorted_tables):
            if table.name in KEPT_ON_RESET or table.name in CASCADED_ON_RESET:
                continue
            self.db.execute(table.delete())
        self.db.commit()
