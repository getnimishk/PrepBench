# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Creating, editing and deleting preparations.

Preparations were seed-only until now: `seed_subjects.py` put three in and there
was no way to add a fourth. The prototype puts "+ Add preparation" in the picker
on every screen, so this is the gap that blocked it.

Three rules live here rather than in the schema, because each needs the database
to answer:

  * a certification string may be claimed by only one preparation
  * a new preparation adopts the unowned questions that already carry its
    certification string
  * deleting destroys questions and evidence; archiving destroys nothing
"""
import hashlib
import json
import re
from typing import Optional, Tuple

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import (
    ConflictException,
    InvalidExamStateException,
    ResourceNotFoundException,
)
from app.core.logging_config import logger
from app.models.exam_session import ExamSession
from app.models.exam_sitting import ExamSitting
from app.models.interview_question import InterviewQuestion
from app.models.learning_attempt import LearningAttempt
from app.models.role import RoleRequirement
from app.models.chapter_read import ChapterRead
from app.models.context_pack_pin import ContextPackPin
from app.models.question import Question
from app.models.roadmap import (
    RoadmapEnrolment, RoadmapResource, RoadmapTopicStatus, SectionRead, TopicDemonstration, TopicGuideSection, TopicProgress,
)
from app.models.subject import Subject
from app.repositories.subject_repository import SubjectRepository
from app.schemas.subject import (
    SubjectCreate,
    SubjectCreateResult,
    SubjectDeleteCounts,
    SubjectDeletePreview,
    SubjectDeleteResult,
    SubjectUpdate,
)


def slugify(name: str) -> str:
    """A URL-safe stem for a preparation name.

    Falls back to "preparation" rather than an empty string: a name of only
    punctuation is unusual but not invalid, and an empty slug would collide with
    the next one and violate a unique constraint a long way from the cause.
    """
    stem = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    return (stem or "preparation")[:70]


class SubjectService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = SubjectRepository(db)

    # ---- create ---------------------------------------------------------

    def create(self, req: SubjectCreate) -> Tuple[Subject, SubjectCreateResult]:
        name_taken = ConflictException(
            f"A preparation called {req.name!r} already exists. Names are how "
            "preparations are told apart in the picker, so they have to be "
            "distinct."
        )
        if self.repo.get_by_name(req.name):
            raise name_taken
        self._refuse_a_domains_name(req.name)

        certification = (req.certification or "").strip() or None
        if certification:
            self._refuse_a_claimed_certification(certification)

        def insert() -> Subject:
            return self.repo.create(
                name=req.name.strip(),
                slug=self._unique_slug(req.name),
                kind=req.kind,
                description=(req.description or None),
                certification=certification,
                pass_mark=req.pass_mark,
                exam_question_count=req.exam_question_count,
                exam_minutes=req.exam_minutes,
                target_exam_date=req.target_exam_date,
                display_order=req.display_order,
            )

        # Two creates arriving together both pass the checks above, and the
        # unique name or slug stops the second -- which was a 500. The same
        # name is the same answer the check gives; a slug taken by a different
        # name in the meantime only needs deriving again.
        try:
            subject = insert()
        except IntegrityError:
            self.db.rollback()
            if self.repo.get_by_name(req.name):
                raise name_taken
            # A Domain created with this name in the meantime (the name triggers).
            self._refuse_a_domains_name(req.name)
            subject = insert()

        adopted = self._adopt_unowned_questions(subject)

        return subject, SubjectCreateResult(
            subject_id=subject.id, slug=subject.slug, questions_adopted=adopted
        )

    def _unique_slug(self, name: str) -> str:
        """Derived from the name, de-duplicated with a numeric suffix.

        Derived once, on create, and never regenerated when the name changes --
        see SubjectUpdate. The name is the label; the slug is the identity.
        """
        base = slugify(name)
        taken = self.repo.slugs_starting_with(base)
        if base not in taken:
            return base
        n = 2
        while f"{base}-{n}" in taken:
            n += 1
        return f"{base}-{n}"

    def _refuse_a_claimed_certification(
        self, certification: str, exclude_id: Optional[int] = None
    ) -> None:
        """One certification string, one preparation.

        Not a database constraint: adding UNIQUE to an existing SQLite column
        means rebuilding the table, which this project's forward-only migration
        strategy does not do. So the ambiguous state is made unreachable here
        instead.

        Why it has to be unreachable at all: question ownership is resolved by
        exact certification match, and with two claimants
        QuestionRepository.resolve_subject_id refuses to attribute anything while
        the Phase 2 backfill skips those rows. Both are correct -- choosing would
        be a coin toss decided by insertion order -- but the learner just sees
        questions that belong to nothing. Better to refuse the second claim than
        to keep explaining the consequence.
        """
        holder = self.repo.get_by_certification(certification, exclude_id=exclude_id)
        if holder is not None:
            raise ConflictException(
                f"{holder.name!r} already uses the certification "
                f"{certification!r}. Two preparations sharing one certification "
                "means a question carrying it cannot be attributed to either, so "
                "its questions would belong to neither. Use a distinct "
                "certification name."
            )

    def _adopt_unowned_questions(self, subject: Subject) -> int:
        """Bind questions that already carry this certification and have no owner.

        The case that makes creating a preparation useful rather than ceremonial:
        the learner imported a bank first and is adding the preparation it belongs
        to second. Without this the new preparation is empty and the bank is
        invisible to it.

        Two limits, both deliberate. Exact equality, never a token match -- the
        token match is what put a Databricks question in a PSM I mock. And only
        `subject_id IS NULL`, so this can never take a question that another
        preparation already owns.
        """
        if not subject.certification:
            return 0

        adopted = (
            self.db.query(Question)
            .filter(
                Question.subject_id.is_(None),
                Question.certification == subject.certification,
            )
            .update({Question.subject_id: subject.id}, synchronize_session=False)
        )
        self.db.commit()
        if adopted:
            logger.info(
                f"Preparation {subject.name!r} adopted {adopted} existing "
                f"question(s) already carrying {subject.certification!r}."
            )
        return adopted

    # ---- update ---------------------------------------------------------

    def _refuse_a_domains_name(self, name: str) -> None:
        """A Track can't take a live Domain's name, so the picker never shows two
        identical entries (Domains spec §4.2)."""
        from app.services.learning_domain_service import live_domain_named

        domain = live_domain_named(self.db, name)
        if domain is not None:
            raise ConflictException(
                f"A Domain is already called {domain.name!r}. A preparation needs a name of its own, "
                "so the picker never shows two of the same."
            )

    def update(self, subject_id: int, req: SubjectUpdate) -> Subject:
        subject = self._require(subject_id)
        changes = req.model_dump(exclude_unset=True)

        new_name = changes.get("name")
        if new_name and new_name.strip() != subject.name:
            clash = self.repo.get_by_name(new_name.strip())
            if clash is not None and clash.id != subject.id:
                raise ConflictException(
                    f"A preparation called {new_name.strip()!r} already exists."
                )
            self._refuse_a_domains_name(new_name)
            changes["name"] = new_name.strip()

        if "certification" in changes:
            certification = (changes["certification"] or "").strip() or None
            if certification:
                self._refuse_a_claimed_certification(certification, exclude_id=subject.id)
            changes["certification"] = certification

        # A skill must not acquire an exam profile through the back door. The
        # create schema validates the pair as a set; an update arrives one field
        # at a time, so the check has to look at the stored kind.
        if subject.kind.value == "skill":
            offered = [
                label
                for label, field in (
                    ("pass mark", "pass_mark"),
                    ("question count", "exam_question_count"),
                    ("time limit", "exam_minutes"),
                )
                if changes.get(field) is not None
            ]
            if offered:
                raise InvalidExamStateException(
                    f"{subject.name!r} is a skill, so it has no exam to measure "
                    f"against and cannot carry {', '.join(offered)}."
                )

        for field, value in changes.items():
            setattr(subject, field, value)
        try:
            return self.repo.save(subject)
        except IntegrityError:
            # A name taken in the meantime: by a preparation (its unique index) or a
            # Domain (the name triggers). The check's answer, not a 500.
            self.db.rollback()
            if "name" in changes:
                clash = self.repo.get_by_name(changes["name"])
                if clash is not None and clash.id != subject_id:
                    raise ConflictException(f"A preparation called {changes['name']!r} already exists.")
                self._refuse_a_domains_name(changes["name"])
            raise

    # ---- delete ---------------------------------------------------------

    def _enrolment_ids(self, subject: Subject) -> list:
        return [
            eid for (eid,) in self.db.query(RoadmapEnrolment.id).filter(RoadmapEnrolment.subject_id == subject.id)
        ]

    def _delete_counts(self, subject: Subject) -> SubjectDeleteCounts:
        """What deleting this Track would remove and unlink, counted now (decision 22)."""
        enrolments = self._enrolment_ids(subject)

        def on_enrolments(model, *criteria) -> int:
            if not enrolments:
                return 0
            return self.db.query(model).filter(model.enrolment_id.in_(enrolments), *criteria).count()

        return SubjectDeleteCounts(
            questions=self.db.query(Question).filter(Question.subject_id == subject.id).count(),
            exam_sessions=self.db.query(ExamSession).filter(ExamSession.subject_id == subject.id).count(),
            enrolments_active=self.db.query(RoadmapEnrolment).filter(
                RoadmapEnrolment.subject_id == subject.id, RoadmapEnrolment.archived_at.is_(None)
            ).count(),
            enrolments_archived=self.db.query(RoadmapEnrolment).filter(
                RoadmapEnrolment.subject_id == subject.id, RoadmapEnrolment.archived_at.isnot(None)
            ).count(),
            topics_in_progress=on_enrolments(TopicProgress, TopicProgress.status == RoadmapTopicStatus.IN_PROGRESS),
            topics_completed=on_enrolments(TopicProgress, TopicProgress.status == RoadmapTopicStatus.COMPLETED),
            demonstrations=on_enrolments(TopicDemonstration),
            section_reads=on_enrolments(SectionRead),
            private_sections=on_enrolments(TopicGuideSection),
            plan_sheets=on_enrolments(RoadmapResource),
            chapter_reads=self.db.query(ChapterRead).filter(ChapterRead.subject_id == subject.id).count(),
            pins=self.db.query(ContextPackPin).filter(ContextPackPin.subject_id == subject.id).count(),
            exam_sittings=self.db.query(ExamSitting).filter(ExamSitting.subject_id == subject.id).count(),
            learning_attempts_unlinked=self.db.query(LearningAttempt).filter(
                LearningAttempt.subject_id == subject.id
            ).count(),
            interview_questions_unlinked=self.db.query(InterviewQuestion).filter(
                InterviewQuestion.subject_id == subject.id
            ).count(),
        )

    @staticmethod
    def _preview_token(subject_id: int, counts: SubjectDeleteCounts) -> str:
        """A hash of the counts: the delete goes ahead only if nothing changed since
        the learner read them."""
        payload = json.dumps({"subject_id": subject_id, **counts.model_dump()}, sort_keys=True)
        return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:32]

    def delete_preview(self, subject_id: int) -> SubjectDeletePreview:
        """The counts the typed-name confirmation lists, and the token that pins them."""
        subject = self._require(subject_id)
        counts = self._delete_counts(subject)
        return SubjectDeletePreview(
            **counts.model_dump(),
            subject_id=subject.id,
            subject_name=subject.name,
            preview_token=self._preview_token(subject.id, counts),
        )

    def delete(self, subject_id: int, confirm_name: str, preview_token: str) -> SubjectDeleteResult:
        """Destroy a preparation, its questions and its evidence.

        Irreversible, so the name must be typed exactly -- as the prototype's danger
        zone specifies -- and the counts the learner was shown must still hold
        (`preview_token`). Archiving is the reversible option and keeps everything.

        The cascade is explicit rather than left to `ondelete`, and in one
        transaction, in this order (Domains spec §6.6, decision 22):
          1. its questions and mocks;
          2. its private sections, plan sheets, demonstrations, then its roadmap enrolments,
             active and archived (their progress and reads go with them) --
             `roadmap_enrolments.subject_id` is RESTRICT, so a delete that skipped
             this would fail rather than lose progress silently;
          3. its learning attempts, role requirements and Say-it answers unlinked;
          4. the preparation (its pins, chapter reads, roadmap associations and exam sittings go
             with it; the sittings only by the database's cascade, which their delete trigger allows).
        Roadmap definitions, shared sections and reference sheets are never
        deleted, and other contexts' enrolments are untouched.
        """
        subject = self._require(subject_id)

        if confirm_name.strip() != subject.name:
            raise InvalidExamStateException(
                "The name did not match, so nothing was deleted. Type "
                f"{subject.name!r} exactly to confirm."
            )

        counts = self._delete_counts(subject)
        if preview_token != self._preview_token(subject.id, counts):
            raise ConflictException(
                f"What deleting {subject.name!r} would remove changed after the list was shown, so "
                "nothing was deleted. Check the new list and confirm again."
            )

        name = subject.name
        try:
            # Questions first: their options, exam answers and spaced-repetition
            # rows come with them through relationship cascades, and review_checks
            # hang off the answers.
            for question in self.db.query(Question).filter(Question.subject_id == subject.id).all():
                self.db.delete(question)
            for session in self.db.query(ExamSession).filter(ExamSession.subject_id == subject.id).all():
                self.db.delete(session)

            enrolments = self._enrolment_ids(subject)
            if enrolments:
                for model in (TopicGuideSection, RoadmapResource):
                    self.db.query(model).filter(model.enrolment_id.in_(enrolments)).delete(
                        synchronize_session=False
                    )
                self.db.query(TopicDemonstration).filter(TopicDemonstration.enrolment_id.in_(enrolments)).delete(
                    synchronize_session=False
                )
                # topic_progress and section_reads go with their enrolment (CASCADE).
                self.db.query(RoadmapEnrolment).filter(RoadmapEnrolment.id.in_(enrolments)).delete(
                    synchronize_session=False
                )

            self.db.query(LearningAttempt).filter(LearningAttempt.subject_id == subject.id).update(
                {LearningAttempt.subject_id: None}, synchronize_session=False
            )
            # A role's requirement linked to this Skill becomes a gap again; the
            # role and the requirement stay.
            role_requirements_unlinked = (
                self.db.query(RoleRequirement)
                .filter(RoleRequirement.subject_id == subject.id)
                .update({RoleRequirement.subject_id: None}, synchronize_session=False)
            )
            # Interview questions saved from this preparation's scenarios stay in
            # the learner's library; only the link goes.
            self.db.query(InterviewQuestion).filter(InterviewQuestion.subject_id == subject.id).update(
                {InterviewQuestion.subject_id: None}, synchronize_session=False
            )

            self.db.flush()
            self.db.delete(subject)
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise

        logger.info(
            f"Deleted preparation {name!r}: {counts.questions} question(s), {counts.exam_sessions} exam "
            f"session(s), {counts.enrolments_active + counts.enrolments_archived} roadmap enrolment(s) with "
            f"{counts.demonstrations} demonstration(s) and {counts.private_sections} private section(s), "
            f"{counts.pins} pin(s). Unlinked {counts.learning_attempts_unlinked} learning attempt(s), "
            f"{counts.interview_questions_unlinked} interview question(s) and "
            f"{role_requirements_unlinked} role requirement(s)."
        )

        return SubjectDeleteResult(
            **counts.model_dump(),
            deleted_subject_id=subject_id,
            deleted_subject_name=name,
        )

    def _require(self, subject_id: int) -> Subject:
        subject = self.repo.get_by_id(subject_id)
        if subject is None:
            raise ResourceNotFoundException("Subject", subject_id)
        return subject
