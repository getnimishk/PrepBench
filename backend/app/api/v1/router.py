# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

from fastapi import APIRouter
from app.api.v1 import review, questions, exams, analytics, imports, export, settings, system_design, design_review, subjects, home, recordings, interview_questions, roadmaps, llm, learning, spaced, interview_sessions, system, notifications, search, profile, content_packs, roles, lab_lakehouse, workspace, learning_domains, exam_sittings

api_router = APIRouter()

api_router.include_router(questions.router)
api_router.include_router(exams.router)
api_router.include_router(analytics.router)
api_router.include_router(imports.router)
api_router.include_router(export.router)
api_router.include_router(settings.router)
api_router.include_router(system_design.router)
api_router.include_router(design_review.router)
api_router.include_router(subjects.router)
api_router.include_router(review.router)
api_router.include_router(home.router)
api_router.include_router(recordings.router)
api_router.include_router(interview_questions.router)
api_router.include_router(roadmaps.router)
api_router.include_router(llm.router)
api_router.include_router(learning.router)
api_router.include_router(spaced.router)
api_router.include_router(interview_sessions.router)
api_router.include_router(system.router)
api_router.include_router(notifications.router)
api_router.include_router(search.router)
api_router.include_router(profile.router)
api_router.include_router(content_packs.router)
api_router.include_router(roles.router)
api_router.include_router(lab_lakehouse.router)
api_router.include_router(workspace.router)
api_router.include_router(learning_domains.router)
api_router.include_router(exam_sittings.router)
