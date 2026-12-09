# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Shared curriculum edits: the revision check and the change log (Domains spec §6.5).

Every edit to something every context sees (a roadmap's title or description, its
phases, a topic's shared fields, a shared guide section) names the revision it was
based on. If that is not the stored revision, someone else saved first: the edit is
refused with a 409 and changes nothing, so two tabs, or two preparations, can never
overwrite each other silently. The screen reloads the current text.

Each shared edit also writes a `curriculum_changes` row naming the context it was
made from. PrepBench has no accounts, so the log records the context, not a user.
"""
from typing import Optional

from sqlalchemy.orm import Session

from app.core.exceptions import ConflictException
from app.core.timeutils import utc_now_naive
from app.models.roadmap import CurriculumChange
from app.services.context_resolver import ContextRef


def check_revision(stored: Optional[int], given: int, what: str) -> None:
    """Refuse (409) an edit based on an older revision than the stored one."""
    if (stored or 1) != given:
        raise ConflictException(
            f"{what} was changed somewhere else after you opened it, so your change was not saved. "
            "Reload to see the current version, then make your change again."
        )


def bump(row) -> int:
    """Move a row's revision on by one and return the new revision."""
    row.revision = (row.revision or 1) + 1
    return row.revision


def _text(value) -> Optional[str]:
    if value is None:
        return None
    return value if isinstance(value, str) else str(value)


def log_change(
    db: Session,
    roadmap_id: int,
    field: str,
    old_value=None,
    new_value=None,
    revision_after: Optional[int] = None,
    ctx: Optional[ContextRef] = None,
    *,
    topic_id: Optional[int] = None,
    section_id: Optional[int] = None,
    phase_id: Optional[int] = None,
) -> None:
    """Stage one change-log row, uncommitted: it lands with the edit or not at all."""
    db.add(CurriculumChange(
        roadmap_id=roadmap_id,
        topic_id=topic_id,
        section_id=section_id,
        phase_id=phase_id,
        field=field,
        old_value=_text(old_value),
        new_value=_text(new_value),
        revision_after=revision_after,
        subject_id=ctx.id if ctx is not None and ctx.kind == "track" else None,
        learning_domain_id=ctx.id if ctx is not None and ctx.kind == "domain" else None,
        changed_at=utc_now_naive(),
    ))
