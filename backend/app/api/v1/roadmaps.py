# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

from datetime import date
from typing import Annotated, List, Optional
from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.roadmap import (
    RoadmapCreate, RoadmapUpdate, RoadmapPlanUpdate, RoadmapPlanDates, RoadmapSummaryResponse, RoadmapDetailResponse,
    RoadmapEnrolmentResponse, RoadmapAssociationResponse,
    RoadmapPhaseCreate, RoadmapPhaseUpdate, RoadmapPhaseResponse,
    RoadmapTopicCreate, RoadmapTopicUpdate, RoadmapTopicResponse, TopicProgressUpdate,
    RoadmapResourceResponse, RoadmapResourceUpdate, ReferenceSheetResponse,
    RoadmapSchedule, RoadmapImportPreview, RoadmapImportConfirm, RoadmapImportResult,
    TopicDemonstrationCreate, TopicDemonstrationResponse, TopicDemonstrationResult,
    TopicGuideDraftResult, TopicGuideResponse, TopicGuideSectionResponse,
    TopicGuideSectionCreate, TopicGuideSectionUpdate, CurriculumDeletePreview,
    CourseLessonRelabelApply, CourseLessonRelabelPreview, CourseLessonRelabelRequest, CourseLessonRelabelResult,
    TopicTitleRepairPreview, TopicTitleRepairResult,
)
from app.services.context_resolver import Context, require_writable, resolve
from app.services.roadmap_service import RoadmapService
from app.services.roadmap_import_service import RoadmapImportService
from app.services.topic_guide_service import TopicGuideService
from app.services.topic_title_repair_service import TopicTitleRepairService

router = APIRouter(prefix="/roadmaps", tags=["Learning Roadmaps"])


def context(
    subject_id: Annotated[Optional[int], Query(
        description="The Track (preparation) asking. Its enrolment's progress is what comes back.",
    )] = None,
    learning_domain_id: Annotated[Optional[int], Query(
        description="The Domain asking, instead of a Track. Both given: 400.",
    )] = None,
    db: Session = Depends(get_db),
) -> Optional[Context]:
    """The context a request names (Domains spec §5). None means no context -- never all."""
    return resolve(db, subject_id, learning_domain_id)


def writing_context(ctx: Optional[Context] = Depends(context)) -> Optional[Context]:
    """A context that may be written to: a tombstoned Domain is read-only (409)."""
    require_writable(ctx)
    return ctx


def required_context(ctx: Optional[Context] = Depends(writing_context)) -> Context:
    """Associations and enrolments always belong to a context."""
    if ctx is None:
        from app.core.exceptions import InvalidExamStateException

        raise InvalidExamStateException("Name the preparation (subject_id) this is for.")
    return ctx


# ---------------------------------------------------------------- import
# Registered before the "/{roadmap_id}" routes below. FastAPI matches in
# declaration order, so a literal path that could otherwise be shadowed by a
# parameterised one has to come first -- the same ordering convention the
# other routers in this package follow.

@router.post("/import/validate", response_model=RoadmapImportPreview)
async def validate_roadmap_import(file: UploadFile = File(...), db: Session = Depends(get_db)):
    content = await file.read()
    return RoadmapImportService(db).build_preview(file.filename, content)


@router.post("/import/confirm", response_model=RoadmapImportResult, status_code=status.HTTP_201_CREATED)
def confirm_roadmap_import(req: RoadmapImportConfirm, db: Session = Depends(get_db)):
    """Create the roadmap. With `subject_id` it is associated with that preparation and
    started there, carrying the workbook's progress and the schedule given."""
    return RoadmapImportService(db).commit(req)


# -------------------------------------------------------------- roadmaps

# Also a literal path, so it stays above "/{roadmap_id}".
@router.get("/reference-sheets", response_model=List[ReferenceSheetResponse])
def list_reference_sheets(
    subject_id: Optional[int] = Query(None, description="The preparation whose reference sheets to list."),
    learning_domain_id: Optional[int] = Query(None, description="Or the Domain's (never both)."),
    db: Session = Depends(get_db),
):
    """One context's reference sheets (not its plan sheets), across the roadmaps
    it has (active, available or inherited) -- what the Study Library lists. One
    request, so the library need not fetch every roadmap's detail to find them."""
    ctx = resolve(db, subject_id, learning_domain_id)
    if ctx is None:
        from fastapi import HTTPException

        raise HTTPException(status_code=422, detail="Name the preparation or Domain whose reference sheets to list.")
    return RoadmapService(db).list_reference_sheets(ctx)


@router.get("", response_model=List[RoadmapSummaryResponse])
def list_roadmaps(
    include_archived: bool = Query(False, description="Include roadmaps whose enrolment here is archived."),
    unassigned: bool = Query(
        False,
        description=(
            "Return only the roadmaps associated with no context. A screen with no "
            "preparation chosen asks for these, never for every preparation's."
        ),
    ),
    include_retired: bool = Query(
        False, description="Include retired roadmaps (hidden from active lists, kept, read-only).",
    ),
    ctx: Optional[Context] = Depends(context),
    db: Session = Depends(get_db),
):
    """With a context: its roadmaps (own, inherited from its Domain, and those
    associated with no context), each with `status_here` and that context's
    progress. With none: the catalogue of definitions, with no progress."""
    return RoadmapService(db).list_roadmaps(
        ctx, include_archived=include_archived, unassigned=unassigned, include_retired=include_retired,
    )


@router.post("", response_model=RoadmapDetailResponse, status_code=status.HTTP_201_CREATED)
def create_roadmap(req: RoadmapCreate, db: Session = Depends(get_db)):
    return RoadmapService(db).create_roadmap(req)


@router.get("/{roadmap_id}", response_model=RoadmapDetailResponse)
def get_roadmap(roadmap_id: int, ctx: Optional[Context] = Depends(context), db: Session = Depends(get_db)):
    """The definition, with the asking context's enrolment and progress, if any."""
    return RoadmapService(db).get_detail(roadmap_id, ctx)


@router.put("/{roadmap_id}", response_model=RoadmapDetailResponse)
def update_roadmap(
    roadmap_id: int, req: RoadmapUpdate, ctx: Optional[Context] = Depends(writing_context),
    db: Session = Depends(get_db),
):
    """The definition's title and description, which every context using it sees."""
    return RoadmapService(db).update_roadmap(roadmap_id, req, ctx)


@router.get("/{roadmap_id}/delete-preview", response_model=CurriculumDeletePreview)
def preview_roadmap_delete(roadmap_id: int, db: Session = Depends(get_db)):
    """What deleting the roadmap would remove in each context. Changes nothing."""
    return RoadmapService(db).delete_preview(roadmap_id)


@router.delete("/{roadmap_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_roadmap(
    roadmap_id: int,
    confirm_name: Annotated[Optional[str], Query(
        description="Its name, typed exactly. Needed only when a context holds work on it (§6.6).",
    )] = None,
    ctx: Optional[Context] = Depends(writing_context),
    db: Session = Depends(get_db),
):
    """Delete the definition. With work on it in any context, refused (409, nothing
    deleted) unless its name is typed: Retire keeps everything instead."""
    RoadmapService(db).delete_roadmap(roadmap_id, confirm_name, ctx)


@router.post("/{roadmap_id}/retire", response_model=RoadmapDetailResponse)
def retire_roadmap(roadmap_id: int, ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db)):
    """Hide the roadmap from every active view, read-only, keeping all its work."""
    return RoadmapService(db).retire_roadmap(roadmap_id, ctx)


@router.post("/{roadmap_id}/restore", response_model=RoadmapDetailResponse)
def restore_roadmap(roadmap_id: int, ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db)):
    """Bring a retired roadmap back with everything it had."""
    return RoadmapService(db).restore_roadmap(roadmap_id, ctx)


@router.put("/{roadmap_id}/plan", response_model=RoadmapDetailResponse)
def save_roadmap_plan(
    roadmap_id: int, req: RoadmapPlanUpdate, ctx: Optional[Context] = Depends(writing_context),
    db: Session = Depends(get_db),
):
    """The plan editor's save: title and every phase's name and position, with
    removed phases' topics moved where the learner chose, and -- on `enrolment_id`,
    which must be this context's -- the start date and weekly budget. All of it or
    none of it."""
    return RoadmapService(db).save_plan(roadmap_id, req, ctx)


# ------------------------------------------------- associations and enrolments

@router.post("/{roadmap_id}/associations", response_model=RoadmapAssociationResponse,
             status_code=status.HTTP_201_CREATED)
def associate_roadmap(roadmap_id: int, ctx: Context = Depends(required_context), db: Session = Depends(get_db)):
    """Make the roadmap available in a context. Repeating it is harmless."""
    return RoadmapService(db).associate(roadmap_id, ctx)


@router.delete("/{roadmap_id}/associations", status_code=status.HTTP_204_NO_CONTENT)
def unassociate_roadmap(roadmap_id: int, ctx: Context = Depends(required_context), db: Session = Depends(get_db)):
    """Make it unavailable there. Its enrolment there is archived, never deleted."""
    RoadmapService(db).unassociate(roadmap_id, ctx)


@router.post("/{roadmap_id}/enrolments", response_model=RoadmapEnrolmentResponse)
def start_roadmap_here(roadmap_id: int, ctx: Context = Depends(required_context), db: Session = Depends(get_db)):
    """Start here: create this context's enrolment, or restore its archived one
    with everything it had. Two concurrent requests end as one enrolment."""
    return RoadmapService(db).start_here(roadmap_id, ctx)


@router.delete("/{roadmap_id}/enrolments/{enrolment_id}", response_model=RoadmapEnrolmentResponse)
def deactivate_roadmap_enrolment(
    roadmap_id: int, enrolment_id: int, ctx: Optional[Context] = Depends(writing_context),
    db: Session = Depends(get_db),
):
    """Archive the enrolment (deactivate). Nothing on it is deleted."""
    return RoadmapService(db).deactivate(roadmap_id, enrolment_id, ctx)


@router.put("/{roadmap_id}/enrolments/{enrolment_id}/plan-dates", response_model=RoadmapEnrolmentResponse)
def set_roadmap_plan_dates(
    roadmap_id: int, enrolment_id: int, req: RoadmapPlanDates,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    """This context's start date and weekly budget for the roadmap."""
    return RoadmapService(db).set_plan_dates(roadmap_id, enrolment_id, ctx, req)


@router.get("/{roadmap_id}/enrolments/{enrolment_id}/schedule", response_model=RoadmapSchedule)
def get_roadmap_schedule(
    roadmap_id: int,
    enrolment_id: int,
    draft: Annotated[bool, Query(
        description=(
            "Project the start date and weekly budget given here instead of the saved ones, "
            "without saving them. A missing one counts as not set."
        ),
    )] = False,
    start_date: Annotated[Optional[date], Query()] = None,
    weekly_hours_budget: Annotated[Optional[float], Query(gt=0, le=168)] = None,
    ctx: Optional[Context] = Depends(context),
    db: Session = Depends(get_db),
):
    service = RoadmapService(db)
    if draft:
        return service.enrolment_schedule(
            roadmap_id, enrolment_id, ctx,
            draft={"start_date": start_date, "weekly_hours_budget": weekly_hours_budget},
        )
    return service.enrolment_schedule(roadmap_id, enrolment_id, ctx)


@router.patch("/{roadmap_id}/enrolments/{enrolment_id}/topics/{topic_id}", response_model=RoadmapTopicResponse)
def update_topic_progress(
    roadmap_id: int, enrolment_id: int, topic_id: int, req: TopicProgressUpdate,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    """One enrolment's progress on a topic: status, percentage, notes. PATCH: the UI
    sends one field -- usually just `status` -- and the others stay as they are.
    Completion is earned by a demonstration, never set here."""
    return RoadmapService(db).update_progress(roadmap_id, enrolment_id, topic_id, ctx, req)


@router.get(
    "/{roadmap_id}/enrolments/{enrolment_id}/topics/{topic_id}/demonstrations",
    response_model=List[TopicDemonstrationResponse],
)
def list_demonstrations(
    roadmap_id: int, enrolment_id: int, topic_id: int,
    ctx: Optional[Context] = Depends(context), db: Session = Depends(get_db),
):
    """This enrolment's attempts at the topic, newest first. The newest carries the recheck date."""
    return RoadmapService(db).list_demonstrations(roadmap_id, enrolment_id, topic_id, ctx)


@router.post(
    "/{roadmap_id}/enrolments/{enrolment_id}/topics/{topic_id}/demonstrations",
    response_model=TopicDemonstrationResult,
    status_code=status.HTTP_201_CREATED,
)
def record_demonstration(
    roadmap_id: int, enrolment_id: int, topic_id: int, req: TopicDemonstrationCreate,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    """Demonstrate a topic against its success criterion, in this enrolment.

    The only way a topic becomes completed. `self_grade` is "yes" (completed),
    "partial" or "not_yet" (in progress -- including a completed topic whose
    recheck failed). The demonstration keeps the criterion as it reads now.
    """
    return RoadmapService(db).record_demonstration(roadmap_id, enrolment_id, topic_id, ctx, req)


# ------------------------------------------------------------- resources

@router.patch("/{roadmap_id}/resources/{resource_id}", response_model=RoadmapResourceResponse)
def update_resource(
    roadmap_id: int, resource_id: int, req: RoadmapResourceUpdate,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    """Change what an extra sheet is for: "reference" (shared with every context,
    also in the Study Library) or "plan" (this context's own, Roadmaps only)."""
    return RoadmapService(db).update_resource(roadmap_id, resource_id, req, ctx)


# ---------------------------------------------------------------- phases

@router.post("/{roadmap_id}/phases", response_model=RoadmapPhaseResponse, status_code=status.HTTP_201_CREATED)
def add_phase(
    roadmap_id: int, req: RoadmapPhaseCreate,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    return RoadmapService(db).add_phase(roadmap_id, req, ctx)


@router.put("/{roadmap_id}/phases/{phase_id}", response_model=RoadmapPhaseResponse)
def update_phase(
    roadmap_id: int, phase_id: int, req: RoadmapPhaseUpdate,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    """Rename or move a phase, based on its current `revision` (409 otherwise)."""
    return RoadmapService(db).update_phase(roadmap_id, phase_id, req, ctx)


@router.get("/{roadmap_id}/phases/{phase_id}/delete-preview", response_model=CurriculumDeletePreview)
def preview_phase_delete(roadmap_id: int, phase_id: int, db: Session = Depends(get_db)):
    return RoadmapService(db).delete_preview(roadmap_id, phase_id=phase_id)


@router.delete("/{roadmap_id}/phases/{phase_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_phase(
    roadmap_id: int, phase_id: int,
    confirm_name: Annotated[Optional[str], Query(
        description="Its name, typed exactly. Needed only when a context holds work on it (§6.6).",
    )] = None,
    ctx: Optional[Context] = Depends(writing_context),
    db: Session = Depends(get_db),
):
    RoadmapService(db).delete_phase(roadmap_id, phase_id, confirm_name, ctx)


# ---------------------------------------------------------------- topics

@router.post("/{roadmap_id}/topics", response_model=RoadmapTopicResponse, status_code=status.HTTP_201_CREATED)
def add_topic(
    roadmap_id: int, req: RoadmapTopicCreate,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    return RoadmapService(db).add_topic(roadmap_id, req, ctx)


@router.patch("/{roadmap_id}/topics/{topic_id}", response_model=RoadmapTopicResponse)
def update_topic(
    roadmap_id: int, topic_id: int, req: RoadmapTopicUpdate,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    """The topic's shared fields -- title, objective, criterion, hours, phase --
    which every context using the roadmap sees. Progress is per enrolment:
    PATCH .../enrolments/{enrolment_id}/topics/{topic_id}. The response carries the
    asking context's progress. Based on the topic's current `revision` (409
    otherwise)."""
    return RoadmapService(db).update_topic(roadmap_id, topic_id, req, ctx)


@router.post("/{roadmap_id}/topics/{topic_id}/retire", response_model=RoadmapTopicResponse)
def retire_topic(
    roadmap_id: int, topic_id: int,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    """Take the topic out of progress, schedules and "next topic" everywhere,
    keeping every context's work on it."""
    return RoadmapService(db).retire_topic(roadmap_id, topic_id, ctx)


@router.post("/{roadmap_id}/topics/{topic_id}/restore", response_model=RoadmapTopicResponse)
def restore_topic(
    roadmap_id: int, topic_id: int,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    """Bring a retired topic back with everything it had."""
    return RoadmapService(db).restore_topic(roadmap_id, topic_id, ctx)


@router.get("/{roadmap_id}/topics/{topic_id}/delete-preview", response_model=CurriculumDeletePreview)
def preview_topic_delete(roadmap_id: int, topic_id: int, db: Session = Depends(get_db)):
    return RoadmapService(db).delete_preview(roadmap_id, topic_id=topic_id)


# ---------------------------------------------------------- study guide

# ------------------------------------------------- learner-triggered repairs
# Each is a preview that changes nothing, then an apply the learner confirms. The
# apply recomputes the plan and refuses if it is not the one previewed.

@router.post("/{roadmap_id}/title-repair/preview", response_model=TopicTitleRepairPreview)
async def preview_title_repair(roadmap_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Topics titled with a bare number, and the names the roadmap's workbook gives them."""
    return TopicTitleRepairService(db).preview(roadmap_id, file.filename, await file.read())


@router.post("/{roadmap_id}/title-repair/apply", response_model=TopicTitleRepairResult)
async def apply_title_repair(
    roadmap_id: int,
    file: UploadFile = File(...),
    topic_ids: str = Form(..., description="The previewed topic ids, comma separated."),
    ctx: Optional[Context] = Depends(writing_context),
    db: Session = Depends(get_db),
):
    """Rename exactly the previewed topics. Only titles change; each is logged."""
    ids = [int(part) for part in topic_ids.split(",") if part.strip().isdigit()]
    return TopicTitleRepairService(db).apply(roadmap_id, file.filename, await file.read(), ids, ctx)


@router.post("/{roadmap_id}/guide/course-lessons/preview", response_model=CourseLessonRelabelPreview)
def preview_course_lessons(roadmap_id: int, req: CourseLessonRelabelRequest, db: Session = Depends(get_db)):
    """Which "Written by you" sections are, word for word, the course lessons supplied."""
    return TopicGuideService(db).preview_course_relabel(roadmap_id, req)


@router.post("/{roadmap_id}/guide/course-lessons/apply", response_model=CourseLessonRelabelResult)
def apply_course_lessons(
    roadmap_id: int, req: CourseLessonRelabelApply,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    """Relabel the confirmed matches as course lessons. Only their source changes."""
    return TopicGuideService(db).apply_course_relabel(roadmap_id, req, ctx)


@router.get("/{roadmap_id}/topics/{topic_id}/guide", response_model=TopicGuideResponse)
def get_topic_guide(
    roadmap_id: int, topic_id: int, ctx: Optional[Context] = Depends(context), db: Session = Depends(get_db),
):
    """The topic's study guide as the asking context sees it -- the shared sections
    and its own private ones, with its reads -- and whether an AI draft can be made."""
    return TopicGuideService(db).get_guide(roadmap_id, topic_id, ctx)


@router.post("/{roadmap_id}/topics/{topic_id}/guide/draft", response_model=TopicGuideDraftResult)
def draft_topic_guide(
    roadmap_id: int, topic_id: int, ctx: Optional[Context] = Depends(writing_context),
    db: Session = Depends(get_db),
):
    """Ask the configured AI to draft sections, appended to any that exist.

    Returns 200 in every case, with `status` saying what happened: "drafted",
    "unavailable" (no provider -- nothing saved) or "failed" (nothing usable came
    back -- nothing saved). Never invents content.
    """
    return TopicGuideService(db).draft_with_ai(roadmap_id, topic_id, ctx)


@router.post(
    "/{roadmap_id}/topics/{topic_id}/guide/sections",
    response_model=TopicGuideSectionResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_topic_guide_section(
    roadmap_id: int, topic_id: int, req: TopicGuideSectionCreate,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    """A new section. With `enrolment_id` (this context's), a section the learner
    writes is private to it; without, it belongs to the definition."""
    return TopicGuideService(db).add_section(roadmap_id, topic_id, req, ctx)


@router.put(
    "/{roadmap_id}/topics/{topic_id}/guide/sections/{section_id}",
    response_model=TopicGuideSectionResponse,
)
def update_topic_guide_section(
    roadmap_id: int, topic_id: int, section_id: int, req: TopicGuideSectionUpdate,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    """Edit a section, based on its current `revision` (409 otherwise). A shared one
    is edited for every context; another context's private section is a 404."""
    return TopicGuideService(db).update_section(roadmap_id, topic_id, section_id, req, ctx)


@router.post(
    "/{roadmap_id}/topics/{topic_id}/guide/sections/{section_id}/share",
    response_model=TopicGuideSectionResponse,
)
def share_topic_guide_section(
    roadmap_id: int, topic_id: int, section_id: int,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    """Share a private section with every context using the roadmap. It keeps its
    "Written by you" label. Can't be undone in v1 (Issue 2)."""
    return TopicGuideService(db).share_section(roadmap_id, topic_id, section_id, ctx)


@router.delete(
    "/{roadmap_id}/topics/{topic_id}/guide/sections/{section_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_topic_guide_section(
    roadmap_id: int, topic_id: int, section_id: int,
    ctx: Optional[Context] = Depends(writing_context), db: Session = Depends(get_db),
):
    TopicGuideService(db).delete_section(roadmap_id, topic_id, section_id, ctx)


@router.put(
    "/{roadmap_id}/enrolments/{enrolment_id}/sections/{section_id}/read",
    response_model=TopicGuideSectionResponse,
)
def mark_topic_guide_section_read(
    roadmap_id: int, enrolment_id: int, section_id: int,
    read: bool = Query(True, description="True to mark read, false to undo."),
    ctx: Optional[Context] = Depends(writing_context),
    db: Session = Depends(get_db),
):
    """Record that this enrolment read a section, or undo it. Per enrolment: another
    context's read is its own. Not evidence -- completion is still earned by
    demonstration."""
    return TopicGuideService(db).set_read(roadmap_id, enrolment_id, section_id, read, ctx)


@router.delete("/{roadmap_id}/topics/{topic_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_topic(
    roadmap_id: int, topic_id: int,
    confirm_name: Annotated[Optional[str], Query(
        description="Its name, typed exactly. Needed only when a context holds work on it (§6.6).",
    )] = None,
    ctx: Optional[Context] = Depends(writing_context),
    db: Session = Depends(get_db),
):
    """Delete a topic. With work on it in any context, refused (409, nothing deleted)
    unless its name is typed: Retire keeps everything instead."""
    RoadmapService(db).delete_topic(roadmap_id, topic_id, confirm_name, ctx)
