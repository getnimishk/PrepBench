# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Domains: create, rename, put Tracks in them, and delete them (Domains spec v1.0
§6.1, §4.4; decisions 9 and 10).

A Domain is a learning context of its own that can hold Tracks. Creating one
moves nothing: Tracks go in only when the learner puts them there, and nothing
is ever grouped by name.

Deleting a Domain:
  - with history of its own (an enrolment, attempt, Say-it answer, chapter mark
    or change-log row) it becomes a tombstone: its pins and roadmap
    associations are removed, its enrolments archived, its Tracks made
    standalone, and `deleted_at` set. Its history stays, read-only, pointing at
    the tombstone -- never moved into "no context";
  - with none, it is removed completely.

A Track leaving a Domain (made standalone, moved, or its Domain deleted) keeps
its own pins and enrolments. An enrolment it had only through the Domain -- a
roadmap associated with the Domain and not with the Track -- is archived, and
Restore on the Roadmaps screen brings it back (§4.4).
"""
from typing import List, Optional, Tuple

from sqlalchemy import func, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import (
    ConflictException,
    InvalidExamStateException,
    ResourceNotFoundException,
    UnprocessableException,
)
from app.core.timeutils import utc_now_naive
from app.models.chapter_read import ChapterRead
from app.models.context_pack_pin import ContextPackPin
from app.models.interview_question import InterviewQuestion
from app.models.learning_attempt import LearningAttempt
from app.models.learning_domain import LearningDomain
from app.models.roadmap import CurriculumChange, RoadmapAssociation, RoadmapEnrolment
from app.models.subject import Subject
from app.services import content_pack_service
from app.services.context_resolver import ContextRef
from app.schemas.learning_domain import (
    DomainHistory,
    DomainTrack,
    LearningDomainCreate,
    LearningDomainDeletePreview,
    LearningDomainDeleteResult,
    LearningDomainResponse,
    LearningDomainUpdate,
    SubjectDomainResult,
)

TOMBSTONED = "This Domain was deleted and is kept read-only."
ORDER_CHANGED = "This Domain's preparations changed while you were ordering them. Reload and try again."


# A Domain's members in the learner's order: positioned first, by position, then any
# stray unpositioned member by when it was made (plan §5.1).
MEMBER_ORDER = (
    Subject.learning_domain_position.is_(None),
    Subject.learning_domain_position.asc(),
    Subject.created_at.asc(),
    Subject.id.asc(),
)


def live_domain_named(db: Session, name: str, exclude_id: Optional[int] = None) -> Optional[LearningDomain]:
    """A live Domain with this name, ignoring case and surrounding spaces."""
    q = db.query(LearningDomain).filter(
        func.lower(LearningDomain.name) == name.strip().lower(),
        LearningDomain.deleted_at.is_(None),
    )
    if exclude_id is not None:
        q = q.filter(LearningDomain.id != exclude_id)
    return q.first()


class LearningDomainService:
    def __init__(self, db: Session):
        self.db = db

    # ---- reads -----------------------------------------------------------

    def _require(self, domain_id: int) -> LearningDomain:
        domain = self.db.get(LearningDomain, domain_id)
        if domain is None:
            raise ResourceNotFoundException("Domain", domain_id)
        return domain

    def _require_live(self, domain_id: int) -> LearningDomain:
        domain = self._require(domain_id)
        if domain.deleted_at is not None:
            raise ConflictException(TOMBSTONED)
        return domain

    def _to_response(self, domain: LearningDomain) -> LearningDomainResponse:
        tracks = (
            self.db.query(Subject)
            .filter(Subject.learning_domain_id == domain.id)
            .order_by(*MEMBER_ORDER)
            .all()
        )
        return LearningDomainResponse(
            id=domain.id,
            name=domain.name,
            description=domain.description,
            display_order=domain.display_order,
            created_at=domain.created_at,
            deleted_at=domain.deleted_at,
            tracks=[
                DomainTrack(
                    id=t.id, name=t.name, kind=t.kind.value, is_archived=bool(t.is_archived),
                    position=t.learning_domain_position,
                )
                for t in tracks
            ],
            pack_count=self.db.query(ContextPackPin).filter(ContextPackPin.learning_domain_id == domain.id).count(),
            roadmap_count=self.db.query(RoadmapAssociation).filter(
                RoadmapAssociation.learning_domain_id == domain.id
            ).count(),
            content_packs=content_pack_service.effective_packs(self.db, ContextRef.domain(domain.id)),
            saved_answer_count=self.db.query(InterviewQuestion).filter(
                InterviewQuestion.learning_domain_id == domain.id
            ).count(),
        )

    def list(self, include_deleted: bool = False) -> List[LearningDomainResponse]:
        q = self.db.query(LearningDomain)
        if not include_deleted:
            q = q.filter(LearningDomain.deleted_at.is_(None))
        domains = q.order_by(
            LearningDomain.deleted_at.isnot(None), LearningDomain.display_order.asc(), LearningDomain.name.asc()
        ).all()
        return [self._to_response(d) for d in domains]

    def get(self, domain_id: int) -> LearningDomainResponse:
        return self._to_response(self._require(domain_id))

    # ---- names -----------------------------------------------------------

    def _check_name(self, name: str, exclude_id: Optional[int] = None) -> str:
        """A Domain's name is its own: unique among live Domains, ignoring case,
        and never a Track's, so the picker never shows two identical entries."""
        clean = name.strip()
        if not clean:
            raise InvalidExamStateException("A Domain needs a name.")
        if live_domain_named(self.db, clean, exclude_id) is not None:
            raise InvalidExamStateException(f"A Domain called {clean!r} already exists.")
        track = self.db.query(Subject).filter(func.lower(Subject.name) == clean.lower()).first()
        if track is not None:
            raise InvalidExamStateException(
                f"A preparation is already called {track.name!r}. A Domain needs a name of its own, "
                "so the picker never shows two of the same."
            )
        return clean

    # ---- writes ----------------------------------------------------------

    def create(self, req: LearningDomainCreate) -> LearningDomainResponse:
        """Create a Domain. It holds nothing yet: no Tracks, no pins, no roadmaps."""
        name = self._check_name(req.name)
        domain = LearningDomain(name=name, description=(req.description or "").strip() or None)
        self.db.add(domain)
        try:
            self.db.commit()
        except IntegrityError:
            # Another write with this name arrived together and won: a Domain (the
            # unique index) or a preparation (the name triggers). The same answer as
            # the check gives now that the winner is there.
            self.db.rollback()
            self._check_name(name)
            raise
        self.db.refresh(domain)
        return self._to_response(domain)

    def update(self, domain_id: int, req: LearningDomainUpdate) -> LearningDomainResponse:
        domain = self._require_live(domain_id)
        changes = req.model_dump(exclude_unset=True)
        if changes.get("name") is not None and changes["name"].strip() != domain.name:
            domain.name = self._check_name(changes["name"], exclude_id=domain.id)
        if "description" in changes:
            domain.description = (changes["description"] or "").strip() or None
        try:
            self.db.commit()
        except IntegrityError:
            self.db.rollback()
            self._check_name(changes.get("name") or domain.name, exclude_id=domain_id)
            raise
        self.db.refresh(domain)
        return self._to_response(domain)

    # ---- Tracks in and out ----------------------------------------------

    def _only_through(self, subject: Subject, domain_id: int):
        """The Track's active enrolments that exist only through the Domain: the
        roadmap is associated with the Domain and not with the Track."""
        own = self.db.query(RoadmapAssociation.roadmap_id).filter(RoadmapAssociation.subject_id == subject.id)
        through = self.db.query(RoadmapAssociation.roadmap_id).filter(
            RoadmapAssociation.learning_domain_id == domain_id
        )
        return self.db.query(RoadmapEnrolment).filter(
            RoadmapEnrolment.subject_id == subject.id,
            RoadmapEnrolment.archived_at.is_(None),
            RoadmapEnrolment.roadmap_id.in_(through),
            RoadmapEnrolment.roadmap_id.notin_(own),
        )

    def _leave(self, subject: Subject) -> int:
        """Take a Track out of its Domain, archiving what it had only through it."""
        if subject.learning_domain_id is None:
            return 0
        now = utc_now_naive()
        archived = 0
        for enrolment in self._only_through(subject, subject.learning_domain_id).all():
            enrolment.archived_at = now
            archived += 1
        subject.learning_domain_id = None
        subject.learning_domain_position = None
        return archived

    def _join(self, subject: Subject, domain_id: int) -> None:
        """Append the Track after the Domain's last position, in one statement: SQLite
        runs it under its single writer lock, so two joins never take one number."""
        self.db.flush()
        self.db.execute(
            text(
                "UPDATE subjects SET learning_domain_id = :d, learning_domain_position = "
                "(SELECT COALESCE(MAX(learning_domain_position), 0) + 1 FROM subjects WHERE learning_domain_id = :d) "
                "WHERE id = :id"
            ),
            {"d": domain_id, "id": subject.id},
        )

    def set_track_domain(self, subject_id: int, domain_id: Optional[int]) -> SubjectDomainResult:
        """Put a Track in a Domain (any skill or certification, decision 9), move it
        to another (leave, then join), or make it standalone."""
        subject = self.db.get(Subject, subject_id)
        if subject is None:
            raise ResourceNotFoundException("Subject", subject_id)
        if domain_id is not None:
            self._require_live(domain_id)
        if subject.learning_domain_id == domain_id:
            return SubjectDomainResult(subject_id=subject.id, learning_domain_id=domain_id)

        # A move is leave then join in one transaction (D19): anything failing before
        # the commit leaves the Track in its Domain, at its position, with its enrolments.
        try:
            archived = self._leave(subject)
            if domain_id is not None:
                self._join(subject, domain_id)
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise
        return SubjectDomainResult(subject_id=subject.id, learning_domain_id=domain_id, enrolments_archived=archived)

    def set_order(self, domain_id: int, subject_ids: List[int]) -> LearningDomainResponse:
        """The learner's order of the Domain's members: exactly its members, each once,
        numbered 1..n in one transaction."""
        domain = self._require_live(domain_id)
        members = self._members(domain.id)
        if len(subject_ids) != len(set(subject_ids)) or set(subject_ids) != members:
            raise UnprocessableException(
                "The order must list each of this Domain's preparations exactly once, and nothing else."
            )
        try:
            # Checked again inside the write (CP1 M1): the first update takes SQLite's write
            # lock, so a join or leave can't land between these checks and the commit.
            for position, sid in enumerate(subject_ids, start=1):
                changed = self.db.query(Subject).filter(
                    Subject.id == sid, Subject.learning_domain_id == domain.id
                ).update({Subject.learning_domain_position: position}, synchronize_session=False)
                if changed != 1:
                    raise ConflictException(ORDER_CHANGED)
            if self._members(domain.id) != set(subject_ids):
                raise ConflictException(ORDER_CHANGED)
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise
        self.db.expire_all()
        return self._to_response(domain)

    def _members(self, domain_id: int) -> set:
        return {sid for (sid,) in self.db.query(Subject.id).filter(Subject.learning_domain_id == domain_id)}

    # ---- delete ----------------------------------------------------------

    def _history(self, domain_id: int) -> DomainHistory:
        def count(model) -> int:
            return self.db.query(model).filter(model.learning_domain_id == domain_id).count()

        return DomainHistory(
            enrolments=count(RoadmapEnrolment),
            learning_attempts=count(LearningAttempt),
            interview_questions=count(InterviewQuestion),
            chapter_reads=count(ChapterRead),
            curriculum_changes=count(CurriculumChange),
        )

    def _plan(self, domain: LearningDomain) -> Tuple[DomainHistory, List[Subject], dict]:
        history = self._history(domain.id)
        tracks = (
            self.db.query(Subject)
            .filter(Subject.learning_domain_id == domain.id)
            .order_by(*MEMBER_ORDER)
            .all()
        )
        counts = {
            "pins_removed": self.db.query(ContextPackPin).filter(ContextPackPin.learning_domain_id == domain.id).count(),
            "associations_removed": self.db.query(RoadmapAssociation).filter(
                RoadmapAssociation.learning_domain_id == domain.id
            ).count(),
            "enrolments_archived": self.db.query(RoadmapEnrolment).filter(
                RoadmapEnrolment.learning_domain_id == domain.id, RoadmapEnrolment.archived_at.is_(None)
            ).count(),
            "track_enrolments_archived": sum(self._only_through(t, domain.id).count() for t in tracks),
        }
        return history, tracks, counts

    @staticmethod
    def _has_history(history: DomainHistory) -> bool:
        return any(v > 0 for v in history.model_dump().values())

    def delete_preview(self, domain_id: int) -> LearningDomainDeletePreview:
        domain = self._require_live(domain_id)
        history, tracks, counts = self._plan(domain)
        return LearningDomainDeletePreview(
            learning_domain_id=domain.id,
            name=domain.name,
            outcome="tombstone" if self._has_history(history) else "delete",
            history=history,
            tracks_made_standalone=[t.name for t in tracks],
            **counts,
        )

    def delete(self, domain_id: int) -> LearningDomainDeleteResult:
        """Delete a Domain: a tombstone when it has history, gone when it has none.
        One transaction: either all of it happens or none of it does."""
        domain = self._require_live(domain_id)
        history, tracks, counts = self._plan(domain)
        name = domain.name
        tombstone = self._has_history(history)
        try:
            track_archived = sum(self._leave(t) for t in tracks)
            self.db.query(ContextPackPin).filter(ContextPackPin.learning_domain_id == domain.id).delete(
                synchronize_session=False
            )
            self.db.query(RoadmapAssociation).filter(RoadmapAssociation.learning_domain_id == domain.id).delete(
                synchronize_session=False
            )
            if tombstone:
                now = utc_now_naive()
                self.db.query(RoadmapEnrolment).filter(
                    RoadmapEnrolment.learning_domain_id == domain.id, RoadmapEnrolment.archived_at.is_(None)
                ).update({RoadmapEnrolment.archived_at: now}, synchronize_session=False)
                domain.deleted_at = now
            else:
                self.db.flush()
                self.db.delete(domain)
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise
        return LearningDomainDeleteResult(
            learning_domain_id=domain_id,
            name=name,
            outcome="tombstoned" if tombstone else "deleted",
            tracks_made_standalone=[t.name for t in tracks],
            pins_removed=counts["pins_removed"],
            associations_removed=counts["associations_removed"],
            enrolments_archived=counts["enrolments_archived"] if tombstone else 0,
            track_enrolments_archived=track_archived,
        )
