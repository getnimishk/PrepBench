# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

from typing import List, Literal, Optional
from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field, field_validator
from app.models.exam_session import ExamMode, ExamStatus
from app.repositories.subject_repository import MOCK, DRILL
from app.models.exam_answer import ConfidenceLevel
from app.schemas.question import QuestionResponse

# Which of a preparation's questions a session may draw from.
#   all        -- every question in the bank
#   not_recent -- nothing answered in the last RECENTLY_SEEN_DAYS days
#   unseen     -- nothing answered before, ever
QuestionSource = Literal["all", "not_recent", "unseen"]

class ExamCreateRequest(BaseModel):
    title: Optional[str] = "Exam Session"
    exam_mode: ExamMode = ExamMode.PRACTICE
    certification: Optional[str] = None
    topics: Optional[List[str]] = None
    # The exam-blueprint area, e.g. "Managing Products with Agility". This is
    # what "practise your weak area" actually restricts to.
    domains: Optional[List[str]] = None
    difficulties: Optional[List[str]] = None
    total_questions: int = Field(default=25, ge=1)
    time_allowed_minutes: Optional[int] = 60
    passing_percentage: float = 70.0
    randomize_questions: bool = True

    # A mock measures readiness; a drill closes gaps. The model and the
    # readiness rule have distinguished them since they were added, but the
    # request did not carry the field -- so every session the app created fell
    # back to the "drill" default and readiness could never leave
    # needs_evaluation through normal use.
    #
    # Defaults to drill deliberately: a caller that has not thought about it
    # is not taking an exam under exam conditions, and readiness must only
    # ever rise on evidence someone meant to produce.
    session_kind: str = DRILL

    # Which subject this session belongs to. Without it a session resolved to
    # a subject by certification string alone, so a skill subject -- which has
    # no certification -- could never own one.
    subject_id: Optional[int] = None

    # The one choice a mock leaves to the learner. Drawing only questions they
    # have not answered gives a harder and more honest reading, because a
    # remembered answer is not a known one.
    question_source: QuestionSource = "all"

    @field_validator("session_kind")
    @classmethod
    def known_session_kind(cls, v):
        """Only the two words the rest of the app knows.

        An unrecognised value would be stored verbatim and then silently fail
        every mock filter, which reads as "the exam did not count" with
        nothing anywhere explaining why.
        """
        if v not in (MOCK, DRILL):
            raise ValueError(f"session_kind must be '{MOCK}' or '{DRILL}'")
        return v

class SaveAnswerRequest(BaseModel):
    question_id: int
    selected_option_ids: List[int]
    time_spent_seconds: int = 0
    confidence_level: ConfidenceLevel = ConfidenceLevel.NOT_SET
    is_flagged: bool = False
    is_bookmarked: bool = False
    user_notes: Optional[str] = None
    # Where the learner is in the paper, so a reload resumes there rather than
    # at question one. Optional: a client that does not send it changes nothing.
    current_question_index: Optional[int] = Field(default=None, ge=0)

class ExamAnswerResponse(BaseModel):
    id: int
    session_id: int
    question_id: int
    selected_option_ids: List[int] = []
    is_correct: Optional[bool] = None
    time_spent_seconds: int
    confidence_level: ConfidenceLevel
    is_flagged: bool
    is_bookmarked: bool
    user_notes: Optional[str] = None
    # When this answer was actually looked at after the mock. None means it
    # has not been. Exposed so the client can tell the difference -- without
    # it the review count could only ever be written to, never read, and
    # "90 unreviewed" was a number with no way down.
    reviewed_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)

class ExamPreviewResponse(BaseModel):
    """What an exam request would draw from, before anything is created.

    Counts only. `reason` is the engine's own refusal when it would refuse, so
    the learner reads it before pressing Start instead of after.
    """
    can_start: bool
    reason: Optional[str] = None
    # Questions matching the selection, and how many a session would take.
    available: int
    will_draw: int
    # The matching pool by the learner's own evidence. Exclusive, in this order:
    # missed at least once, due on the spaced schedule, never attempted, and
    # answered correctly every time so far.
    previously_missed: int
    due_for_review: int
    never_attempted: int
    answered_correctly: int
    # For a mock only: how many each domain has, and how many the paper will
    # take from it. Empty for a drill, which draws at random.
    domain_plan: List["DomainPlanItem"] = []


class DomainPlanItem(BaseModel):
    domain: str
    available: int
    will_draw: int


class MockHistoryItem(BaseModel):
    """One sat mock, for a preparation's history.

    `passed` is judged against the preparation's pass mark, not the threshold
    stored on the session -- the same rule the result page uses, so a paper
    cannot read as a pass in one place and a fail in the other.
    """
    session_id: int
    title: str
    taken_at: datetime
    score_percentage: Optional[float] = None
    passed: Optional[bool] = None
    correct_count: int
    total_questions: int
    time_spent_seconds: int


class ExamSessionResponse(BaseModel):
    id: int
    title: str
    exam_mode: ExamMode
    status: ExamStatus
    certification: Optional[str] = None

    # A mock must be identifiable wherever a session is shown. Without these
    # the UI could tell you your score but not whether it counted, which is
    # the one thing the score means.
    #
    # `source` is response-only on purpose -- there is no field for it on
    # ExamCreateRequest, so a client cannot declare its own provenance and
    # everything the app records is the learner's.
    #
    # Written only through the create request, whose validator accepts these
    # two; the column defaults to "drill".
    session_kind: Literal["mock", "drill"] = DRILL
    subject_id: Optional[int] = None
    total_questions: int
    answered_questions: int
    correct_count: int
    score_percentage: Optional[float] = None
    passing_percentage: float
    is_passed: Optional[str] = None
    time_allowed_seconds: Optional[int] = None
    time_spent_seconds: int
    current_question_index: int
    question_ids_order: List[int] = []
    # Null on an old or imported row with no recorded start: such a paper is never
    # timed out (`session_clock`), and opens with no clock.
    start_time: Optional[datetime] = None
    end_time: Optional[datetime] = None
    answers: List[ExamAnswerResponse] = []

    model_config = ConfigDict(from_attributes=True)

class ExamDetailResponse(ExamSessionResponse):
    questions: List[QuestionResponse] = []
    # The server's clock, when the response was built (`session_clock`, R8):
    # null and false for an untimed paper.
    seconds_remaining: Optional[int] = None
    time_up: bool = False


class UnfinishedSession(BaseModel):
    """One unfinished session a preparation may own (Domain navigation Phase 3, D18).

    `ownership`: `recorded` when the row's own `subject_id` is this preparation;
    `certification` when it has none and exactly one preparation claims its
    certification string (not "General"); otherwise `uncertain`, listed for every
    claimant in `possible_subject_ids`. `resumable` is Home's 3-day rule;
    `seconds_remaining` and `time_up` are the server's clock at the read.
    """
    session_id: int
    subject_id: Optional[int] = None
    ownership: Literal["recorded", "certification", "uncertain"]
    possible_subject_ids: List[int]
    title: str
    session_kind: Literal["mock", "drill"]
    status: Literal["in_progress", "paused"]
    answered: int
    total: int
    # None only for an old or imported row that never recorded its start.
    started_at: Optional[datetime] = None
    time_allowed_seconds: Optional[int] = None
    resumable: bool
    time_up: bool
    seconds_remaining: Optional[int] = None


ExamPreviewResponse.model_rebuild()
