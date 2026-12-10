# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
The one resolver for a learning context: a Track (a preparation), a Domain, or
none (Domains spec v1.0 §5, docs/product/domains-architecture-spec-v1.md).

Every context-owned row carries `subject_id` and `learning_domain_id`, both
nullable. Which of the two is set says whose the row is:

    subject_id set           a Track's
    learning_domain_id set   a Domain's
    both NULL                no context's (the Chart Sandbox's attempts, the
                             shared interview library)

"No context" is never "a Domain", and never "all". A query that means "no
preparation" by `subject_id IS NULL` alone would hand every Domain's rows to
the Chart Sandbox list and the shared interview library, so every such query
goes through `owned_by` here instead of a hand-written condition.

Phase A: the API still takes only `subject_id`, so callers build a Track
reference with `ContextRef.track(subject_id)` (None for no preparation).
Domains become selectable in phase D.
"""
from dataclasses import dataclass
from typing import Literal, Optional, Union

from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictException, InvalidExamStateException, ResourceNotFoundException

ContextKind = Literal["track", "domain"]


@dataclass(frozen=True)
class ContextRef:
    """Which context, without loading it: enough to filter and to check ownership."""

    kind: ContextKind
    id: int

    @staticmethod
    def track(subject_id: Optional[int]) -> Optional["ContextRef"]:
        return None if subject_id is None else ContextRef("track", subject_id)

    @staticmethod
    def domain(learning_domain_id: Optional[int]) -> Optional["ContextRef"]:
        return None if learning_domain_id is None else ContextRef("domain", learning_domain_id)


@dataclass(frozen=True)
class Context(ContextRef):
    """A resolved context: it exists, with what the screens need to name it."""

    name: str = ""
    parent_domain_id: Optional[int] = None  # a Track's Domain, if it is in one
    is_tombstoned: bool = False


def resolve(db: Session, subject_id: Optional[int], learning_domain_id: Optional[int]) -> Optional[Context]:
    """The context a request names.

    Both given: 400. Unknown id: the same 404 as an unknown preparation today, so
    an id tells the caller nothing. Neither: None, which means "no context" --
    never "all" (Phase 8).
    """
    if subject_id is not None and learning_domain_id is not None:
        raise InvalidExamStateException("Choose a Domain or a Track, not both.")
    if subject_id is not None:
        from app.models.subject import Subject

        subject = db.get(Subject, subject_id)
        if subject is None:
            raise ResourceNotFoundException("Subject", subject_id)
        return Context("track", subject.id, name=subject.name, parent_domain_id=subject.learning_domain_id)
    if learning_domain_id is not None:
        from app.models.learning_domain import LearningDomain

        domain = db.get(LearningDomain, learning_domain_id)
        if domain is None:
            raise ResourceNotFoundException("Domain", learning_domain_id)
        return Context("domain", domain.id, name=domain.name, is_tombstoned=domain.deleted_at is not None)
    return None


Scope = Union[int, ContextRef, None]


def as_ref(scope: "Scope") -> Optional[ContextRef]:
    """A scope given as a Track id (the older callers), a ContextRef, or None."""
    if scope is None or isinstance(scope, ContextRef):
        return scope
    return ContextRef("track", int(scope))


def require_writable(context: Optional[Context]) -> None:
    """A tombstoned Domain keeps its history, read-only (decision 10)."""
    if context is not None and context.is_tombstoned:
        raise ConflictException("This Domain was deleted and is kept read-only.")


def owned_by(model, context: Optional[ContextRef]):
    """The SQL condition for rows of `model` that belong to `context`.

    `model` is any mapped class with `subject_id` and `learning_domain_id`.
    None (no context) is both NULL: rows that belong to no Track and no Domain.
    """
    if context is None:
        return and_(model.subject_id.is_(None), model.learning_domain_id.is_(None))
    if context.kind == "track":
        return model.subject_id == context.id
    return model.learning_domain_id == context.id


def shared_or_owned_by(model, context: Optional[ContextRef]):
    """Rows `context` may see where shared rows exist (the interview library):
    the shared ones (both NULL) and its own. With no context, the shared ones only."""
    shared = owned_by(model, None)
    if context is None:
        return shared
    return or_(shared, owned_by(model, context))


def owner_of(row) -> Optional[ContextRef]:
    """The context a row belongs to, or None for a row that belongs to no context."""
    if getattr(row, "subject_id", None) is not None:
        return ContextRef("track", row.subject_id)
    if getattr(row, "learning_domain_id", None) is not None:
        return ContextRef("domain", row.learning_domain_id)
    return None


def _same(a: Optional[ContextRef], b: Optional[ContextRef]) -> bool:
    if a is None or b is None:
        return a is None and b is None
    return (a.kind, a.id) == (b.kind, b.id)


def owns(context: Optional[ContextRef], row) -> bool:
    """Whether `row` is `context`'s own (None: a row that belongs to no context)."""
    return _same(owner_of(row), context)


def may_see(context: Optional[ContextRef], row) -> bool:
    """Where shared rows exist: a shared row, or `context`'s own."""
    owner = owner_of(row)
    return owner is None or _same(owner, context)
