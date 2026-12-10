# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

from typing import Optional, List
from fastapi import APIRouter, Depends, Query, UploadFile, File, Form, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.interview_question import InterviewRoundType
from app.schemas.interview_question import (
    InterviewQuestionResponse,
    InterviewQuestionFilter,
    InterviewQuestionUpdate,
    InterviewQuestionImportResult,
    InterviewQuestionSourceSave,
    InterviewQuestionSourceSaveResult,
    GenerateInterviewQuestionRequest,
    RoundTypeInfo,
)
from app.services.context_resolver import ContextRef, resolve
from app.services.interview_question_service import InterviewQuestionService
from app.services.interview_question_import_service import InterviewQuestionImportService

router = APIRouter(prefix="/interview-questions", tags=["Interview Questions"])


@router.get("/round-types", response_model=List[RoundTypeInfo])
def list_round_types(db: Session = Depends(get_db)):
    service = InterviewQuestionService(db)
    return service.list_round_types()


@router.get("/categories", response_model=list)
def list_categories(round_type: Optional[InterviewRoundType] = None, db: Session = Depends(get_db)):
    service = InterviewQuestionService(db)
    return service.get_distinct_categories(round_type=round_type.value if round_type else None)


@router.post("/generate", response_model=InterviewQuestionResponse)
def generate_question(req: GenerateInterviewQuestionRequest, db: Session = Depends(get_db)):
    service = InterviewQuestionService(db)
    return service.generate_question(req)


@router.post("/import", response_model=InterviewQuestionImportResult)
async def import_questions(
    default_round_type: InterviewRoundType = Form(...),
    default_category: Optional[str] = Form(None),
    file: Optional[UploadFile] = File(None),
    text: Optional[str] = Form(None),
    db: Session = Depends(get_db),
):
    if file is not None:
        content_bytes = await file.read()
        filename = file.filename or "upload.txt"
    elif text:
        content_bytes = text.encode("utf-8")
        filename = "pasted.txt"
    else:
        from fastapi import HTTPException
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Provide either a file or pasted text to import.")

    service = InterviewQuestionImportService(db)
    return service.parse_and_import(content_bytes, filename, default_round_type, default_category)


@router.put("/by-source", response_model=InterviewQuestionSourceSaveResult)
def save_question_from_source(req: InterviewQuestionSourceSave, db: Session = Depends(get_db)):
    """Save a question from built-in content; saving the same source again updates it."""
    service = InterviewQuestionService(db)
    return service.save_from_source(req)


@router.get("", response_model=dict)
def list_questions(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    round_type: Optional[InterviewRoundType] = None,
    category: Optional[str] = None,
    keyword: Optional[str] = None,
    subject_id: Optional[int] = Query(
        None,
        description="This preparation's own questions. Omitted: the shared library -- the questions that belong "
                    "to no preparation, never every preparation's.",
    ),
    source_ref: Optional[str] = None,
    learning_domain_id: Optional[int] = Query(
        None, description="This Domain's own answers (its Say-it list). Never with subject_id.",
    ),
    db: Session = Depends(get_db),
):
    if subject_id is not None and learning_domain_id is not None:
        resolve(db, subject_id, learning_domain_id)  # the 400
    if learning_domain_id is not None:
        resolve(db, None, learning_domain_id)  # an unknown Domain is a 404
    filter_params = InterviewQuestionFilter(
        round_type=round_type, category=category, keyword=keyword,
        subject_id=subject_id, learning_domain_id=learning_domain_id, source_ref=source_ref,
    )
    service = InterviewQuestionService(db)
    return service.list_questions(skip=skip, limit=limit, filter_params=filter_params)


@router.get("/{question_id}", response_model=InterviewQuestionResponse)
def get_question(
    question_id: int,
    subject_id: Optional[int] = Query(
        None,
        description="The preparation asking. It reaches the shared library and its own questions; "
                    "omitted, the shared library only. Another preparation's question is a 404, like an unknown id.",
    ),
    learning_domain_id: Optional[int] = Query(None, description="The Domain asking, instead. Never both."),
    db: Session = Depends(get_db),
):
    if subject_id is not None and learning_domain_id is not None:
        resolve(db, subject_id, learning_domain_id)  # the 400
    service = InterviewQuestionService(db)
    return service.get_question(question_id, ContextRef.domain(learning_domain_id) or subject_id)


@router.put("/{question_id}", response_model=InterviewQuestionResponse)
def update_question(
    question_id: int,
    req: InterviewQuestionUpdate,
    subject_id: Optional[int] = Query(
        None,
        description="The preparation asking. It reaches the shared library and its own questions; "
                    "omitted, the shared library only. Another preparation's question is a 404, like an unknown id.",
    ),
    db: Session = Depends(get_db),
):
    service = InterviewQuestionService(db)
    return service.update_question(question_id, req, subject_id)


@router.delete("/{question_id}", status_code=status.HTTP_200_OK)
def delete_question(
    question_id: int,
    subject_id: Optional[int] = Query(
        None,
        description="The preparation asking. It reaches the shared library and its own questions; "
                    "omitted, the shared library only. Another preparation's question is a 404, like an unknown id.",
    ),
    db: Session = Depends(get_db),
):
    service = InterviewQuestionService(db)
    service.delete_question(question_id, subject_id)
    return {"status": "success", "deleted_id": question_id}
