# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""A roadmap's timeline, projected from estimated hours and a weekly budget. No database, no clock:
RoadmapService.build_schedule reads the roadmap and passes the learner's own day as `today`."""

import math
from collections import defaultdict
from datetime import date, timedelta
from typing import TYPE_CHECKING, Dict, List, Optional

from app.core.timeutils import to_local_date
from app.models.roadmap import Roadmap, RoadmapTopicStatus
from app.schemas.roadmap import RoadmapPhaseScheduleItem, RoadmapSchedule, RoadmapScheduleItem

if TYPE_CHECKING:
    from app.services.roadmap_service import TopicState


def project_schedule(
    roadmap: Roadmap, topics: "List[TopicState]", start_date: Optional[date],
    weekly_hours_budget: Optional[float], today: date,
) -> RoadmapSchedule:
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

    phases = _aggregate_phase_schedule(roadmap, items)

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
