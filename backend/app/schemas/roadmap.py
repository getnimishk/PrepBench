# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

from typing import List, Literal, Optional
from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.roadmap import RoadmapTopicStatus


# ---------------------------------------------------------------- topics

class RoadmapTopicBase(BaseModel):
    title: str
    learning_objective: Optional[str] = None
    success_criteria: Optional[str] = None
    estimated_hours: Optional[float] = Field(default=None, ge=0)


class RoadmapTopicCreate(RoadmapTopicBase):
    phase_id: int
    order_index: Optional[int] = None


class RoadmapTopicUpdate(BaseModel):
    """
    PATCH payload for the topic's shared, curriculum fields -- what every context
    using the roadmap sees. Progress is per enrolment: TopicProgressUpdate.

    Every field optional, and the service applies it with
    `model_dump(exclude_unset=True)` so that omitting a field leaves it alone
    while explicitly sending null clears it. An unknown field (progress sent
    here, as the route took before Domains phase B) is refused, never ignored.
    """

    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = None
    learning_objective: Optional[str] = None
    success_criteria: Optional[str] = None
    estimated_hours: Optional[float] = Field(default=None, ge=0)
    phase_id: Optional[int] = None
    order_index: Optional[int] = None
    # The revision this edit is based on, as the screen read it. A stale one is a
    # 409 that changes nothing (Domains spec §6.5).
    revision: int = Field(ge=1)


class TopicProgressUpdate(BaseModel):
    """PATCH payload for one enrolment's progress on a topic (Domains spec §6.4).

    Applied with `exclude_unset`, so omitting a field leaves it alone and an
    explicit null clears it -- the UI needs to be able to clear evidence_notes.
    """

    model_config = ConfigDict(extra="forbid")

    status: Optional[RoadmapTopicStatus] = None
    progress_percentage: Optional[int] = Field(default=None, ge=0, le=100)
    evidence_notes: Optional[str] = None


class MappedGuideChapter(BaseModel):
    """A chapter from a built-in content pack that covers this roadmap topic."""

    pack_id: str
    pack_title: str
    chapter_id: str
    chapter_number: int
    chapter_title: str
    chapter_summary: Optional[str] = None
    topic_number: Optional[int] = None
    topic_title: Optional[str] = None
    coverage: Optional[str] = "Full"
    relevant_sections: Optional[str] = None
    learning_evidence: Optional[str] = None


class RoadmapTopicResponse(RoadmapTopicBase):
    """A topic, with the progress of the context that asked: its enrolment's, or
    "not started" when it has none. Progress is never read from another context."""

    id: int
    roadmap_id: int
    phase_id: int
    order_index: int
    criterion_revision: int = 1
    revision: int = 1
    # Retired (§6.6): out of progress, schedules and "next topic", read-only, kept.
    retired_at: Optional[datetime] = None
    status: RoadmapTopicStatus
    progress_percentage: int
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    evidence_notes: Optional[str] = None
    mapped_chapters: List[MappedGuideChapter] = []

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------- phases

class RoadmapPhaseCreate(BaseModel):
    name: str
    order_index: Optional[int] = None


class RoadmapPhaseUpdate(BaseModel):
    name: Optional[str] = None
    order_index: Optional[int] = None
    # The revision this edit is based on, as the screen read it. A stale one is a
    # 409 that changes nothing (Domains spec §6.5).
    revision: int = Field(ge=1)


class RoadmapPhaseResponse(BaseModel):
    id: int
    roadmap_id: int
    name: str
    order_index: int
    revision: int = 1
    topics: List[RoadmapTopicResponse] = []

    model_config = ConfigDict(from_attributes=True)


# ------------------------------------------------------------- resources

# reference: material to read, also listed in the Study Library.
# plan: a sheet with planning columns (hours, status, dates); Roadmaps only.
ResourcePurpose = Literal["reference", "plan"]


class RoadmapResourceCreate(BaseModel):
    title: str
    columns: List[str] = []
    rows: List[List[str]] = []
    order_index: Optional[int] = None


class RoadmapResourceUpdate(BaseModel):
    purpose: ResourcePurpose


class RoadmapResourceResponse(BaseModel):
    id: int
    roadmap_id: int
    title: str
    order_index: int
    purpose: ResourcePurpose = "reference"
    # Set on a plan sheet: the enrolment whose plan it is. NULL on a reference sheet.
    enrolment_id: Optional[int] = None
    columns: List[str] = []
    rows: List[List[str]] = []

    model_config = ConfigDict(from_attributes=True)


class ReferenceSheetResponse(BaseModel):
    """One reference sheet, as the Study Library lists it: no rows, just where it lives."""

    resource_id: int
    name: str
    roadmap_id: int
    roadmap_title: str


# -------------------------------------------------------------- progress

class RoadmapProgress(BaseModel):
    total_topics: int
    not_started_count: int
    in_progress_count: int
    completed_count: int
    skipped_count: int

    # Null, never 0, when there is nothing to measure. A roadmap with no
    # topics is not "0% complete" -- that is a claim about progress it has no
    # basis to make, the same class of error as showing a fabricated score for
    # an ungraded attempt.
    completion_percentage: Optional[float] = None

    # Null unless *every* non-skipped topic carries an estimate. Averaging over
    # only the subset that happens to have hours yields a confidently wrong
    # number, so this is all-or-nothing on purpose.
    hours_percentage: Optional[float] = None
    total_estimated_hours: Optional[float] = None
    completed_estimated_hours: Optional[float] = None


# -------------------------------------------------------------- roadmaps

class RoadmapCreate(BaseModel):
    title: str
    description: Optional[str] = None
    # A schedule belongs to a context (decision 18), so these need `subject_id`.
    start_date: Optional[date] = None
    weekly_hours_budget: Optional[float] = Field(default=None, gt=0)
    # The preparation it is created in: the roadmap is associated with it and
    # started there. Omitted: a definition with no association.
    subject_id: Optional[int] = None
    # Or the Domain it is created in (Domains spec §6.3), never both.
    learning_domain_id: Optional[int] = None


class RoadmapUpdate(BaseModel):
    """The definition's shared fields. Availability is associations, the schedule
    and "archived" are the context's enrolment (Domains spec §6.3, §7), so those
    fields are refused here rather than ignored."""

    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = None
    description: Optional[str] = None
    # The revision this edit is based on, as the screen read it. A stale one is a
    # 409 that changes nothing (Domains spec §6.5).
    revision: int = Field(ge=1)


class RoadmapPlanDates(BaseModel):
    """An enrolment's schedule: when this context starts and its weekly budget."""

    start_date: Optional[date] = None
    weekly_hours_budget: Optional[float] = Field(default=None, gt=0, le=168)


# What a roadmap is to the context that asked (Domains spec §6.3):
#   active        it has an enrolment that isn't archived
#   available     associated with it, not started there
#   inherited     associated with its Domain, not started there
#   archived      its enrolment is archived
#   unassociated  associated with no context at all
RoadmapStatusHere = Literal["active", "available", "inherited", "archived", "unassociated"]


class RoadmapEnrolmentResponse(BaseModel):
    id: int
    roadmap_id: int
    subject_id: Optional[int] = None
    learning_domain_id: Optional[int] = None
    archived_at: Optional[datetime] = None
    start_date: Optional[date] = None
    weekly_hours_budget: Optional[float] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RoadmapAssociationResponse(BaseModel):
    id: int
    roadmap_id: int
    subject_id: Optional[int] = None
    learning_domain_id: Optional[int] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RoadmapPlanPhase(BaseModel):
    """One phase as the plan editor leaves it. Its position in the list is its order."""

    # None for a phase added in the editor.
    id: Optional[int] = None
    name: str = Field(min_length=1, max_length=250)

    @field_validator("name")
    @classmethod
    def _name_is_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("A phase needs a name.")
        return value


class RoadmapPlanRemoval(BaseModel):
    id: int
    # Where the removed phase's topics go: a position in `phases`. Required when
    # the phase holds topics. Removing a phase never deletes topics -- their
    # status, notes and demonstrations are evidence, and the plan editor is not
    # where evidence is thrown away.
    move_topics_to: Optional[int] = Field(default=None, ge=0)


class RoadmapPlanUpdate(BaseModel):
    """The whole plan, saved at once or not at all.

    Every existing phase must be accounted for, either in `phases` or in
    `removed_phases`. One that is in neither means the roadmap changed after the
    editor read it, and the save is refused rather than guessing what to do.
    """

    title: str = Field(min_length=1, max_length=250)
    # The schedule is the enrolment's (decision 18): saved on `enrolment_id`, in the
    # same transaction as the plan. Without an enrolment both must be empty.
    enrolment_id: Optional[int] = None
    start_date: Optional[date] = None
    # A week has 168 hours; anything above that is a typo, not a plan.
    weekly_hours_budget: Optional[float] = Field(default=None, gt=0, le=168)
    phases: List[RoadmapPlanPhase] = Field(default_factory=list, max_length=500)
    removed_phases: List[RoadmapPlanRemoval] = Field(default_factory=list, max_length=500)
    # The roadmap's revision when the editor opened it (§6.5).
    revision: int = Field(ge=1)

    @field_validator("title")
    @classmethod
    def _title_is_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("A roadmap needs a title.")
        return value


class RoadmapSummaryResponse(BaseModel):
    id: int
    title: str
    description: Optional[str] = None
    source_filename: Optional[str] = None
    # What the roadmap is to the context that asked; None when none was named.
    status_here: Optional[RoadmapStatusHere] = None
    # The asking context's enrolment, active or archived; None when it has none.
    enrolment_id: Optional[int] = None
    # The Tracks it is associated with. Empty means associated with no context:
    # the list shows it as not linked rather than hiding it.
    associated_subject_ids: List[int] = []
    # The asking context's schedule (its enrolment's); None without one.
    start_date: Optional[date] = None
    weekly_hours_budget: Optional[float] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    # The plan's shape at a glance, for the list: the prototype's roadmap card
    # reads "10 phases · 45 topics · 134h".
    phase_count: int = 0
    progress: RoadmapProgress
    # Moves on with every shared edit to the definition (§6.5).
    revision: int = 1
    # Retired (§6.6): hidden from active lists, read-only, everything kept.
    retired_at: Optional[datetime] = None
    linked_pack_id: Optional[str] = None
    linked_pack_title: Optional[str] = None
    # The version the preparation pins: the one its chapters and scenarios are read from.
    linked_pack_version: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


class RoadmapSheet(BaseModel):
    """One tab of the roadmap page: a sheet of the imported workbook."""

    name: str
    kind: Literal["syllabus", "tracker", "resource"]
    # Set for kind == "resource": which RoadmapResource this sheet is.
    resource_id: Optional[int] = None


class RoadmapDetailResponse(RoadmapSummaryResponse):
    phases: List[RoadmapPhaseResponse] = []
    # Reference sheets, and the asking context's own plan sheets -- never another's.
    resources: List[RoadmapResourceResponse] = []
    sheets: List[RoadmapSheet] = []
    # The contexts using this definition: associated with it, inheriting it from a
    # Domain, or working through it. Two or more, and a shared edit is confirmed
    # first, naming them (§6.5).
    used_by: List[str] = []


class CurriculumContextLosses(BaseModel):
    """One context's work that a hard delete would remove (§6.6)."""

    context_name: str
    subject_id: Optional[int] = None
    learning_domain_id: Optional[int] = None
    topics_in_progress: int = 0
    topics_completed: int = 0
    # Any other saved progress row: a topic marked skipped, or notes on one not started.
    topics_skipped_or_noted: int = 0
    demonstrations: int = 0
    section_reads: int = 0
    private_sections: int = 0
    plan_sheets: int = 0


class CurriculumDeletePreview(BaseModel):
    """What deleting a roadmap, phase or topic would remove in each context.

    No work anywhere: the delete goes ahead after a plain confirmation. Work
    somewhere: the screen offers Retire, which keeps everything; deleting anyway
    needs `name` typed exactly (§6.6)."""

    kind: Literal["roadmap", "phase", "topic"]
    id: int
    name: str
    has_work: bool
    contexts: List[CurriculumContextLosses] = []


# -------------------------------------------------------------- schedule

class RoadmapScheduleItem(BaseModel):
    topic_id: int
    phase_id: int
    phase_name: str
    title: str
    status: RoadmapTopicStatus
    estimated_hours: Optional[float] = None

    # "actual"        -- completed, using its real started/completed dates
    # "projected"     -- forecast from remaining hours against the weekly budget
    # "unschedulable" -- no estimated_hours, so it gets no bar rather than an
    #                    invented duration
    schedule_status: Literal["actual", "projected", "unschedulable", "skipped"]  # RoadmapService.build_schedule's four
    start: Optional[date] = None
    end: Optional[date] = None


class RoadmapPhaseScheduleItem(BaseModel):
    phase_id: int
    phase_name: str
    start: Optional[date] = None
    end: Optional[date] = None
    schedule_status: Literal["actual", "projected", "unschedulable", "skipped"]  # RoadmapService.build_schedule's four


class RoadmapSchedule(BaseModel):
    schedule_available: bool
    # The only reasons RoadmapService.build_schedule gives.
    reason: Optional[Literal["no_topics", "no_start_date", "no_weekly_budget", "no_time_estimates"]] = None
    start_date: Optional[date] = None
    weekly_hours_budget: Optional[float] = None
    projected_end_date: Optional[date] = None
    # Estimated hours still to do: topics neither completed nor skipped, less the
    # progress already made on each. None when no topic has an estimate. Reported
    # even when no schedule can be projected, because it is what a budget divides.
    remaining_estimated_hours: Optional[float] = None
    unschedulable_topic_count: int = 0
    items: List[RoadmapScheduleItem] = []
    phases: List[RoadmapPhaseScheduleItem] = []


# ---------------------------------------------------------------- import

class RoadmapImportTopic(BaseModel):
    title: str
    phase_name: str
    learning_objective: Optional[str] = None
    success_criteria: Optional[str] = None
    estimated_hours: Optional[float] = Field(default=None, ge=0)
    status: RoadmapTopicStatus = RoadmapTopicStatus.NOT_STARTED
    progress_percentage: int = Field(default=0, ge=0, le=100)

    # Carried through from a progress sheet when it has them. Left null
    # otherwise -- importing a row that says "Completed" without a date must
    # not stamp today, which would claim you finished it on import day.
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    evidence_notes: Optional[str] = None


class RoadmapImportResource(BaseModel):
    title: str
    columns: List[str] = []
    rows: List[List[str]] = []
    purpose: ResourcePurpose = "reference"


class RoadmapImportSheet(BaseModel):
    name: str
    kind: Literal["syllabus", "tracker", "resource"]


class RoadmapImportPreview(BaseModel):
    """What the staged-review UI renders before anything is written."""

    title: str
    description: Optional[str] = None
    source_filename: Optional[str] = None
    phases: List[str] = []
    topics: List[RoadmapImportTopic] = []
    resources: List[RoadmapImportResource] = []
    # Workbook order; empty for JSON/CSV/Markdown.
    sheets: List[RoadmapImportSheet] = []
    warnings: List[str] = []
    ignored_sheets: List[str] = []

    @property
    def topic_count(self) -> int:
        return len(self.topics)


class RoadmapImportConfirm(BaseModel):
    """The (possibly user-edited) preview, sent back to be committed."""

    title: str
    description: Optional[str] = None
    source_filename: Optional[str] = None
    topics: List[RoadmapImportTopic] = []
    resources: List[RoadmapImportResource] = []
    sheets: List[RoadmapImportSheet] = []
    start_date: Optional[date] = None
    weekly_hours_budget: Optional[float] = Field(default=None, gt=0)
    # The preparation it is imported in: associated and started there, carrying the
    # workbook's progress and the schedule above. Omitted: a definition only, and
    # then the workbook must carry no progress and no schedule is accepted.
    subject_id: Optional[int] = None
    # Or the Domain it is imported in (Domains spec §6.3), never both.
    learning_domain_id: Optional[int] = None


class RoadmapImportResult(BaseModel):
    roadmap_id: int
    enrolment_id: Optional[int] = None
    title: str
    phase_count: int
    topic_count: int
    resource_count: int
    # Plan sheets imported with no preparation: a plan is one context's, so they
    # came in as reference sheets, kept and shared (decision 18).
    plan_sheets_made_reference: int = 0


# -------------------------------------------------------- demonstrations

class TopicDemonstrationCreate(BaseModel):
    """An attempt to meet a topic's success criterion unprompted.

    `response_text` has a floor of 20 characters. A demonstration is an
    explanation; a single word or an empty box submitted to reach "completed" is
    the fake completion this whole mechanism exists to replace.
    """

    response_text: str = Field(min_length=20, max_length=20000)
    self_grade: Literal["not_yet", "partial", "yes"]

    @field_validator("response_text")
    @classmethod
    def _not_just_whitespace(cls, value: str) -> str:
        if len(value.strip()) < 20:
            raise ValueError(
                "Write the explanation you would give a colleague -- at least a "
                "sentence. A demonstration is what you can produce unprompted."
            )
        return value.strip()


class TopicDemonstrationResponse(BaseModel):
    id: int
    enrolment_id: int
    topic_id: int
    response_text: str
    self_grade: Literal["not_yet", "partial", "yes"]  # as TopicDemonstrationCreate accepts
    # The success criterion as it read when this was graded (decision 14).
    criterion_text: str
    criterion_revision: int
    repetition: int
    interval_days: int
    ease_factor: float
    next_recheck_at: datetime
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TopicDemonstrationResult(BaseModel):
    """The demonstration, and what it did to the topic."""

    demonstration: TopicDemonstrationResponse
    topic: RoadmapTopicResponse


# ----------------------------------------------------------- study guide

# Who wrote a section, as the page tells it:
#   learner  written by the learner ("Written by you")
#   ai       drafted by an AI provider ("AI draft"; edited_at once the learner edits it)
#   course   course material loaded into the guide ("Course lesson"; edited_at once edited)
# A section never changes provenance on its own: editing a course lesson or an AI draft
# keeps its source and records edited_at.
GuideSectionSource = Literal["learner", "ai", "course"]


class TopicGuideSectionResponse(BaseModel):
    """A section, as the asking context sees it. `read_at` is that context's
    enrolment's read (section_reads), never another's. `enrolment_id` set: private
    to that enrolment, the learner's own."""

    id: int
    topic_id: int
    enrolment_id: Optional[int] = None
    order_index: int
    title: str
    body: str
    example: Optional[str] = None
    common_mistake: Optional[str] = None
    check_question: Optional[str] = None
    check_answer: Optional[str] = None
    source: GuideSectionSource
    generated_by: Optional[str] = None
    edited_at: Optional[datetime] = None
    read_at: Optional[datetime] = None
    revision: int = 1
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TopicGuideSectionWrite(BaseModel):
    """A section the learner writes or edits. Title and body are required."""

    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=40000)
    example: Optional[str] = Field(default=None, max_length=20000)
    common_mistake: Optional[str] = Field(default=None, max_length=20000)
    check_question: Optional[str] = Field(default=None, max_length=4000)
    check_answer: Optional[str] = Field(default=None, max_length=20000)
    # Omitted: a new section is the learner's own, and an edit keeps its source.
    # "course" marks course material: when it is loaded, or when the learner
    # confirms that one existing section is a course lesson. "ai" is never written
    # here -- only a draft produced by a provider is an AI draft.
    source: Optional[Literal["learner", "course"]] = None


class TopicGuideSectionUpdate(TopicGuideSectionWrite):
    """An edit to a section. A shared one is every context's (§6.5)."""

    # The revision this edit is based on, as the screen read it. A stale one is a
    # 409 that changes nothing (Domains spec §6.5).
    revision: int = Field(ge=1)


class TopicGuideSectionCreate(TopicGuideSectionWrite):
    """A new section. With `enrolment_id`, a section the learner writes is private
    to that enrolment (Issue 2); without, it belongs to the definition."""

    enrolment_id: Optional[int] = None


class CourseLessonSection(BaseModel):
    """One section of a course lesson file (docs/research/agentic-ai/lessons/*.guide.json)."""

    title: str
    body: str
    example: Optional[str] = None
    common_mistake: Optional[str] = None
    check_question: Optional[str] = None
    check_answer: Optional[str] = None


class CourseLesson(BaseModel):
    topic_title: Optional[str] = None
    sections: List[CourseLessonSection] = Field(min_length=1)


class CourseLessonRelabelRequest(BaseModel):
    """Lesson files the learner chose, to find which of a roadmap's sections are those lessons."""

    lessons: List[CourseLesson] = Field(min_length=1, max_length=500)


class CourseLessonRelabelApply(CourseLessonRelabelRequest):
    """The preview's matches the learner confirmed. Each is checked again before it is relabelled."""

    section_ids: List[int] = Field(min_length=1)


class CourseLessonMatch(BaseModel):
    section_id: int
    topic_id: int
    topic_title: str
    section_title: str


class CourseLessonRelabelPreview(BaseModel):
    """Which "Written by you" sections are, word for word, a lesson the learner supplied.

    Only an exact match on all six fields is proposed. Anything else stays as it is;
    one section can still be marked a course lesson on its own from its guide page.
    """

    roadmap_id: int
    matched: List[CourseLessonMatch]
    unmatched_written_by_you: int
    already_course: int
    ai_drafts: int


class CourseLessonRelabelResult(BaseModel):
    roadmap_id: int
    relabelled: List[CourseLessonMatch]


# ------------------------------------------------------- title repair (D1)

class TopicTitleRepairChange(BaseModel):
    topic_id: int
    phase: str
    number: str
    old_title: str
    new_title: str


class TopicTitleRepairPreview(BaseModel):
    """What a title repair from the roadmap's workbook would change, before anything does.

    Only topics whose title is a bare topic number are repaired, each matched to the
    workbook by phase and number. Any problem blocks the whole repair.
    """

    roadmap_id: int
    source_filename: str
    changes: List[TopicTitleRepairChange]
    already_named: int
    problems: List[str]
    can_apply: bool


class TopicTitleRepairResult(BaseModel):
    roadmap_id: int
    repaired: List[TopicTitleRepairChange]


class TopicGuideResponse(BaseModel):
    """A topic's guide, plus whether an AI draft could be produced right now.

    `drafting_available` lets the page offer "Draft with AI" only when it would
    work, and say why not otherwise, instead of offering a button that fails.
    """

    sections: List[TopicGuideSectionResponse]
    read_count: int
    # The asking context's enrolment on this roadmap, active or archived. None:
    # reads can't be recorded until it starts the roadmap (§6.7).
    enrolment_id: Optional[int] = None
    drafting_available: bool
    drafting_unavailable_reason: Optional[str] = None
    mapped_chapters: List[MappedGuideChapter] = []


class TopicGuideDraftResult(BaseModel):
    """What happened when a draft was requested.

    status: "drafted" -- sections were written and saved
            "unavailable" -- no AI provider is configured for this; nothing saved
            "failed" -- a provider was asked and did not produce usable sections;
                        nothing saved
    Nothing is ever invented on the unavailable or failed paths.
    """

    status: Literal["drafted", "unavailable", "failed"]
    message: str
    guide: TopicGuideResponse
