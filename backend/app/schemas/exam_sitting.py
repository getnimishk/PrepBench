# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""Exam sittings: what a certification records, and how the list reports it (plan §6)."""
from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

SittingResult = Literal["passed", "failed"]


class ExamSittingCreate(BaseModel):
    """A sitting, or a correction of one (`supersedes_id`). The preparation comes
    from the path, never the body; unknown fields are refused."""

    model_config = ConfigDict(extra="forbid")

    sat_on: date
    result: SittingResult
    valid_until: Optional[date] = None
    supersedes_id: Optional[int] = None
    note: Optional[str] = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def _valid_until_only_after_a_pass(self):
        if self.valid_until is not None:
            if self.result != "passed":
                raise ValueError("valid_until is only for a passed sitting")
            if self.valid_until <= self.sat_on:
                raise ValueError("valid_until must be after the date sat")
        return self


class ExamSittingResponse(BaseModel):
    """A stored sitting. `effective` is false once a correction supersedes it; the
    corrected entry stays, with the correction's id and the date it was made."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    subject_id: int
    sat_on: date
    result: SittingResult
    valid_until: Optional[date]
    supersedes_id: Optional[int]
    note: Optional[str]
    created_at: datetime
    effective: bool
    superseded_by_id: Optional[int]
    corrected_on: Optional[date]
