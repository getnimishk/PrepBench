# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

import math
from collections import defaultdict
from datetime import date, timedelta
from typing import Dict, Iterable, List, Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictException, ResourceNotFoundException, InvalidExamStateException
from app.core.timeutils import local_today, to_local_date, utc_now_naive
from app.models.roadmap import (
    Roadmap, RoadmapAssociation, RoadmapEnrolment, RoadmapPhase, RoadmapTopic, RoadmapTopicStatus,
    TopicDemonstration, TopicGuideSection, TopicProgress,
)
from app.repositories.roadmap_repository import RoadmapRepository
from app.schemas.roadmap import (
    RoadmapCreate, RoadmapUpdate, RoadmapPlanUpdate, RoadmapPlanDates, RoadmapProgress,
    RoadmapSummaryResponse, RoadmapDetailResponse, RoadmapEnrolmentResponse, RoadmapAssociationResponse,
    RoadmapPhaseCreate, RoadmapPhaseUpdate, RoadmapPhaseResponse,
    RoadmapTopicCreate, RoadmapTopicUpdate, RoadmapTopicResponse, TopicProgressUpdate,
    RoadmapResourceResponse, RoadmapResourceUpdate, ReferenceSheetResponse, RoadmapSheet,
    RoadmapSchedule, RoadmapScheduleItem, RoadmapPhaseScheduleItem,
    TopicDemonstrationCreate, TopicDemonstrationResponse, TopicDemonstrationResult,
)
from app.services.context_resolver import ContextRef, owned_by, owns


# Two different questions, deliberately answered by two different helpers.
#
#   utc_now_naive()  what instant is it -- for stamping DateTime columns,
#                    which store naive UTC.
#   local_today()    what day is it -- for anything a learner reads off a
#   to_local_date()  calendar.
#
# This module used to answer the second question with the first: a private
# _utc_now_naive().date() for the forecast anchor, and .date() on stored
# timestamps for the actual bars. Both are the previous day for the first
# hours after local midnight anywhere ahead of UTC, so a topic finished at
# 01:00 drew its bar on yesterday and the forecast could start before today.
# See app/core/timeutils.py, which already made this distinction for the
# practice-day boundary.


class TopicState:
    """A topic as one context sees it: the shared definition plus that context's
    progress (its enrolment's `topic_progress` row, or "not started, 0%").

    Progress math and the schedule read this, never the topic's legacy columns."""

    __slots__ = ("topic", "status", "progress_percentage", "started_at", "completed_at", "evidence_notes")

    def __init__(self, topic: RoadmapTopic, progress: Optional[TopicProgress] = None):
        self.topic = topic
        self.status = progress.status if progress else RoadmapTopicStatus.NOT_STARTED
        self.progress_percentage = progress.progress_percentage if progress else 0
        self.started_at = progress.started_at if progress else None
        self.completed_at = progress.completed_at if progress else None
        self.evidence_notes = progress.evidence_notes if progress else None

    @property
    def estimated_hours(self) -> Optional[float]:
        return self.topic.estimated_hours


def topic_response(topic: RoadmapTopic, progress: Optional[TopicProgress] = None) -> RoadmapTopicResponse:
    """A topic with one context's progress. Never reads the legacy progress columns."""
    state = TopicState(topic, progress)
    return RoadmapTopicResponse(
        id=topic.id,
        roadmap_id=topic.roadmap_id,
        phase_id=topic.phase_id,
        order_index=topic.order_index,
        title=topic.title,
        learning_objective=topic.learning_objective,
        success_criteria=topic.success_criteria,
        estimated_hours=topic.estimated_hours,
        criterion_revision=topic.criterion_revision or 1,
        status=state.status,
        progress_percentage=state.progress_percentage,
        started_at=state.started_at,
        completed_at=state.completed_at,
        evidence_notes=state.evidence_notes,
    )


def _now():
    return utc_now_naive()


class RoadmapService:
    """A roadmap definition, and each context's enrolment in it (Domains spec §6.3, §6.4).

    A context is a Track (a preparation) or a Domain, passed as a ContextRef; None
    is no context. Every read that shows progress names the context, and every
    progress write names the enrolment and is checked against the context: another
    context's enrolment is the same 404 as an unknown one.
    """

    def __init__(self, db: Session):
        self.db = db
        self.repo = RoadmapRepository(db)

    # ============================================================ enrolments

    def _enrolment_for(self, roadmap_id: int, ctx: Optional[ContextRef]) -> Optional[RoadmapEnrolment]:
        if ctx is None:
            return None
        return (
            self.db.query(RoadmapEnrolment)
            .filter(RoadmapEnrolment.roadmap_id == roadmap_id, owned_by(RoadmapEnrolment, ctx))
            .first()
        )

    def enrolment_for(self, roadmap_id: int, ctx: Optional[ContextRef]) -> Optional[RoadmapEnrolment]:
        """This context's enrolment on the roadmap, active or archived, or None."""
        return self._enrolment_for(roadmap_id, ctx)

    def require_enrolment(self, roadmap_id: int, enrolment_id: int, ctx: Optional[ContextRef]) -> RoadmapEnrolment:
        """The enrolment the URL names, if it is this roadmap's and this context's.

        Anything else -- unknown, another roadmap's, another context's, or no
        context at all -- is the same 404, so an id tells the caller nothing."""
        enrolment = self.db.get(RoadmapEnrolment, enrolment_id)
        if enrolment is None or enrolment.roadmap_id != roadmap_id or ctx is None or not owns(ctx, enrolment):
            raise ResourceNotFoundException("RoadmapEnrolment", enrolment_id)
        return enrolment

    def _association_for(self, roadmap_id: int, ctx: ContextRef) -> Optional[RoadmapAssociation]:
        return (
            self.db.query(RoadmapAssociation)
            .filter(RoadmapAssociation.roadmap_id == roadmap_id, owned_by(RoadmapAssociation, ctx))
            .first()
        )

    def _parent_domain_id(self, ctx: Optional[ContextRef]) -> Optional[int]:
        if ctx is None or ctx.kind != "track":
            return None
        from app.models.subject import Subject

        subject = self.db.get(Subject, ctx.id)
        return subject.learning_domain_id if subject else None

    def _available_in(self, roadmap_id: int, ctx: ContextRef) -> bool:
        """Associated with the context, or, for a Track, with its Domain (decision 16)."""
        if self._association_for(roadmap_id, ctx) is not None:
            return True
        domain_id = self._parent_domain_id(ctx)
        return domain_id is not None and self._association_for(roadmap_id, ContextRef("domain", domain_id)) is not None

    def _progress_rows(self, enrolment: Optional[RoadmapEnrolment]) -> Dict[int, TopicProgress]:
        if enrolment is None:
            return {}
        rows = self.db.query(TopicProgress).filter(TopicProgress.enrolment_id == enrolment.id).all()
        return {row.topic_id: row for row in rows}

    def states(self, roadmap_id: int, enrolment: Optional[RoadmapEnrolment]) -> List[TopicState]:
        """Every topic in curriculum order, with this enrolment's progress."""
        progress = self._progress_rows(enrolment)
        return [TopicState(t, progress.get(t.id)) for t in self.repo.list_topics_ordered(roadmap_id)]

    def associate(self, roadmap_id: int, ctx: ContextRef) -> RoadmapAssociationResponse:
        """Make the roadmap available in a context. Repeating it is harmless."""
        self.get_roadmap_or_404(roadmap_id)
        existing = self._association_for(roadmap_id, ctx)
        if existing is None:
            self.db.add(RoadmapAssociation(
                roadmap_id=roadmap_id,
                subject_id=ctx.id if ctx.kind == "track" else None,
                learning_domain_id=ctx.id if ctx.kind == "domain" else None,
            ))
            try:
                self.db.commit()
            except IntegrityError:
                # Another request associated it first: the one that won is the answer.
                self.db.rollback()
            existing = self._association_for(roadmap_id, ctx)
        return RoadmapAssociationResponse.model_validate(existing)

    def unassociate(self, roadmap_id: int, ctx: ContextRef) -> None:
        """Make the roadmap unavailable here. Its enrolment here is archived, never
        deleted (constraint B): associating again and Start here restores it."""
        self.get_roadmap_or_404(roadmap_id)
        association = self._association_for(roadmap_id, ctx)
        enrolment = self._enrolment_for(roadmap_id, ctx)
        if association is None and enrolment is None:
            raise ResourceNotFoundException("RoadmapAssociation", roadmap_id)
        if association is not None:
            self.db.delete(association)
        if enrolment is not None and enrolment.archived_at is None:
            enrolment.archived_at = _now()
        self.db.commit()

    def start_here(self, roadmap_id: int, ctx: ContextRef) -> RoadmapEnrolmentResponse:
        """Start the roadmap in this context: create its enrolment, or restore an
        archived one with everything it had (decision 17). One per (roadmap,
        context): two concurrent requests end as one enrolment."""
        self.get_roadmap_or_404(roadmap_id)
        if not self._available_in(roadmap_id, ctx):
            raise ConflictException(
                "This roadmap isn't available here. Link it to this preparation first, then start it."
            )
        enrolment = self._enrolment_for(roadmap_id, ctx)
        if enrolment is None:
            enrolment = RoadmapEnrolment(
                roadmap_id=roadmap_id,
                subject_id=ctx.id if ctx.kind == "track" else None,
                learning_domain_id=ctx.id if ctx.kind == "domain" else None,
            )
            self.db.add(enrolment)
            try:
                self.db.commit()
            except IntegrityError:
                # The other request's enrolment is the one: two Start heres make one.
                self.db.rollback()
                enrolment = self._enrolment_for(roadmap_id, ctx)
                if enrolment is None:
                    raise
        if enrolment.archived_at is not None:
            enrolment.archived_at = None
            self.db.commit()
        self.db.refresh(enrolment)
        return RoadmapEnrolmentResponse.model_validate(enrolment)

    def deactivate(self, roadmap_id: int, enrolment_id: int, ctx: Optional[ContextRef]) -> RoadmapEnrolmentResponse:
        """Archive the enrolment. Everything on it stays; Start here restores it."""
        enrolment = self.require_enrolment(roadmap_id, enrolment_id, ctx)
        if enrolment.archived_at is None:
            enrolment.archived_at = _now()
            self.db.commit()
            self.db.refresh(enrolment)
        return RoadmapEnrolmentResponse.model_validate(enrolment)

    def set_plan_dates(
        self, roadmap_id: int, enrolment_id: int, ctx: Optional[ContextRef], req: RoadmapPlanDates,
    ) -> RoadmapEnrolmentResponse:
        enrolment = self.require_enrolment(roadmap_id, enrolment_id, ctx)
        enrolment.start_date = req.start_date
        enrolment.weekly_hours_budget = req.weekly_hours_budget
        self.db.commit()
        self.db.refresh(enrolment)
        return RoadmapEnrolmentResponse.model_validate(enrolment)

    # ==================================================== state invariant

    @staticmethod
    def _reconcile_topic_state(topic: RoadmapTopic) -> None:
        """
        Keep `status` and `progress_percentage` from contradicting each other,
        and drop timestamps the status rules out.

        The source spreadsheet carries both as independent columns, which lets
        a row read "Completed" at 40%. Keeping both is still right -- a
        four-hour topic can genuinely be half-done, and "never opened" is not
        the same as "started, no progress yet" -- so coherence is enforced here
        instead. This is the single write path for topic state; every mutation
        (manual edit, import, bulk update) routes through it.

        Deliberately does NOT invent timestamps -- see _stamp_transition_times.
        """
        if topic.status == RoadmapTopicStatus.COMPLETED:
            topic.progress_percentage = 100

        elif topic.status == RoadmapTopicStatus.NOT_STARTED:
            topic.progress_percentage = 0
            topic.started_at = None
            topic.completed_at = None

        elif topic.status == RoadmapTopicStatus.IN_PROGRESS:
            # 100% while "in progress" is the contradiction that starts drift;
            # clamp rather than silently promoting to completed, because the
            # caller asked for in_progress explicitly.
            if topic.progress_percentage >= 100:
                topic.progress_percentage = 99
            elif topic.progress_percentage < 0:
                topic.progress_percentage = 0
            topic.completed_at = None

        # SKIPPED keeps whatever progress it had; it is excluded from every
        # aggregate anyway, and preserving the number means un-skipping
        # restores where you actually were.

    @staticmethod
    def _stamp_transition_times(topic: RoadmapTopic) -> None:
        """
        Record when a topic actually started/finished, for interactive edits.

        Split out from _reconcile_topic_state so that importing a spreadsheet
        which already says "Completed" but carries no completion date does not
        get stamped with today's date -- that would assert you finished it
        today, which is false, and the Gantt would draw an "actual" bar in the
        wrong place. An import leaves those nulls alone; a real status change
        made in the app is a genuine event and gets a real timestamp.
        """
        # An instant, not a day: this lands in a DateTime column.
        now = utc_now_naive()
        if topic.status == RoadmapTopicStatus.COMPLETED:
            if topic.completed_at is None:
                topic.completed_at = now
            if topic.started_at is None:
                topic.started_at = topic.completed_at
        elif topic.status == RoadmapTopicStatus.IN_PROGRESS:
            if topic.started_at is None:
                topic.started_at = now

    @classmethod
    def _apply_progress_update(cls, topic: TopicProgress, update: TopicProgressUpdate) -> None:
        """
        Apply a progress PATCH to one enrolment's row, then reconcile.

        `exclude_unset` matters: an omitted field must be left alone, while an
        explicitly-null one clears the value. Without it, PATCHing only
        `status` would wipe evidence_notes.
        """
        data = update.model_dump(exclude_unset=True)
        was_completed = topic.status == RoadmapTopicStatus.COMPLETED

        status_given = "status" in data
        progress_given = "progress_percentage" in data

        for field, value in data.items():
            if field in ("status", "progress_percentage") and value is None:
                continue  # these columns can't be empty; an explicit null changes nothing
            setattr(topic, field, value)

        # A bare progress edit implies the status, so the two stay consistent
        # whichever one the UI happens to send.
        if progress_given and not status_given and data.get("progress_percentage") is not None:
            pct = data["progress_percentage"]
            if pct >= 100:
                topic.status = RoadmapTopicStatus.COMPLETED
            elif pct > 0:
                topic.status = RoadmapTopicStatus.IN_PROGRESS
            elif topic.status != RoadmapTopicStatus.SKIPPED:
                topic.status = RoadmapTopicStatus.NOT_STARTED

        # Completion is earned, not set.
        #
        # Plan section 11: "Completion must not be a fake Mark complete action."
        # A PATCH can reach completed two ways -- status="completed", or
        # progress_percentage=100, which implies it above -- and both are refused
        # for a topic that is not already complete. The only way in is a passing
        # demonstration against the success criterion (record_demonstration).
        #
        # What stays open, deliberately: editing a completed topic's notes or
        # title, moving a completed topic back, and SKIPPED -- the existing "I
        # already know this" state, which claims nothing and leaves the progress
        # total rather than inflating it.
        if topic.status == RoadmapTopicStatus.COMPLETED and not was_completed:
            raise InvalidExamStateException(
                "A topic is completed by demonstrating it against its success "
                "criterion, not by setting it. Open the topic and choose "
                "Demonstrate. If you already know this material, mark it skipped "
                "instead -- skipping takes it out of the progress total without "
                "claiming it was demonstrated."
            )

        cls._reconcile_topic_state(topic)
        cls._stamp_transition_times(topic)

    # ======================================================= progress math

    @staticmethod
    def build_progress(topics: List[TopicState]) -> RoadmapProgress:
        counts: Dict[RoadmapTopicStatus, int] = defaultdict(int)
        for topic in topics:
            counts[topic.status] += 1

        # Skipped topics leave the denominator entirely -- material you already
        # know shouldn't pin the roadmap below 100% forever.
        countable = [t for t in topics if t.status != RoadmapTopicStatus.SKIPPED]
        completed = [t for t in countable if t.status == RoadmapTopicStatus.COMPLETED]

        completion_percentage: Optional[float] = None
        if countable:
            completion_percentage = round(len(completed) / len(countable) * 100, 1)

        # All-or-nothing: an hours figure derived from only those topics that
        # happen to carry an estimate is a confidently wrong number, so it is
        # reported only when every countable topic has one.
        hours_percentage: Optional[float] = None
        total_estimated_hours: Optional[float] = None
        completed_estimated_hours: Optional[float] = None

        if countable and all(t.estimated_hours is not None for t in countable):
            total_estimated_hours = round(sum(t.estimated_hours for t in countable), 2)
            completed_estimated_hours = round(sum(t.estimated_hours for t in completed), 2)
            if total_estimated_hours > 0:
                hours_percentage = round(completed_estimated_hours / total_estimated_hours * 100, 1)

        return RoadmapProgress(
            total_topics=len(topics),
            not_started_count=counts[RoadmapTopicStatus.NOT_STARTED],
            in_progress_count=counts[RoadmapTopicStatus.IN_PROGRESS],
            completed_count=counts[RoadmapTopicStatus.COMPLETED],
            skipped_count=counts[RoadmapTopicStatus.SKIPPED],
            completion_percentage=completion_percentage,
            hours_percentage=hours_percentage,
            total_estimated_hours=total_estimated_hours,
            completed_estimated_hours=completed_estimated_hours,
        )

    # ========================================================= serialisers

    def _associated_subject_ids(self, roadmap_ids: Iterable[int]) -> Dict[int, List[int]]:
        ids = list(roadmap_ids)
        if not ids:
            return {}
        out: Dict[int, List[int]] = defaultdict(list)
        rows = (
            self.db.query(RoadmapAssociation.roadmap_id, RoadmapAssociation.subject_id)
            .filter(RoadmapAssociation.roadmap_id.in_(ids), RoadmapAssociation.subject_id.isnot(None))
            .order_by(RoadmapAssociation.id)
            .all()
        )
        for roadmap_id, subject_id in rows:
            out[roadmap_id].append(subject_id)
        return out

    def _associated_anywhere(self, roadmap_id: int) -> bool:
        return self.db.query(RoadmapAssociation.id).filter(
            RoadmapAssociation.roadmap_id == roadmap_id
        ).first() is not None

    def status_here(self, roadmap_id: int, ctx: Optional[ContextRef], enrolment: Optional[RoadmapEnrolment],
                    associated_anywhere: Optional[bool] = None) -> Optional[str]:
        """What the roadmap is to this context (§6.3); None with no context. Also None
        for a roadmap that belongs to other contexts only: it isn't available here.

        A stopped enrolment is "archived" whether or not the roadmap is still associated
        here: unlinking archives the enrolment and removes the association, and the
        context's kept progress must stay findable, to restore, from its archived list."""
        if ctx is None:
            return None
        if enrolment is not None:
            return "active" if enrolment.archived_at is None else "archived"
        own = self._association_for(roadmap_id, ctx) is not None
        domain_id = self._parent_domain_id(ctx)
        inherited = domain_id is not None and self._association_for(
            roadmap_id, ContextRef("domain", domain_id)
        ) is not None
        if own or inherited:
            return "available" if own else "inherited"
        if associated_anywhere is None:
            associated_anywhere = self._associated_anywhere(roadmap_id)
        if not associated_anywhere:
            return "unassociated"
        return None

    def _summary_fields(self, roadmap: Roadmap, ctx: Optional[ContextRef],
                        enrolment: Optional[RoadmapEnrolment], associated: List[int]) -> dict:
        from app.services import content_pack_service

        linked_pack = content_pack_service.linked_pack_for_roadmap(self.db, roadmap, ctx)
        return dict(
            id=roadmap.id,
            title=roadmap.title,
            description=roadmap.description,
            source_filename=roadmap.source_filename,
            status_here=self.status_here(roadmap.id, ctx, enrolment),
            enrolment_id=enrolment.id if enrolment else None,
            associated_subject_ids=associated,
            start_date=enrolment.start_date if enrolment else None,
            weekly_hours_budget=enrolment.weekly_hours_budget if enrolment else None,
            created_at=roadmap.created_at,
            updated_at=roadmap.updated_at,
            linked_pack_id=linked_pack[0] if linked_pack else None,
            linked_pack_title=linked_pack[1] if linked_pack else None,
            linked_pack_version=linked_pack[2] if linked_pack else None,
        )

    def to_summary(
        self,
        roadmap: Roadmap,
        ctx: Optional[ContextRef],
        states: Optional[List[TopicState]] = None,
        phase_count: Optional[int] = None,
        associated: Optional[List[int]] = None,
    ) -> RoadmapSummaryResponse:
        enrolment = self._enrolment_for(roadmap.id, ctx)
        if states is None:
            states = self.states(roadmap.id, enrolment)
        if phase_count is None:
            phase_count = len(roadmap.phases)
        if associated is None:
            associated = self._associated_subject_ids([roadmap.id]).get(roadmap.id, [])
        return RoadmapSummaryResponse(
            **self._summary_fields(roadmap, ctx, enrolment, associated),
            phase_count=phase_count,
            progress=self.build_progress(states),
        )

    def to_detail(self, roadmap: Roadmap, ctx: Optional[ContextRef]) -> RoadmapDetailResponse:
        from app.services import content_pack_service

        enrolment = self._enrolment_for(roadmap.id, ctx)
        progress = self._progress_rows(enrolment)
        topics = self.repo.list_topics_ordered(roadmap.id)
        associated = self._associated_subject_ids([roadmap.id]).get(roadmap.id, [])
        fields = self._summary_fields(roadmap, ctx, enrolment, associated)
        alignments = (
            content_pack_service.get_pack_roadmap_alignments(fields["linked_pack_id"], fields["linked_pack_version"])
            if fields["linked_pack_id"]
            else {}
        )

        def to_response(t: RoadmapTopic) -> RoadmapTopicResponse:
            resp = topic_response(t, progress.get(t.id))
            # By title or the number the title states -- never by the topic's position.
            resp.mapped_chapters = content_pack_service.chapters_for_topic_title(alignments, t.title)
            return resp

        phases = [
            RoadmapPhaseResponse(
                id=phase.id,
                roadmap_id=phase.roadmap_id,
                name=phase.name,
                order_index=phase.order_index,
                topics=[to_response(t) for t in sorted(phase.topics, key=lambda t: (t.order_index, t.id))],
            )
            for phase in sorted(roadmap.phases, key=lambda p: (p.order_index, p.id))
        ]
        resources = [
            RoadmapResourceResponse.model_validate(r)
            for r in sorted(roadmap.resources, key=lambda r: (r.order_index, r.id))
        ]
        return RoadmapDetailResponse(
            **fields,
            phase_count=len(phases),
            progress=self.build_progress([TopicState(t, progress.get(t.id)) for t in topics]),
            phases=phases,
            resources=resources,
            sheets=self._build_sheets(roadmap, bool(topics), resources),
        )

    @staticmethod
    def _build_sheets(
        roadmap: Roadmap, has_topics: bool, resources: List[RoadmapResourceResponse],
    ) -> List[RoadmapSheet]:
        """
        The roadmap page's tabs. The layout stored at import wins, minus any
        resource entry whose resource has since gone; otherwise one is derived
        (a Syllabus, then each resource), so older and non-Excel roadmaps get
        the same shape.
        """
        stored = roadmap.sheet_layout
        if stored:
            live_ids = {r.id for r in resources}
            return [
                RoadmapSheet(**entry) for entry in stored
                if entry.get("kind") != "resource" or entry.get("resource_id") in live_ids
            ]
        if not has_topics and not resources:
            return []
        return [RoadmapSheet(name="Syllabus", kind="syllabus")] + [
            RoadmapSheet(name=r.title, kind="resource", resource_id=r.id) for r in resources
        ]

    # ============================================================== queries

    def list_roadmaps(
        self,
        ctx: Optional[ContextRef] = None,
        include_archived: bool = False,
        unassigned: bool = False,
    ) -> List[RoadmapSummaryResponse]:
        """The roadmaps a context can see, or the catalogue (§6.3).

        With a context: its own associations, those it inherits from its Domain,
        and definitions associated with no context at all (shown as not linked,
        never folded into it), each with `status_here`. Archived ones only with
        `include_archived`. Another context's roadmaps are not listed.

        With none: every definition (the catalogue), or with `unassigned`, only those
        associated with no context. No context is never "all contexts' progress":
        the catalogue carries no progress.
        """
        if unassigned and ctx is not None:
            raise InvalidExamStateException(
                "Ask for one preparation's roadmaps or for the unassigned ones, not both."
            )
        roadmaps = self.repo.list_roadmaps()
        if unassigned:
            any_association = self._roadmaps_with_associations()
            roadmaps = [r for r in roadmaps if r.id not in any_association]
            here = [(r, None, None) for r in roadmaps]
        else:
            here = self.visible_here(ctx, include_archived, roadmaps)
        associated = self._associated_subject_ids(r.id for r, _, _ in here)

        out: List[RoadmapSummaryResponse] = []
        phase_counts = self.repo.count_phases_for_roadmaps([r.id for r, _, _ in here])
        for roadmap, enrolment, _status in here:
            out.append(self.to_summary(
                roadmap, ctx, self.states(roadmap.id, enrolment), phase_counts.get(roadmap.id, 0),
                associated.get(roadmap.id, []),
            ))
        return out

    def _roadmaps_with_associations(self) -> set:
        return {rid for (rid,) in self.db.query(RoadmapAssociation.roadmap_id).distinct().all()}

    def visible_here(
        self,
        ctx: Optional[ContextRef],
        include_archived: bool = False,
        roadmaps: Optional[List[Roadmap]] = None,
    ) -> List[tuple]:
        """(roadmap, the context's enrolment or None, status_here) for every roadmap
        the context can see: the one rule list_roadmaps, search, Home and the read
        models share. With no context, every definition, with no enrolment."""
        if roadmaps is None:
            roadmaps = self.repo.list_roadmaps()
        if ctx is None:
            return [(r, None, None) for r in roadmaps]
        any_association = self._roadmaps_with_associations()
        enrolments = {
            e.roadmap_id: e
            for e in self.db.query(RoadmapEnrolment).filter(owned_by(RoadmapEnrolment, ctx)).all()
        }
        out = []
        for roadmap in roadmaps:
            enrolment = enrolments.get(roadmap.id)
            status = self.status_here(roadmap.id, ctx, enrolment, roadmap.id in any_association)
            if status is None or (status == "archived" and not include_archived):
                continue
            out.append((roadmap, enrolment, status))
        return out

    def active_enrolments(self, ctx: Optional[ContextRef] = None) -> List[RoadmapEnrolment]:
        """Active enrolments: the context's, or with none given, every context's (for
        all-preparations views such as Home's overview and the Profile)."""
        query = self.db.query(RoadmapEnrolment).filter(RoadmapEnrolment.archived_at.is_(None))
        if ctx is not None:
            query = query.filter(owned_by(RoadmapEnrolment, ctx))
        return query.order_by(RoadmapEnrolment.id).all()

    def get_roadmap_or_404(self, roadmap_id: int) -> Roadmap:
        roadmap = self.repo.get_roadmap(roadmap_id)
        if not roadmap:
            raise ResourceNotFoundException("Roadmap", roadmap_id)
        return roadmap

    def get_detail(self, roadmap_id: int, ctx: Optional[ContextRef] = None) -> RoadmapDetailResponse:
        return self.to_detail(self.get_roadmap_or_404(roadmap_id), ctx)

    # ============================================================ mutations

    def create_roadmap(self, req: RoadmapCreate) -> RoadmapDetailResponse:
        """A new definition. Created in a preparation, it is associated with it and
        started there, with the schedule given; otherwise it has no association, and
        a schedule (which belongs to a context) is refused."""
        ctx = self._track_or_none(req.subject_id)
        if ctx is None and (req.start_date is not None or req.weekly_hours_budget is not None):
            raise InvalidExamStateException(
                "A start date and weekly budget belong to a preparation. Choose one, or leave them empty."
            )
        try:
            roadmap = Roadmap(title=req.title, description=req.description)
            self.db.add(roadmap)
            self.db.flush()
            if ctx is not None:
                self.associate_and_enrol(roadmap.id, ctx, req.start_date, req.weekly_hours_budget)
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise
        return self.to_detail(self.repo.get_roadmap(roadmap.id), ctx)

    def _track_or_none(self, subject_id: Optional[int]) -> Optional[ContextRef]:
        if subject_id is None:
            return None
        from app.services.context_resolver import resolve

        return resolve(self.db, subject_id, None)

    def associate_and_enrol(self, roadmap_id: int, ctx: ContextRef, start_date=None,
                            weekly_hours_budget=None) -> RoadmapEnrolment:
        """Stage an association and an active enrolment for a new roadmap, uncommitted."""
        is_track = ctx.kind == "track"
        self.db.add(RoadmapAssociation(
            roadmap_id=roadmap_id,
            subject_id=ctx.id if is_track else None,
            learning_domain_id=None if is_track else ctx.id,
        ))
        enrolment = RoadmapEnrolment(
            roadmap_id=roadmap_id,
            subject_id=ctx.id if is_track else None,
            learning_domain_id=None if is_track else ctx.id,
            start_date=start_date,
            weekly_hours_budget=weekly_hours_budget,
        )
        self.db.add(enrolment)
        self.db.flush()
        return enrolment

    def update_roadmap(self, roadmap_id: int, req: RoadmapUpdate, ctx: Optional[ContextRef] = None) -> RoadmapDetailResponse:
        roadmap = self.get_roadmap_or_404(roadmap_id)
        for field, value in req.model_dump(exclude_unset=True).items():
            setattr(roadmap, field, value)
        self.repo.save(roadmap)
        return self.to_detail(self.repo.get_roadmap(roadmap_id), ctx)

    def _contexts_with_evidence(self, topic_ids: List[int]) -> List[str]:
        """The names of the contexts holding evidence on these topics (§6.6: progress
        beyond not started, demonstrations, reads or private sections), in any of their
        enrolments, archived ones included -- a stopped roadmap's work is kept work."""
        from app.models.learning_domain import LearningDomain
        from app.models.roadmap import SectionRead
        from app.models.subject import Subject

        sections = self.db.query(TopicGuideSection.id).filter(TopicGuideSection.topic_id.in_(topic_ids))
        enrolment_ids = {
            eid for query in (
                self.db.query(TopicProgress.enrolment_id).filter(
                    TopicProgress.topic_id.in_(topic_ids), TopicProgress.status != RoadmapTopicStatus.NOT_STARTED,
                ),
                self.db.query(TopicDemonstration.enrolment_id).filter(TopicDemonstration.topic_id.in_(topic_ids)),
                self.db.query(SectionRead.enrolment_id).filter(SectionRead.section_id.in_(sections)),
                self.db.query(TopicGuideSection.enrolment_id).filter(
                    TopicGuideSection.topic_id.in_(topic_ids), TopicGuideSection.enrolment_id.isnot(None),
                ),
            )
            for (eid,) in query.distinct().all()
        }
        if not enrolment_ids:
            return []
        contexts = {
            (sid, did) for sid, did in self.db.query(RoadmapEnrolment.subject_id, RoadmapEnrolment.learning_domain_id)
            .filter(RoadmapEnrolment.id.in_(enrolment_ids)).distinct().all()
        }
        names = []
        for sid, did in contexts:
            row = self.db.get(Subject, sid) if sid is not None else self.db.get(LearningDomain, did)
            names.append(row.name if row is not None else "a preparation")
        return sorted(names)

    def delete_topics_evidence(self, topic_ids: List[int], what: str = "This") -> None:
        """Stage the delete of every context's demonstrations and progress on these
        topics -- what RESTRICT protects -- so the topics themselves can go. Their
        sections and reads go with the topics (CASCADE).

        Refused (409, nothing deleted) when two or more contexts hold evidence on them:
        a delete asked for in one preparation must never take another's work with it
        (§6.6). Retire, which keeps everything, is the way out (phase B part 2); until
        then a learner can archive the roadmap to take it off their list."""
        if not topic_ids:
            return
        holders = self._contexts_with_evidence(topic_ids)
        if len(holders) > 1:
            raise ConflictException(
                f"{what} holds work in {', '.join(holders[:-1])} and {holders[-1]}, and deleting it would delete "
                "all of it. Nothing was deleted. Archive it instead to take it off your list; its progress is kept."
            )
        self.db.query(TopicDemonstration).filter(TopicDemonstration.topic_id.in_(topic_ids)).delete(
            synchronize_session=False
        )
        self.db.query(TopicProgress).filter(TopicProgress.topic_id.in_(topic_ids)).delete(
            synchronize_session=False
        )

    def delete_roadmap(self, roadmap_id: int) -> None:
        """Delete the definition and every context's work on it, explicitly: the
        demonstrations and progress, each enrolment's private sections, then the
        enrolments (their reads go with them), then the roadmap."""
        roadmap = self.get_roadmap_or_404(roadmap_id)
        try:
            self.delete_topics_evidence([t.id for t in roadmap.topics], "This roadmap")
            enrolment_ids = [
                eid for (eid,) in self.db.query(RoadmapEnrolment.id).filter(RoadmapEnrolment.roadmap_id == roadmap_id)
            ]
            if enrolment_ids:
                self.db.query(TopicGuideSection).filter(TopicGuideSection.enrolment_id.in_(enrolment_ids)).delete(
                    synchronize_session=False
                )
                self.db.query(RoadmapEnrolment).filter(RoadmapEnrolment.id.in_(enrolment_ids)).delete(
                    synchronize_session=False
                )
            self.db.flush()
            self.db.expire_all()
            self.db.delete(self.get_roadmap_or_404(roadmap_id))
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise

    def save_plan(self, roadmap_id: int, plan: RoadmapPlanUpdate, ctx: Optional[ContextRef] = None) -> RoadmapDetailResponse:
        """Title, the phases' names and order, and the context's schedule, in one write.

        The title and phases are the definition's; the start date and weekly budget
        are the enrolment's (decision 18), saved on `plan.enrolment_id`, which must
        be this roadmap's and this context's.

        What the plan editor saves. One transaction, because a plan half-saved --
        phases reordered but the removed one still there, or a removed phase gone
        with its topics not yet moved -- is a plan nobody made.

        Topic status is not touched here. Removing a phase moves its topics to the
        phase the learner chose and never deletes them: a topic's status, notes and
        demonstrations are evidence, and reshaping the plan is not a reason to lose
        any of it.
        """
        roadmap = self.get_roadmap_or_404(roadmap_id)
        enrolment = (
            self.require_enrolment(roadmap_id, plan.enrolment_id, ctx) if plan.enrolment_id is not None else None
        )
        if enrolment is None and (plan.start_date is not None or plan.weekly_hours_budget is not None):
            raise InvalidExamStateException(
                "A start date and weekly budget belong to a preparation working through this roadmap. "
                "Start it there first."
            )
        current = {phase.id: phase for phase in roadmap.phases}

        kept = [item.id for item in plan.phases if item.id is not None]
        removed = [removal.id for removal in plan.removed_phases]
        if len(set(kept)) != len(kept) or len(set(removed)) != len(removed) or set(kept) & set(removed):
            raise InvalidExamStateException("Each phase can be kept or removed once, not both.")
        if set(kept) | set(removed) != set(current):
            raise ConflictException(
                "This roadmap's phases changed after the editor opened it. Nothing was saved. "
                "Reload the editor to work on the current plan."
            )

        for removal in plan.removed_phases:
            holding = len(current[removal.id].topics)
            if holding and (removal.move_topics_to is None or removal.move_topics_to >= len(plan.phases)):
                noun = "topic" if holding == 1 else "topics"
                raise InvalidExamStateException(
                    f'"{current[removal.id].name}" holds {holding} {noun}. '
                    "Choose a phase to move them to before removing it."
                )

        try:
            roadmap.title = plan.title
            if enrolment is not None:
                enrolment.start_date = plan.start_date
                enrolment.weekly_hours_budget = plan.weekly_hours_budget

            ordered: List[RoadmapPhase] = []
            for position, item in enumerate(plan.phases):
                if item.id is None:
                    phase = RoadmapPhase(roadmap_id=roadmap.id, name=item.name, order_index=position)
                    self.db.add(phase)
                else:
                    phase = current[item.id]
                    phase.name = item.name
                    phase.order_index = position
                ordered.append(phase)
            self.db.flush()

            for removal in plan.removed_phases:
                source = current[removal.id]
                moving = sorted(source.topics, key=lambda t: (t.order_index, t.id))
                if moving:
                    destination = ordered[removal.move_topics_to]
                    # After whatever the destination already holds, in their own order.
                    position = max((t.order_index for t in destination.topics), default=-1) + 1
                    for topic in moving:
                        # Through the relationship, so the topic leaves the source's
                        # collection too and the phase's delete cascade cannot take it.
                        topic.phase = destination
                        topic.order_index = position
                        position += 1
                    self.db.flush()
                self.db.delete(source)

            self.db.commit()
        except Exception:
            self.db.rollback()
            raise

        self.db.expire_all()
        return self.to_detail(self.get_roadmap_or_404(roadmap_id), ctx)

    # -------------------------------------------------------------- phases

    def add_phase(self, roadmap_id: int, req: RoadmapPhaseCreate) -> RoadmapPhaseResponse:
        self.get_roadmap_or_404(roadmap_id)
        phase = RoadmapPhase(
            roadmap_id=roadmap_id,
            name=req.name,
            order_index=req.order_index if req.order_index is not None
            else self.repo.next_phase_order_index(roadmap_id),
        )
        saved = self.repo.add_phase(phase)
        return RoadmapPhaseResponse(
            id=saved.id, roadmap_id=saved.roadmap_id, name=saved.name,
            order_index=saved.order_index, topics=[],
        )

    def _get_phase_or_404(self, roadmap_id: int, phase_id: int) -> RoadmapPhase:
        phase = self.repo.get_phase(phase_id)
        if not phase or phase.roadmap_id != roadmap_id:
            raise ResourceNotFoundException("RoadmapPhase", phase_id)
        return phase

    def update_phase(self, roadmap_id: int, phase_id: int, req: RoadmapPhaseUpdate) -> RoadmapPhaseResponse:
        phase = self._get_phase_or_404(roadmap_id, phase_id)
        for field, value in req.model_dump(exclude_unset=True).items():
            setattr(phase, field, value)
        self.repo.save(phase)
        return RoadmapPhaseResponse(
            id=phase.id, roadmap_id=phase.roadmap_id, name=phase.name,
            order_index=phase.order_index,
            # The phase's shape: no context named here, so no progress.
            topics=[topic_response(t) for t in sorted(phase.topics, key=lambda t: (t.order_index, t.id))],
        )

    def delete_phase(self, roadmap_id: int, phase_id: int) -> None:
        phase = self._get_phase_or_404(roadmap_id, phase_id)
        try:
            self.delete_topics_evidence([t.id for t in phase.topics], "This phase")
            self.db.flush()
            self.db.delete(phase)
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise

    # -------------------------------------------------------------- topics

    def add_topic(self, roadmap_id: int, req: RoadmapTopicCreate) -> RoadmapTopicResponse:
        self.get_roadmap_or_404(roadmap_id)
        phase = self._get_phase_or_404(roadmap_id, req.phase_id)

        topic = RoadmapTopic(
            roadmap_id=roadmap_id,          # always derived from the phase's
            phase_id=phase.id,              # roadmap, never taken from input
            title=req.title,
            learning_objective=req.learning_objective,
            success_criteria=req.success_criteria,
            estimated_hours=req.estimated_hours,
            order_index=req.order_index if req.order_index is not None
            else self.repo.next_topic_order_index(phase.id),
        )
        return topic_response(self.repo.add_topic(topic))

    def _get_topic_or_404(self, roadmap_id: int, topic_id: int) -> RoadmapTopic:
        topic = self.repo.get_topic(topic_id)
        if not topic or topic.roadmap_id != roadmap_id:
            raise ResourceNotFoundException("RoadmapTopic", topic_id)
        return topic

    def update_topic(
        self, roadmap_id: int, topic_id: int, req: RoadmapTopicUpdate, ctx: Optional[ContextRef] = None,
    ) -> RoadmapTopicResponse:
        """Edit the topic's shared fields, which every context using the roadmap sees.
        A changed success criterion moves `criterion_revision` on; demonstrations
        keep the criterion they were graded against (decision 14)."""
        topic = self._get_topic_or_404(roadmap_id, topic_id)

        if req.phase_id is not None and req.phase_id != topic.phase_id:
            # Validate the destination belongs to the same roadmap, otherwise a
            # topic could be moved under another roadmap's phase and end up
            # with roadmap_id and phase_id pointing at different roadmaps.
            self._get_phase_or_404(roadmap_id, req.phase_id)

        data = req.model_dump(exclude_unset=True)
        if "success_criteria" in data and data["success_criteria"] != topic.success_criteria:
            topic.criterion_revision = (topic.criterion_revision or 1) + 1
        for field, value in data.items():
            if field in ("phase_id", "order_index", "title") and value is None:
                continue  # required columns: an explicit null changes nothing
            setattr(topic, field, value)
        saved = self.repo.save(topic)
        enrolment = self._enrolment_for(roadmap_id, ctx)
        return topic_response(saved, self._progress_rows(enrolment).get(topic_id))

    def _existing_progress(self, enrolment_id: int, topic_id: int) -> Optional[TopicProgress]:
        return (
            self.db.query(TopicProgress)
            .filter(TopicProgress.enrolment_id == enrolment_id, TopicProgress.topic_id == topic_id)
            .first()
        )

    def _progress_row(self, enrolment: RoadmapEnrolment, topic_id: int) -> TopicProgress:
        """This enrolment's row for the topic, created on the first write. Two first
        writes end as one row: the loser of the insert race uses the winner's."""
        row = self._existing_progress(enrolment.id, topic_id)
        if row is not None:
            return row
        row = TopicProgress(enrolment_id=enrolment.id, topic_id=topic_id,
                            status=RoadmapTopicStatus.NOT_STARTED, progress_percentage=0)
        savepoint = self.db.begin_nested()
        self.db.add(row)
        try:
            savepoint.commit()
        except IntegrityError:
            savepoint.rollback()
            row = self._existing_progress(enrolment.id, topic_id)
            if row is None:
                raise
        return row

    def update_progress(
        self, roadmap_id: int, enrolment_id: int, topic_id: int, ctx: Optional[ContextRef],
        req: TopicProgressUpdate,
    ) -> RoadmapTopicResponse:
        """One enrolment's progress on a topic (§6.4). Completion is earned by a
        demonstration, never set here."""
        enrolment = self.require_enrolment(roadmap_id, enrolment_id, ctx)
        topic = self._get_topic_or_404(roadmap_id, topic_id)
        row = self._progress_row(enrolment, topic_id)
        try:
            self._apply_progress_update(row, req)
        except InvalidExamStateException:
            # The requested fields are already on the in-memory row by the time it
            # refuses. Roll back so a refused "completed" can never ride along on a
            # later commit made with the same session.
            self.db.rollback()
            raise
        self.db.commit()
        self.db.refresh(row)
        return topic_response(topic, row)

    # ------------------------------------------------------------ resources

    def update_resource(
        self, roadmap_id: int, resource_id: int, req: RoadmapResourceUpdate,
    ) -> RoadmapResourceResponse:
        resource = self.repo.get_resource(resource_id)
        # A resource that exists but belongs to another roadmap is a 404 here,
        # the same as for topics: the URL names both, and they must agree.
        if not resource or resource.roadmap_id != roadmap_id:
            raise ResourceNotFoundException("RoadmapResource", resource_id)
        resource.purpose = req.purpose
        return RoadmapResourceResponse.model_validate(self.repo.save(resource))

    def list_reference_sheets(self, ctx: ContextRef) -> List[ReferenceSheetResponse]:
        """A context's reference sheets, for the Study Library: those of the roadmaps
        it has here (active, available or inherited -- not archived). An unassociated
        roadmap belongs to no context, and nothing is borrowed from another one."""
        visible = [
            s.id for s in self.list_roadmaps(ctx)
            if s.status_here in ("active", "available", "inherited")
        ]
        return [
            ReferenceSheetResponse(
                resource_id=rid, name=name, roadmap_id=roadmap_id, roadmap_title=roadmap_title,
            )
            for rid, name, roadmap_id, roadmap_title in self.repo.list_reference_sheets(visible)
        ]

    def delete_topic(self, roadmap_id: int, topic_id: int) -> None:
        """Delete a topic and every context's progress, demonstrations and reads on it."""
        topic = self._get_topic_or_404(roadmap_id, topic_id)
        try:
            self.delete_topics_evidence([topic.id], "This topic")
            self.db.flush()
            self.db.delete(topic)
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise

    # ------------------------------------------------------- demonstrations

    # Self-grade -> SM-2 quality. Mirrors the prototype's mapping: "not yet" is a
    # failed recall and resets the ladder, "partially" is a hard pass, "yes,
    # unprompted" is an easy one.
    _DEMONSTRATION_QUALITY = {"not_yet": 1, "partial": 3, "yes": 5}

    def list_demonstrations(
        self, roadmap_id: int, enrolment_id: int, topic_id: int, ctx: Optional[ContextRef],
    ) -> List[TopicDemonstrationResponse]:
        """This enrolment's attempts at the topic, newest first. Never another context's."""
        enrolment = self.require_enrolment(roadmap_id, enrolment_id, ctx)
        self._get_topic_or_404(roadmap_id, topic_id)
        rows = (
            self.db.query(TopicDemonstration)
            .filter(TopicDemonstration.topic_id == topic_id, TopicDemonstration.enrolment_id == enrolment.id)
            .order_by(TopicDemonstration.created_at.desc(), TopicDemonstration.id.desc())
            .all()
        )
        return [TopicDemonstrationResponse.model_validate(r) for r in rows]

    def record_demonstration(
        self, roadmap_id: int, enrolment_id: int, topic_id: int, ctx: Optional[ContextRef],
        req: TopicDemonstrationCreate,
    ) -> TopicDemonstrationResult:
        """Record an attempt, schedule the recheck, and move the topic accordingly.

        yes      -> completed. The only way a topic reaches completed.
        partial  -> in progress.
        not_yet  -> in progress -- including a topic that WAS completed, because
                    a failed recheck is new evidence that it cannot be done
                    unprompted any more, and the status has to say what the
                    evidence says.

        Progress percentage is left alone on partial and not_yet. The prototype
        sets 65% and 30%, but those are invented numbers -- nothing measured
        them -- and a figure without a source is exactly what plan section 37
        forbids. Completed sets 100 because that is what completed means.

        Routed through _reconcile_topic_state and _stamp_transition_times, the
        single write path for topic state, so a demonstration cannot leave a topic
        in a combination a PATCH could not.

        Owned by the enrolment, and it keeps the criterion as it reads now (decision
        14). The recheck ladder continues from this enrolment's own last attempt.
        """
        enrolment = self.require_enrolment(roadmap_id, enrolment_id, ctx)
        topic = self._get_topic_or_404(roadmap_id, topic_id)

        previous = (
            self.db.query(TopicDemonstration)
            .filter(TopicDemonstration.topic_id == topic_id, TopicDemonstration.enrolment_id == enrolment.id)
            .order_by(TopicDemonstration.created_at.desc(), TopicDemonstration.id.desc())
            .first()
        )
        from app.services.sm2_service import SM2Service

        repetition, interval_days, ease_factor = SM2Service.next_schedule(
            previous.repetition if previous else 0,
            previous.interval_days if previous else 1,
            previous.ease_factor if previous else 2.5,
            self._DEMONSTRATION_QUALITY[req.self_grade],
        )
        now = utc_now_naive()

        demonstration = TopicDemonstration(
            enrolment_id=enrolment.id,
            topic_id=topic.id,
            response_text=req.response_text,
            self_grade=req.self_grade,
            criterion_text=topic.success_criteria or "",
            criterion_revision=topic.criterion_revision or 1,
            repetition=repetition,
            interval_days=interval_days,
            ease_factor=ease_factor,
            next_recheck_at=now + timedelta(days=interval_days),
            created_at=now,
        )
        self.db.add(demonstration)

        row = self._progress_row(enrolment, topic.id)
        row.status = RoadmapTopicStatus.COMPLETED if req.self_grade == "yes" else RoadmapTopicStatus.IN_PROGRESS
        self._reconcile_topic_state(row)
        self._stamp_transition_times(row)

        self.db.commit()
        self.db.refresh(demonstration)
        self.db.refresh(row)
        return TopicDemonstrationResult(
            demonstration=TopicDemonstrationResponse.model_validate(demonstration),
            topic=topic_response(topic, row),
        )

    # ============================================================= schedule

    def enrolment_schedule(
        self, roadmap_id: int, enrolment_id: int, ctx: Optional[ContextRef],
        draft: Optional[Dict[str, object]] = None,
    ) -> RoadmapSchedule:
        return self.build_schedule(roadmap_id, self.require_enrolment(roadmap_id, enrolment_id, ctx), draft)

    def build_schedule(
        self,
        roadmap_id: int,
        enrolment: RoadmapEnrolment,
        draft: Optional[Dict[str, object]] = None,
    ) -> RoadmapSchedule:
        """
        Project a Gantt timeline from estimated hours and a weekly budget.

        The source material has no planned dates -- only estimates and actuals
        -- and nobody is going to hand-enter 45 date pairs, so the timeline is
        derived. Remaining work is projected forward from *today* rather than
        from the roadmap's original start date: as you slip, the chart should
        show where you will actually land instead of a forecast anchored to a
        date months in the past. Completed topics keep their real dates, so the
        past is history and the future is a live forecast.

        Every way this can fail to be computable returns a reason instead of a
        fabricated schedule.

        `draft` projects a start date and weekly budget that are not saved yet --
        what the plan editor shows while they are being typed -- through this same
        calculation, so the preview and the saved schedule cannot disagree. Its
        `start_date` and `weekly_hours_budget` are taken as given, a missing one
        meaning not set. Nothing is written.

        Per enrolment (decision 18): its start date, budget and progress.
        """
        roadmap = self.get_roadmap_or_404(roadmap_id)
        topics = self.states(roadmap_id, enrolment)
        start_date = draft.get("start_date") if draft is not None else enrolment.start_date
        weekly_hours_budget = (
            draft.get("weekly_hours_budget") if draft is not None else enrolment.weekly_hours_budget
        )

        # What a weekly budget divides: the estimated hours not yet done.
        hours_left = (
            round(sum(
                t.estimated_hours * (100 - t.progress_percentage) / 100.0
                for t in topics
                if t.estimated_hours is not None
                and t.status not in (RoadmapTopicStatus.COMPLETED, RoadmapTopicStatus.SKIPPED)
            ), 2)
            if any(t.estimated_hours is not None for t in topics)
            else None
        )

        phase_names = {p.id: p.name for p in roadmap.phases}

        def unavailable(reason: str) -> RoadmapSchedule:
            return RoadmapSchedule(
                schedule_available=False,
                reason=reason,
                start_date=start_date,
                weekly_hours_budget=weekly_hours_budget,
                remaining_estimated_hours=hours_left,
                unschedulable_topic_count=sum(
                    1 for t in topics
                    if t.estimated_hours is None and t.status != RoadmapTopicStatus.SKIPPED
                ),
            )

        if not topics:
            return unavailable("no_topics")
        if start_date is None:
            return unavailable("no_start_date")
        if not weekly_hours_budget or weekly_hours_budget <= 0:
            return unavailable("no_weekly_budget")
        if all(t.estimated_hours is None for t in topics):
            return unavailable("no_time_estimates")

        # Spread the weekly budget evenly rather than assuming a 5-day study
        # week -- guessing which days someone studies would be inventing detail
        # the roadmap never supplied.
        hours_per_day = weekly_hours_budget / 7.0

        today = local_today()
        cursor: date = max(start_date, today)

        items: List[RoadmapScheduleItem] = []
        unschedulable = 0

        for topic in topics:
            common = dict(
                topic_id=topic.topic.id,
                phase_id=topic.topic.phase_id,
                phase_name=phase_names.get(topic.topic.phase_id, ""),
                title=topic.topic.title,
                status=topic.status,
                estimated_hours=topic.estimated_hours,
            )

            if topic.status == RoadmapTopicStatus.SKIPPED:
                items.append(RoadmapScheduleItem(**common, schedule_status="skipped"))
                continue

            if topic.status == RoadmapTopicStatus.COMPLETED:
                # Already done: real dates when we have them, no bar when we
                # don't, and either way it consumes none of the future budget.
                items.append(RoadmapScheduleItem(
                    **common,
                    schedule_status="actual",
                    start=to_local_date(topic.started_at) if topic.started_at else None,
                    end=to_local_date(topic.completed_at) if topic.completed_at else None,
                ))
                continue

            if topic.estimated_hours is None:
                unschedulable += 1
                items.append(RoadmapScheduleItem(**common, schedule_status="unschedulable"))
                continue

            remaining_hours = topic.estimated_hours * (100 - topic.progress_percentage) / 100.0
            days = max(1, math.ceil(remaining_hours / hours_per_day)) if hours_per_day > 0 else 1

            # An in-progress topic is already underway, so anchor its bar to
            # when it actually started if that is earlier than the cursor.
            bar_start = cursor
            if topic.status == RoadmapTopicStatus.IN_PROGRESS and topic.started_at:
                bar_start = min(to_local_date(topic.started_at), cursor)

            bar_end = cursor + timedelta(days=days - 1)
            items.append(RoadmapScheduleItem(
                **common, schedule_status="projected", start=bar_start, end=bar_end,
            ))
            cursor = bar_end + timedelta(days=1)

        phases = self._aggregate_phase_schedule(roadmap, items)

        dated_ends = [i.end for i in items if i.end is not None]
        return RoadmapSchedule(
            schedule_available=True,
            reason=None,
            start_date=start_date,
            weekly_hours_budget=weekly_hours_budget,
            projected_end_date=max(dated_ends) if dated_ends else None,
            remaining_estimated_hours=hours_left,
            unschedulable_topic_count=unschedulable,
            items=items,
            phases=phases,
        )

    @staticmethod
    def _aggregate_phase_schedule(
        roadmap: Roadmap, items: List[RoadmapScheduleItem]
    ) -> List[RoadmapPhaseScheduleItem]:
        """Collapse topic bars into one bar per phase for the default view."""
        by_phase: Dict[int, List[RoadmapScheduleItem]] = defaultdict(list)
        for item in items:
            by_phase[item.phase_id].append(item)

        aggregated: List[RoadmapPhaseScheduleItem] = []
        for phase in sorted(roadmap.phases, key=lambda p: (p.order_index, p.id)):
            phase_items = by_phase.get(phase.id, [])
            starts = [i.start for i in phase_items if i.start]
            ends = [i.end for i in phase_items if i.end]

            if any(i.schedule_status == "projected" for i in phase_items):
                status = "projected"
            elif any(i.schedule_status == "actual" for i in phase_items):
                status = "actual"
            elif phase_items and all(i.schedule_status == "skipped" for i in phase_items):
                status = "skipped"
            else:
                status = "unschedulable"

            aggregated.append(RoadmapPhaseScheduleItem(
                phase_id=phase.id,
                phase_name=phase.name,
                start=min(starts) if starts else None,
                end=max(ends) if ends else None,
                schedule_status=status,
            ))
        return aggregated
