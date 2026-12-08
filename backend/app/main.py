# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.database import prepare_database, SessionLocal
from app.core.chunked_body import ChunkedBodyMiddleware
from app.api.v1.router import api_router
from app.core.logging_config import logger
from app.utils.seed_system_design_prompts import seed_system_design_prompts
from app.utils.seed_interview_questions import seed_interview_questions
from app.utils.seed_design_reviews import seed_design_reviews
from app.utils.seed_subjects import seed_subjects
from app.utils.reconcile_evidence import reconcile_session_kinds
from app.llm.bootstrap import import_env_provider_if_absent

# Tables are created at startup (the lifespan below), not at import time: an
# existing install is backed up before any schema change, and create_all is one
# (Domains spec §9.4 step 0). Importing this module never reaches a database --
# the test suite imports it to get `app`, and an import-time create_all once ran
# against the real backend/data/exam_simulator.db during mere collection.


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Modern FastAPI lifespan handler replacing deprecated @app.on_event('startup')."""
    if not settings.RUN_STARTUP_DB_INIT:
        # TestClient(app) fires this handler, and everything below it builds its
        # own SessionLocal() rather than taking the get_db dependency -- so
        # app.dependency_overrides does not redirect it and it wrote to the real
        # database. Skipped entirely under test; tests that want a migration or
        # a seeder call it directly against their own session.
        yield
        return

    logger.info("Initializing database and applying migrations...")
    prepare_database()

    db = SessionLocal()
    try:
        seeded = seed_system_design_prompts(db)
        if seeded:
            logger.info(f"Seeded {seeded} built-in system design prompts.")

        seeded_questions = seed_interview_questions(db)
        if seeded_questions:
            logger.info(f"Seeded {seeded_questions} built-in interview questions.")

        seeded_reviews = seed_design_reviews(db)
        if seeded_reviews:
            logger.info(f"Seeded {seeded_reviews} built-in design reviews.")

        seeded_subjects = seed_subjects(db)
        if seeded_subjects:
            logger.info(f"Seeded {seeded_subjects} built-in subjects.")

        # Runs after seeding because it reads the subjects' exam profiles.
        # Recognises full papers that were sat before the browser could say
        # "mock" -- see reconcile_evidence for why this is not the same thing
        # as inventing evidence.
        promoted = reconcile_session_kinds(db)
        if promoted:
            logger.info(
                "Recognised %d historical full paper(s) as mocks: %s",
                len(promoted),
                ", ".join(f"session {sid} ({name})" for sid, name in promoted),
            )

        # Turns a pre-existing GEMINI_API_KEY into a visible provider row, once.
        import_env_provider_if_absent(db)
    finally:
        db.close()

    yield  # Application runs here
    logger.info("Exam Simulator shutting down.")


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    lifespan=lifespan,
)

# Enable CORS for local Vite frontend dev server and desktop shells
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "tauri://localhost",
        "http://tauri.localhost"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def log_requests(request, call_next):
    logger.debug(f"--> Incoming Request: {request.method} {request.url.path}")
    response = await call_next(request)
    logger.debug(f"<-- Response Status: {response.status_code} for {request.method} {request.url.path}")
    return response

# Added last, so it is the outermost layer and splits the body every other layer
# produced. It makes a large response closed mid-read less likely to lose its
# tail; the fix for the Vite proxy is its kept-alive connections -- see
# app/core/chunked_body.py and frontend/vite.config.ts.
app.add_middleware(ChunkedBodyMiddleware)

app.include_router(api_router, prefix=settings.API_V1_STR)


@app.get("/")
def root():
    return {
        "status": "online",
        "app": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "docs_url": "/docs",
    }
