# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""Read and write shapes for built-in content packs and their context links."""
from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.content.packs import (
    Chapter,
    ChapterGroup,
    DiagnosticQuestion,
    HandsOnLab,
    PackExperiment,
    ScenarioLevel,
)


class ContentPackSummary(BaseModel):
    """One row of `GET /content-packs`: enough to offer a pack, not read it."""

    pack_id: str
    latest_version: int
    title: str
    summary: str
    chapter_count: int
    scenario_count: int
    written_scenario_count: int


class ContentPackDetail(BaseModel):
    """The full pack, `GET /content-packs/{pack_id}`."""

    pack_id: str
    version: int
    title: str
    summary: str
    docs_url: str
    source_notes: str
    chapters: List[Chapter]
    chapter_groups: List[ChapterGroup]
    experiments: List[PackExperiment]
    labs: List[HandsOnLab]
    scenario_levels: List[ScenarioLevel]
    diagnostic_questions: List[DiagnosticQuestion]


class ContentPackAttachRequest(BaseModel):
    pack_id: str = Field(min_length=1)
    # Omitted: the latest version. Given: that version -- how a Track in a Domain
    # keeps its own version while the Domain moves on (an override, §6.2).
    version: Optional[int] = Field(default=None, ge=1)


class ContentPackUpgradeRequest(BaseModel):
    version: int = Field(ge=1)


class SubjectContentPackResponse(BaseModel):
    """A pack as attached to one subject: the pinned version, and what's newer."""

    pack_id: str
    pack_version: int
    latest_version: int
    title: str
    # What the pinned version holds, so a preparation's capabilities can be read from
    # what is really attached: a guide when it has chapters, scenarios only when some
    # are written (a pack can have chapters and no scenarios, as ADLS does).
    chapter_count: int = 0
    written_scenario_count: int = 0
    # Where this version comes from (Domains spec §6.2, constraint C): the context's
    # own pin, or its Domain's. A Track's own pin wins over its Domain's.
    source: Literal["own", "domain"] = "own"
    # `migrated`: a Track's pin from before Domains; `learner`: attached since.
    origin: Literal["migrated", "learner"] = "learner"
    # The Domain this Track is in, and the version the Domain pins, when it pins this
    # pack: "from Azure · v2" (source domain) or "own pin v2 (Domain: v3)" (own).
    domain_name: Optional[str] = None
    domain_version: Optional[int] = None


class PackFollower(BaseModel):
    """A Track in a Domain, as a change to the Domain's pin affects it."""

    subject_id: int
    name: str
    kind: Literal["certification", "skill"]
    # Set for a Track with its own pin of the pack: the version it keeps.
    own_version: Optional[int] = None


class PackFollowersResponse(BaseModel):
    """`GET /contexts/pack-followers`: who a change to a Domain's pin moves (§6.2).

    `following` moves with the Domain; `overriding` keeps its own pin and is not
    affected. The one place a Track's version changes because of another context.
    """

    learning_domain_id: int
    pack_id: str
    domain_version: Optional[int] = None
    following: List[PackFollower]
    overriding: List[PackFollower]


class ChapterReadRequest(BaseModel):
    """Mark a built-in chapter read here, or undo it (§6.8, decision 21).

    Exactly one context: a chapter is read in a Track or a Domain, never in none.
    """

    model_config = ConfigDict(extra="forbid")

    subject_id: Optional[int] = None
    learning_domain_id: Optional[int] = None
    pack_id: str = Field(min_length=1, max_length=50)
    pack_version: int = Field(ge=1)
    chapter_id: str = Field(min_length=1, max_length=100)


class ChapterReadResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    pack_id: str
    pack_version: int
    chapter_id: str
    read_at: datetime
