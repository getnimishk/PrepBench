# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

import enum
from datetime import datetime, UTC
from sqlalchemy import (
    CheckConstraint, Column, Integer, String, Text, Float, Boolean, Date, DateTime, Enum, JSON,
    ForeignKey, UniqueConstraint,
)
from sqlalchemy.orm import relationship
from app.core.database import Base


def _utc_now_naive():
    return datetime.now(UTC).replace(tzinfo=None)


class RoadmapTopicStatus(str, enum.Enum):
    NOT_STARTED = "not_started"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    # Not in the source spreadsheet's three states, but needed so material you
    # already know doesn't pin you below 100% forever. Skipped topics leave the
    # progress denominator entirely (see RoadmapService.build_progress).
    SKIPPED = "skipped"


class Roadmap(Base):
    """
    A curriculum definition: phases, topics, resources and guide sections.

    Progress is not here any more (Domains spec v1.0 §4, decision 3, M-3). A
    context (a Track, later a Domain) that is working through a roadmap has an
    enrolment, and its progress, schedule, demonstrations and reads hang off that
    enrolment, so two contexts can share one curriculum and still keep their own
    progress. Which contexts can use a roadmap is `roadmap_associations`.

    `subject_id`, `start_date`, `weekly_hours_budget` and `is_archived` are the
    pre-Domains ownership and schedule. They are kept, unread and unwritten, for
    one release (§4.1) and dropped in a later cleanup; the `domains_m3_v1` step
    moved what they held onto associations and enrolments.
    """

    __tablename__ = "roadmaps"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    title = Column(String(250), nullable=False)
    description = Column(Text, nullable=True)

    # Provenance for imported roadmaps, e.g. "Apache_Kafka_Mastery_Roadmap.xlsx".
    source_filename = Column(String(300), nullable=True)

    # LEGACY (Domains spec §4.1): kept, unread, for one release. Was: which
    # preparation this roadmap belongs to. Now `roadmap_associations`.
    #
    # Nullable, and existing roadmaps are deliberately left NULL rather than
    # matched to a subject by title words. Nothing in the old schema recorded
    # which preparation a roadmap served, so any backfill would be a guess of
    # exactly the kind that put another preparation's questions into a PSM I
    # mock (see Question.subject_id).
    #
    # An unassigned roadmap is shown in its own labelled group rather than
    # hidden: the learner imported it, and losing it from view would be worse
    # than saying plainly that it is not linked yet.
    subject_id = Column(
        Integer,
        ForeignKey("subjects.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    # LEGACY: the schedule is per enrolment now (decision 18).
    start_date = Column(Date, nullable=True)
    weekly_hours_budget = Column(Float, nullable=True)

    # LEGACY: "archived" is per context now (`roadmap_enrolments.archived_at`).
    is_archived = Column(Boolean, default=False, nullable=False, server_default="0")

    # The imported workbook's sheets in workbook order, as
    # [{"name", "kind": syllabus|tracker|resource, "resource_id"?}]. NULL for
    # roadmaps that never came from a multi-sheet workbook (and for those
    # imported before this column existed -- not backfilled, since the sheet
    # names were never recorded); the detail response derives a layout then.
    sheet_layout = Column(JSON, nullable=True)

    # Retired (§6.6): hidden from active views, read-only, everything it holds kept.
    # Restore clears it. A definition with work on it is retired, not deleted.
    retired_at = Column(DateTime, nullable=True)
    # Moves on with every shared edit to the definition: its title and description,
    # its phases, and its topics' shared fields (§6.5). A save based on an older
    # revision is refused (409), so two tabs can't overwrite each other silently.
    revision = Column(Integer, nullable=False, default=1, server_default="1")

    created_at = Column(DateTime, default=_utc_now_naive)
    updated_at = Column(DateTime, default=_utc_now_naive, onupdate=_utc_now_naive)

    phases = relationship(
        "RoadmapPhase",
        back_populates="roadmap",
        cascade="all, delete-orphan",
        order_by="RoadmapPhase.order_index",
    )
    topics = relationship(
        "RoadmapTopic",
        back_populates="roadmap",
        cascade="all, delete-orphan",
        order_by="RoadmapTopic.order_index",
    )
    resources = relationship(
        "RoadmapResource",
        back_populates="roadmap",
        cascade="all, delete-orphan",
        order_by="RoadmapResource.order_index",
    )


class RoadmapPhase(Base):
    __tablename__ = "roadmap_phases"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    roadmap_id = Column(Integer, ForeignKey("roadmaps.id", ondelete="CASCADE"), nullable=False, index=True)

    name = Column(String(250), nullable=False)
    order_index = Column(Integer, nullable=False, default=0)
    # Moves on when the phase is renamed or moved (§6.5).
    revision = Column(Integer, nullable=False, default=1, server_default="1")

    created_at = Column(DateTime, default=_utc_now_naive)

    roadmap = relationship("Roadmap", back_populates="phases")
    topics = relationship(
        "RoadmapTopic",
        back_populates="phase",
        cascade="all, delete-orphan",
        order_by="RoadmapTopic.order_index",
    )


class RoadmapTopic(Base):
    __tablename__ = "roadmap_topics"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)

    # roadmap_id is denormalised alongside phase_id: the dominant query is
    # "every topic in roadmap X" (progress math, schedule, table view), and
    # carrying it here avoids joining through phases every time. The service
    # layer is the only writer and always derives it from the parent phase, so
    # the two can't drift.
    roadmap_id = Column(Integer, ForeignKey("roadmaps.id", ondelete="CASCADE"), nullable=False, index=True)
    phase_id = Column(Integer, ForeignKey("roadmap_phases.id", ondelete="CASCADE"), nullable=False, index=True)

    order_index = Column(Integer, nullable=False, default=0)

    # Curriculum side -- from the syllabus.
    title = Column(String(300), nullable=False)
    learning_objective = Column(Text, nullable=True)
    success_criteria = Column(Text, nullable=True)
    estimated_hours = Column(Float, nullable=True)
    # Increments when `success_criteria` changes. A demonstration keeps the
    # criterion text and revision it was graded against (decision 14).
    criterion_revision = Column(Integer, nullable=False, default=1, server_default="1")
    # Moves on with every change to the topic's shared fields, retiring and
    # restoring included (§6.5).
    revision = Column(Integer, nullable=False, default=1, server_default="1")
    # Retired (§6.6): out of progress, schedules and "next topic"; its progress,
    # demonstrations and reads in every context are kept, read-only.
    retired_at = Column(DateTime, nullable=True)

    # LEGACY (§4.1): the five progress columns, kept unread for one release.
    # Progress is `topic_progress`, one row per (enrolment, topic).
    status = Column(
        Enum(RoadmapTopicStatus),
        nullable=False,
        default=RoadmapTopicStatus.NOT_STARTED,
        index=True,
    )
    progress_percentage = Column(Integer, nullable=False, default=0)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    evidence_notes = Column(Text, nullable=True)

    created_at = Column(DateTime, default=_utc_now_naive)
    updated_at = Column(DateTime, default=_utc_now_naive, onupdate=_utc_now_naive)

    roadmap = relationship("Roadmap", back_populates="topics")
    phase = relationship("RoadmapPhase", back_populates="topics")


class RoadmapResource(Base):
    """
    A free-form reference table attached to a roadmap -- a cheat sheet, not
    trackable work.

    The source workbook carries two of these ("CLI Command Reference",
    "Kafka Mental Model") alongside its syllabus. Without somewhere to put
    them, importing that file would silently discard half of it.
    """

    __tablename__ = "roadmap_resources"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    roadmap_id = Column(Integer, ForeignKey("roadmaps.id", ondelete="CASCADE"), nullable=False, index=True)

    title = Column(String(250), nullable=False)
    order_index = Column(Integer, nullable=False, default=0)

    columns = Column(JSON, default=list)  # list[str] header row
    rows = Column(JSON, default=list)     # list[list[str]] body rows

    # "reference" (material to read -- also listed in the Study Library) or
    # "plan" (a sheet with planning columns: hours, status, dates -- Roadmaps
    # only). Set by the importer from the header row and changeable by the
    # learner. Rows from before the column existed are "reference".
    purpose = Column(String(10), nullable=False, default="reference", server_default="reference")

    # NULL: a reference sheet, shared with every context using the roadmap. Set: a
    # plan sheet, whose hours, status and dates are one enrolment's (decision 18).
    # A trigger keeps the two in step with `purpose`. RESTRICT: deleting an
    # enrolment (a Track or roadmap delete) deletes its plan sheets explicitly first.
    enrolment_id = Column(
        Integer, ForeignKey("roadmap_enrolments.id", ondelete="RESTRICT"),
        nullable=True, index=True,
    )

    created_at = Column(DateTime, default=_utc_now_naive)

    roadmap = relationship("Roadmap", back_populates="resources")


class TopicDemonstration(Base):
    """One attempt to meet a topic's success criterion unprompted.

    The evidence a topic's completion rests on. Written *before* the learner sees
    the standard -- revealing it first turns retrieval into recognition -- and
    then self-graded against the success criterion.

    Append-only. Each row carries the spaced-recheck state as it stood *after*
    that attempt, so the newest row is the current state and no earlier row is
    ever rewritten. A history that can be edited is not evidence.

    Owned by an enrolment (Domains spec §4.3, §6.4): one context's demonstration
    is never another's. It keeps the criterion it was graded against
    (`criterion_text`, `criterion_revision`), copied at that moment and never read
    back from the topic, so editing the criterion later can't change what an old
    demonstration showed (decision 14).
    """

    __tablename__ = "topic_demonstrations"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)

    # RESTRICT: evidence is protected from cascades (§4.5). Deleting a topic or a
    # Track deletes its demonstrations explicitly, after a confirmation.
    enrolment_id = Column(
        Integer, ForeignKey("roadmap_enrolments.id", ondelete="RESTRICT"),
        nullable=False, index=True,
    )
    topic_id = Column(
        Integer, ForeignKey("roadmap_topics.id", ondelete="RESTRICT"),
        nullable=False, index=True,
    )

    response_text = Column(Text, nullable=False)

    # not_yet | partial | yes
    self_grade = Column(String(10), nullable=False)

    # The success criterion this attempt was graded against, as it read then.
    # Empty when the topic had none.
    criterion_text = Column(Text, nullable=False)
    criterion_revision = Column(Integer, nullable=False)

    # SM-2 state after this attempt.
    repetition = Column(Integer, nullable=False, default=0)
    interval_days = Column(Integer, nullable=False, default=1)
    ease_factor = Column(Float, nullable=False, default=2.5)
    next_recheck_at = Column(DateTime, nullable=False)

    created_at = Column(DateTime, nullable=False, default=_utc_now_naive)

    topic = relationship("RoadmapTopic")


class TopicGuideSection(Base):
    """One section of a topic's study guide.

    Drafted by the configured AI, or written by the learner, and always editable.
    `source` records who wrote the text so the page can say so honestly: content a
    model produced is labelled as such, and stays labelled once the learner has
    edited it, rather than passing as authoritative reference material.

    Reading a section is recorded because it is a real thing that happened, but
    it is deliberately not evidence of anything. A topic is still completed only
    by demonstrating it against its success criterion. Reads are per enrolment
    (`section_reads`); `read_at` here is LEGACY, kept unread for one release.

    `enrolment_id` NULL: the section belongs to the definition and every context
    sees it (course lessons, AI drafts, shared learner sections). Set: a section
    the learner wrote, private to the enrolment it was written in (Issue 2). A
    trigger refuses a private section that isn't the learner's own.
    """

    __tablename__ = "topic_guide_sections"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    topic_id = Column(
        Integer, ForeignKey("roadmap_topics.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    order_index = Column(Integer, nullable=False, default=0)

    # RESTRICT: deleting an enrolment (a Track delete) deletes its private
    # sections first, explicitly (§6.6).
    enrolment_id = Column(
        Integer, ForeignKey("roadmap_enrolments.id", ondelete="RESTRICT"),
        nullable=True, index=True,
    )

    title = Column(String(200), nullable=False)
    body = Column(Text, nullable=False)
    example = Column(Text, nullable=True)
    common_mistake = Column(Text, nullable=True)

    # A question to check understanding, and the answer to compare against after
    # the learner has written theirs.
    check_question = Column(Text, nullable=True)
    check_answer = Column(Text, nullable=True)

    # "ai" | "learner". Who wrote it originally; `edited_at` says whether the
    # learner has since changed it.
    source = Column(String(10), nullable=False, default="learner")
    # Which provider and model produced an AI draft, for provenance.
    generated_by = Column(String(200), nullable=True)
    edited_at = Column(DateTime, nullable=True)

    read_at = Column(DateTime, nullable=True)  # LEGACY: see section_reads

    # Moves on with every change to the text, and when the section is shared (§6.5).
    revision = Column(Integer, nullable=False, default=1, server_default="1")

    created_at = Column(DateTime, nullable=False, default=_utc_now_naive)
    updated_at = Column(DateTime, nullable=False, default=_utc_now_naive, onupdate=_utc_now_naive)


# ---- Domains, M-3 (docs/product/domains-architecture-spec-v1.md §4.2) ------------------------
#
# Each context-owned table carries `subject_id` and `learning_domain_id`, real foreign
# keys, exactly one set (CHECK). Uniqueness is one constraint per side, because SQLite
# NULLs never collide.


class RoadmapAssociation(Base):
    """A roadmap is available in a context (decision 16). Not content: deleting the
    context or the roadmap removes the association, never anything else."""

    __tablename__ = "roadmap_associations"
    __table_args__ = (
        CheckConstraint(
            "(subject_id IS NULL) <> (learning_domain_id IS NULL)",
            name="ck_roadmap_associations_one_context",
        ),
        UniqueConstraint("roadmap_id", "subject_id", name="uq_roadmap_associations_subject"),
        UniqueConstraint("roadmap_id", "learning_domain_id", name="uq_roadmap_associations_domain"),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    roadmap_id = Column(Integer, ForeignKey("roadmaps.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=True, index=True)
    learning_domain_id = Column(
        Integer, ForeignKey("learning_domains.id", ondelete="CASCADE"), nullable=True, index=True,
    )
    created_at = Column(DateTime, nullable=False, default=_utc_now_naive)


class RoadmapEnrolment(Base):
    """One context working through one roadmap: its progress, schedule and reads.

    One per (roadmap, context). `archived_at` NULL is active; deactivating,
    unassociating and tombstoning set it, Start here clears it (decision 17).

    Every foreign key is RESTRICT. A roadmap with progress is retired, not
    deleted (decision 13). Deleting a Track deletes its enrolments explicitly, in
    the service, after the typed confirmation (decision 22); RESTRICT is the
    safety net that makes a delete skipping the service fail instead of losing
    progress silently.
    """

    __tablename__ = "roadmap_enrolments"
    __table_args__ = (
        CheckConstraint(
            "(subject_id IS NULL) <> (learning_domain_id IS NULL)",
            name="ck_roadmap_enrolments_one_context",
        ),
        UniqueConstraint("roadmap_id", "subject_id", name="uq_roadmap_enrolments_subject"),
        UniqueConstraint("roadmap_id", "learning_domain_id", name="uq_roadmap_enrolments_domain"),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    roadmap_id = Column(Integer, ForeignKey("roadmaps.id", ondelete="RESTRICT"), nullable=False, index=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="RESTRICT"), nullable=True, index=True)
    learning_domain_id = Column(
        Integer, ForeignKey("learning_domains.id", ondelete="RESTRICT"), nullable=True, index=True,
    )
    archived_at = Column(DateTime, nullable=True)
    # The schedule, per context (decision 18). Both required before a schedule
    # can be projected; when either is missing the schedule says why instead of
    # inventing an anchor date or a study pace.
    start_date = Column(Date, nullable=True)
    weekly_hours_budget = Column(Float, nullable=True)
    created_at = Column(DateTime, nullable=False, default=_utc_now_naive)
    updated_at = Column(DateTime, nullable=False, default=_utc_now_naive, onupdate=_utc_now_naive)


class TopicProgress(Base):
    """An enrolment's progress on one topic. A missing row means not started, 0%.

    Kept coherent by RoadmapService._reconcile_topic_state on every write, as the
    topic's own columns were. Rows are created on the first write; two first
    writes end as one row (the IntegrityError pattern).
    """

    __tablename__ = "topic_progress"
    __table_args__ = (
        UniqueConstraint("enrolment_id", "topic_id", name="uq_topic_progress_enrolment_topic"),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    enrolment_id = Column(
        Integer, ForeignKey("roadmap_enrolments.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    # RESTRICT: retired topics keep their rows (§0.2); deleting a topic deletes
    # its progress explicitly first.
    topic_id = Column(Integer, ForeignKey("roadmap_topics.id", ondelete="RESTRICT"), nullable=False, index=True)
    status = Column(
        Enum(RoadmapTopicStatus), nullable=False, default=RoadmapTopicStatus.NOT_STARTED,
    )
    progress_percentage = Column(Integer, nullable=False, default=0)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    evidence_notes = Column(Text, nullable=True)
    updated_at = Column(DateTime, nullable=False, default=_utc_now_naive, onupdate=_utc_now_naive)


class SectionRead(Base):
    """An enrolment read a guide section. Activity, never evidence. Undo deletes it."""

    __tablename__ = "section_reads"
    __table_args__ = (
        UniqueConstraint("enrolment_id", "section_id", name="uq_section_reads_enrolment_section"),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    enrolment_id = Column(
        Integer, ForeignKey("roadmap_enrolments.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    section_id = Column(
        Integer, ForeignKey("topic_guide_sections.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    read_at = Column(DateTime, nullable=False, default=_utc_now_naive)


class CurriculumChange(Base):
    """One shared edit to a roadmap definition, and the context it was made from
    (Domains spec §4.2, §0.5). PrepBench has no accounts, so the log records the
    context, never a user. Both context columns NULL: edited with no preparation
    chosen.

    `roadmap_id` is RESTRICT: the log goes only with its definition, deleted
    explicitly by a hard delete. The topic, section and phase it names are SET NULL,
    so a deleted topic's history stays with the definition (§4.4).
    """

    __tablename__ = "curriculum_changes"
    __table_args__ = (
        CheckConstraint(
            "subject_id IS NULL OR learning_domain_id IS NULL",
            name="ck_curriculum_changes_at_most_one_context",
        ),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    roadmap_id = Column(Integer, ForeignKey("roadmaps.id", ondelete="RESTRICT"), nullable=False, index=True)
    topic_id = Column(Integer, ForeignKey("roadmap_topics.id", ondelete="SET NULL"), nullable=True, index=True)
    section_id = Column(
        Integer, ForeignKey("topic_guide_sections.id", ondelete="SET NULL"), nullable=True, index=True,
    )
    phase_id = Column(Integer, ForeignKey("roadmap_phases.id", ondelete="SET NULL"), nullable=True, index=True)
    # e.g. success_criteria, title, body, retired, restored, shared, added, deleted
    field = Column(String(50), nullable=False)
    old_value = Column(Text, nullable=True)
    new_value = Column(Text, nullable=True)
    # The revision of what changed (the topic, section, phase or roadmap) after it.
    revision_after = Column(Integer, nullable=True)
    subject_id = Column(Integer, ForeignKey("subjects.id", ondelete="SET NULL"), nullable=True, index=True)
    learning_domain_id = Column(
        Integer, ForeignKey("learning_domains.id", ondelete="SET NULL"), nullable=True, index=True,
    )
    changed_at = Column(DateTime, nullable=False, default=_utc_now_naive)


def _attach_section_trigger() -> None:
    from app.core.context_triggers import attach_statements, plan_sheet_triggers, private_section_triggers

    attach_statements(TopicGuideSection.__table__, private_section_triggers())
    attach_statements(RoadmapResource.__table__, plan_sheet_triggers())


_attach_section_trigger()
