# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""Read and write shapes for Domains (`learning_domains`, Domains spec v1.0 §6.1, §7)."""
from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.content_pack import SubjectContentPackResponse


class LearningDomainCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=150)
    description: Optional[str] = Field(default=None, max_length=300)


class LearningDomainUpdate(BaseModel):
    """Rename or describe a live Domain. Only the fields sent change."""

    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    description: Optional[str] = Field(default=None, max_length=300)


class DomainTrack(BaseModel):
    """A Track in a Domain, as the Domains page lists it."""

    id: int
    name: str
    kind: Literal["certification", "skill"]
    is_archived: bool = False
    # Its place in the learner's order, 1..n; null only for a stray unpositioned row.
    position: Optional[int] = None


class LearningDomainOrder(BaseModel):
    """The learner's order: every one of the Domain's preparations, once."""

    model_config = ConfigDict(extra="forbid")

    subject_ids: List[int]


class LearningDomainResponse(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    display_order: int = 100
    created_at: datetime
    # Set on a tombstone: a deleted Domain kept read-only because it holds history.
    deleted_at: Optional[datetime] = None
    tracks: List[DomainTrack] = []
    # What the Domain itself has: guides it pins and roadmaps associated with it.
    pack_count: int = 0
    roadmap_count: int = 0
    # The guides it pins, as a Track's `content_packs` (its capabilities read them:
    # Domains spec §6.13), and the Say-it answers saved in it (§6.10).
    content_packs: List[SubjectContentPackResponse] = []
    saved_answer_count: int = 0


class DomainHistory(BaseModel):
    """What a Domain holds of its own. Any of it makes a delete a tombstone (decision 10)."""

    enrolments: int
    learning_attempts: int
    interview_questions: int
    chapter_reads: int
    curriculum_changes: int


class LearningDomainDeletePreview(BaseModel):
    """What deleting a Domain does, before it is done (§6.1, decision 10).

    `outcome` is `tombstone` when it has history of its own (kept read-only under
    "Deleted Domains", its history intact) and `delete` when it has none.
    Either way its Tracks become standalone with their own history, and its pins
    and roadmap associations are removed; guides and roadmaps themselves stay.
    """

    learning_domain_id: int
    name: str
    outcome: Literal["tombstone", "delete"]
    history: DomainHistory
    tracks_made_standalone: List[str]
    pins_removed: int
    associations_removed: int
    # The Domain's own active enrolments, archived by a tombstone.
    enrolments_archived: int
    # Tracks' enrolments that existed only through the Domain, archived as they leave.
    track_enrolments_archived: int


class LearningDomainDeleteResult(BaseModel):
    learning_domain_id: int
    name: str
    outcome: Literal["tombstoned", "deleted"]
    tracks_made_standalone: List[str]
    pins_removed: int
    associations_removed: int
    enrolments_archived: int
    track_enrolments_archived: int


class SubjectDomainUpdate(BaseModel):
    """Put a Track in a Domain, move it to another, or make it standalone (null)."""

    model_config = ConfigDict(extra="forbid")

    learning_domain_id: Optional[int] = None


class SubjectDomainResult(BaseModel):
    subject_id: int
    learning_domain_id: Optional[int] = None
    # Enrolments the Track had only through the Domain it left, now archived. Restore
    # brings one back from the Roadmaps screen.
    enrolments_archived: int = 0
