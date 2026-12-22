# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from app.core.config import settings

engine = create_engine(
    settings.SQLALCHEMY_DATABASE_URI,
    connect_args={"check_same_thread": False},
    echo=False
)

# Enable foreign key constraints and WAL mode in SQLite for reliability & speed.
# busy_timeout makes a connection wait (up to 10s) and retry on a locked database
# instead of raising OperationalError immediately on any write contention.
def set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA busy_timeout=10000")
    cursor.close()


def register_sqlite_pragmas(target_engine) -> None:
    """
    Attach the SQLite pragma listener above to `target_engine`.

    Exposed as a function rather than a bare `@event.listens_for(engine, ...)`
    decorator because the listener binds to one specific Engine instance. The
    test suite builds its own isolated engine (tests/conftest.py), which meant
    it silently ran with foreign_keys=OFF -- so `ondelete="CASCADE"` never
    fired there. Bulk deletes that bypass the ORM (Query.delete()) left
    orphaned child rows behind in tests while behaving correctly in the real
    app, and SQLite's rowid reuse could then re-attach those orphans to a
    newly inserted parent. Any engine that talks to this schema must call
    this.
    """
    event.listens_for(target_engine, "connect")(set_sqlite_pragma)


register_sqlite_pragmas(engine)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

class MigrationFailedError(RuntimeError):
    """Raised at startup when the database is left partially upgraded."""


# Collected rather than raised at the point of failure, so that one broken
# step does not hide the state of the others: the operator gets the whole
# list in a single message instead of fixing them one restart at a time.
_migration_failures: list = []


def _log_migration_failure(step: str, exc: Exception) -> None:
    """
    Record a failed migration step and keep going.

    Continuing is deliberate -- the remaining steps are independent, and
    running them turns "the schema is broken somewhere" into a complete list.
    What must NOT happen is the application then serving requests against a
    half-upgraded database, which is how a schema problem reappears later as
    a baffling "no such column" a long way from its cause.
    _raise_if_migrations_failed() closes that gap at the end of the run.
    """
    # Imported lazily: logging_config configures handlers at import time, and
    # this module is imported early enough that a module-level import would
    # risk an import cycle through app.core.config.
    from app.core.logging_config import logger
    logger.error(f"Lightweight migration step '{step}' failed: {exc}")
    _migration_failures.append((step, exc))


def _raise_if_migrations_failed() -> None:
    """Refuse to start on a partially upgraded database.

    A migration that fails halfway leaves some columns present and others
    missing. Starting anyway means the first learner action hits the gap, and
    a product whose whole argument is that its numbers are trustworthy should
    not serve numbers it cannot compute.
    """
    if not _migration_failures:
        return
    steps = _migration_failures[:]
    _migration_failures.clear()
    detail = "; ".join(f"{step}: {exc}" for step, exc in steps)
    raise MigrationFailedError(
        f"{len(steps)} database migration step(s) failed, so the schema is only "
        f"partially upgraded and PrepBench will not start on it. To go back, follow the "
        f"Recovery steps in docs/wiki/Domains.md: stop PrepBench, move exam_simulator.db, "
        f"-wal and -shm aside, and copy to exam_simulator.db, from backups/ (the folder next "
        f"to it), the backup this upgrade took before its first start tried the migration. "
        f"Select the earliest backup from the current upgrade attempt named after this "
        f"upgrade's first data step: pre-, the step's name with hyphens for underscores, then "
        f"the UTC time, for example pre-domains-pins-v1-<UTC timestamp>.db for the upgrade to "
        f"Domains, or pre-domains-order-v1-<UTC timestamp>.db for the upgrade to Domain Home's "
        f"release. Do not select "
        f"a later backup with the same prefix merely because it is newer; a backup made by a "
        f"retry may contain partial changes from the failed start. Never use a backup named "
        f"after another step. If you can't identify that backup, stop and do not guess. Once "
        f"it is restored, start the release you had before this upgrade. If this upgrade took "
        f"no backup at all "
        f"(PrepBench takes one only when a Domains data step is still to run), there is "
        f"nothing of it to restore: restore nothing and read the Details. Details -- {detail}"
    )


def apply_lightweight_migrations():
    """Auto-add missing columns/indexes to existing SQLite database tables safely."""
    _migration_failures.clear()
    with engine.connect() as conn:
        try:
            # Check app_settings columns
            result = conn.execute(text("PRAGMA table_info(app_settings)")).fetchall()
            columns = [row[1] for row in result]
            if "initial_seed_completed" not in columns and len(columns) > 0:
                conn.execute(text("ALTER TABLE app_settings ADD COLUMN initial_seed_completed BOOLEAN DEFAULT 0"))
                conn.commit()
            if "default_target_role" not in columns and len(columns) > 0:
                conn.execute(text("ALTER TABLE app_settings ADD COLUMN default_target_role VARCHAR(200)"))
                conn.commit()
        except Exception as exc:
            _log_migration_failure('app_settings columns', exc)

        try:
            # Backfill the unique (session_id, question_id) index on exam_answers for
            # databases created before this constraint was added to the model.
            indexes = conn.execute(
                text("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='exam_answers'")
            ).fetchall()
            has_constraint = any(row[0] == "uq_exam_answer_session_question" for row in indexes)
            table_exists = conn.execute(
                text("SELECT name FROM sqlite_master WHERE type='table' AND name='exam_answers'")
            ).fetchone()
            if table_exists and not has_constraint:
                conn.execute(text(
                    "DELETE FROM exam_answers WHERE id NOT IN "
                    "(SELECT MAX(id) FROM exam_answers GROUP BY session_id, question_id)"
                ))
                conn.execute(text(
                    "CREATE UNIQUE INDEX uq_exam_answer_session_question "
                    "ON exam_answers (session_id, question_id)"
                ))
                conn.commit()
        except Exception as exc:
            _log_migration_failure('exam_answers unique index', exc)

        try:
            # exam_answers: an immutable first-answered timestamp. answered_at
            # has onupdate= and gets bumped by ordinary navigation, so it can't
            # answer "what did I actually practice today?". Backfilled from
            # answered_at, which is the best estimate available for rows that
            # predate the column.
            result = conn.execute(text("PRAGMA table_info(exam_answers)")).fetchall()
            columns = [row[1] for row in result]
            if "first_answered_at" not in columns and len(columns) > 0:
                conn.execute(text("ALTER TABLE exam_answers ADD COLUMN first_answered_at DATETIME"))
                conn.execute(text(
                    "UPDATE exam_answers SET first_answered_at = answered_at "
                    "WHERE first_answered_at IS NULL"
                ))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("exam_answers.first_answered_at", exc)

        try:
            # app_settings: drop the controls that never did anything.
            #
            # Skipped rather than failed on SQLite older than 3.35, which has
            # no DROP COLUMN. Refusing to boot over six unread columns would
            # be a worse outcome than carrying them.
            import sqlite3 as _sqlite3

            dead_settings = [
                "shuffle_options", "daily_practice_goal", "default_exam_mode",
                "default_questions_count", "default_passing_percentage",
                "shuffle_questions",
            ]
            supports_drop = tuple(
                int(part) for part in _sqlite3.sqlite_version.split(".")[:2]
            ) >= (3, 35)
            table_exists = conn.execute(text(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='app_settings'"
            )).fetchone()
            if table_exists and supports_drop:
                result = conn.execute(text("PRAGMA table_info(app_settings)")).fetchall()
                columns = [row[1] for row in result]
                for dead in dead_settings:
                    if dead in columns:
                        conn.execute(text(f"ALTER TABLE app_settings DROP COLUMN {dead}"))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("app_settings dead columns", exc)

        try:
            # design_reviews.axis_label: the deciding axis as a short name, so
            # attempts can be grouped by it. Added after the table shipped, so
            # an install seeded by the first version has the reviews but not
            # the labels -- seed_design_reviews backfills them by title on the
            # next startup, which is why this only has to add the column.
            table_exists = conn.execute(text(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='design_reviews'"
            )).fetchone()
            if table_exists:
                result = conn.execute(text("PRAGMA table_info(design_reviews)")).fetchall()
                columns = [row[1] for row in result]
                if "axis_label" not in columns:
                    conn.execute(text("ALTER TABLE design_reviews ADD COLUMN axis_label VARCHAR(60)"))
                    conn.commit()
        except Exception as exc:
            _log_migration_failure("design_reviews.axis_label", exc)

        try:
            # exam_sessions: which kind of session this was, and which subject
            # it belongs to. session_kind defaults to "drill" so that every
            # session recorded before the column existed counts as practice --
            # readiness must never be built on sessions nobody sat under exam
            # conditions.
            table_exists = conn.execute(text(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='exam_sessions'"
            )).fetchone()
            if table_exists:
                result = conn.execute(text("PRAGMA table_info(exam_sessions)")).fetchall()
                columns = [row[1] for row in result]
                if "session_kind" not in columns:
                    conn.execute(text(
                        "ALTER TABLE exam_sessions ADD COLUMN session_kind VARCHAR(10) "
                        "NOT NULL DEFAULT 'drill'"
                    ))
                    conn.commit()
                if "subject_id" not in columns:
                    conn.execute(text("ALTER TABLE exam_sessions ADD COLUMN subject_id INTEGER"))
                    conn.commit()
        except Exception as exc:
            _log_migration_failure("exam_sessions.session_kind / subject_id", exc)

        try:
            # exam_answers.reviewed_at: when the learner actually looked at
            # this answer after a mock. Nullable and unbackfilled -- an answer
            # from before the column existed is genuinely unknown, and
            # pretending it was reviewed would hide exactly the work this
            # column exists to surface.
            result = conn.execute(text("PRAGMA table_info(exam_answers)")).fetchall()
            columns = [row[1] for row in result]
            if "reviewed_at" not in columns and len(columns) > 0:
                conn.execute(text("ALTER TABLE exam_answers ADD COLUMN reviewed_at DATETIME"))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("exam_answers.reviewed_at", exc)

        try:
            # question_options.match_target: a matching question's right-hand side (added 2026-10-30).
            result = conn.execute(text("PRAGMA table_info(question_options)")).fetchall()
            columns = [row[1] for row in result]
            if "match_target" not in columns and len(columns) > 0:
                conn.execute(text("ALTER TABLE question_options ADD COLUMN match_target TEXT"))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("question_options.match_target", exc)

        try:
            # Check questions columns
            result = conn.execute(text("PRAGMA table_info(questions)")).fetchall()
            columns = [row[1] for row in result]
            if "is_reviewed" not in columns and len(columns) > 0:
                conn.execute(text("ALTER TABLE questions ADD COLUMN is_reviewed BOOLEAN DEFAULT 0"))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("questions.is_reviewed", exc)

        try:
            # practice_recordings: link to an optional interview_question (added
            # when Practice Recordings became round-based Interview Practice --
            # NULL stays valid and means "freeform/General Practice", so this is
            # a pure additive column, no backfill needed).
            result = conn.execute(text("PRAGMA table_info(practice_recordings)")).fetchall()
            columns = [row[1] for row in result]
            if "interview_question_id" not in columns and len(columns) > 0:
                conn.execute(text("ALTER TABLE practice_recordings ADD COLUMN interview_question_id INTEGER"))
                conn.commit()
        except Exception as exc:
            _log_migration_failure('practice_recordings.interview_question_id', exc)

        try:
            # LLM provider configuration. Both tables are new rather than
            # altered, so create_all already covers a fresh database -- this
            # step exists for an existing one, where create_all does run but
            # only for tables it can see, and a user upgrading in place has
            # neither. CREATE TABLE IF NOT EXISTS keeps it idempotent.
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS llm_provider_config (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name VARCHAR(80) NOT NULL UNIQUE,
                    profile_key VARCHAR(50) NOT NULL,
                    base_url VARCHAR(500),
                    api_key_ref VARCHAR(200),
                    default_text_model VARCHAR(200),
                    default_audio_model VARCHAR(200),
                    default_embedding_model VARCHAR(200),
                    is_enabled BOOLEAN NOT NULL DEFAULT 1,
                    last_verified_at DATETIME,
                    last_verify_error TEXT,
                    last_latency_ms INTEGER,
                    created_at DATETIME NOT NULL,
                    updated_at DATETIME NOT NULL
                )
            """))
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS llm_task_binding (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task VARCHAR(50) NOT NULL UNIQUE,
                    provider_config_id INTEGER
                        REFERENCES llm_provider_config(id) ON DELETE SET NULL,
                    model VARCHAR(200),
                    created_at DATETIME NOT NULL,
                    updated_at DATETIME NOT NULL
                )
            """))
            conn.commit()
        except Exception as exc:
            _log_migration_failure('llm provider configuration tables', exc)

        try:
            # review_checks: whether reading a miss actually taught anything.
            #
            # New rather than altered, so create_all covers a fresh database
            # and this covers an upgrade in place. Deliberately its own table
            # rather than more columns on exam_answers: a check is not exam
            # evidence, and everything that reads exam_answers -- domain
            # accuracy, the weak-topic list, readiness -- must not see it.
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS review_checks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    answer_id INTEGER NOT NULL
                        REFERENCES exam_answers(id) ON DELETE CASCADE,
                    question_id INTEGER NOT NULL
                        REFERENCES questions(id) ON DELETE CASCADE,
                    selected_option_ids JSON,
                    passed BOOLEAN NOT NULL,
                    confidence_level VARCHAR(10),
                    created_at DATETIME NOT NULL
                )
            """))
            conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_review_checks_answer_id "
                "ON review_checks (answer_id)"
            ))
            conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_review_checks_created_at "
                "ON review_checks (created_at)"
            ))
            conn.commit()
        except Exception as exc:
            _log_migration_failure('review_checks table', exc)

        try:
            # system_design_drafts: work in progress on a design prompt.
            #
            # New rather than altered, so create_all covers a fresh database
            # and this covers an upgrade in place. Its own table rather than a
            # draft-flavoured attempt: list_attempts, the analytics, Home's
            # "other preparation" count and the activity timeline all read
            # system_design_attempts, and unsubmitted work must not appear in
            # any of them as something that was done.
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS system_design_drafts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    prompt_id INTEGER NOT NULL UNIQUE
                        REFERENCES system_design_prompts(id) ON DELETE CASCADE,
                    answer_text TEXT NOT NULL DEFAULT '',
                    target_role VARCHAR(200),
                    created_at DATETIME NOT NULL,
                    updated_at DATETIME NOT NULL
                )
            """))
            conn.execute(text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_system_design_drafts_prompt_id "
                "ON system_design_drafts (prompt_id)"
            ))
            conn.commit()
        except Exception as exc:
            _log_migration_failure('system_design_drafts table', exc)

        try:
            # recording_analyses: content-quality grading columns, additive
            # alongside the existing delivery-only communication_scores/summary.
            result = conn.execute(text("PRAGMA table_info(recording_analyses)")).fetchall()
            columns = [row[1] for row in result]
            if "content_scores" not in columns and len(columns) > 0:
                conn.execute(text("ALTER TABLE recording_analyses ADD COLUMN content_scores TEXT"))
                conn.commit()
            if "content_summary" not in columns and len(columns) > 0:
                conn.execute(text("ALTER TABLE recording_analyses ADD COLUMN content_summary TEXT"))
                conn.commit()
        except Exception as exc:
            _log_migration_failure('recording_analyses content columns', exc)

        try:
            # questions.tags: NULL where the model means an empty list.
            #
            # Same 25 rows, same cause -- inserted without going through the
            # ORM, so the column default never applied. Backfilled rather
            # than tolerated everywhere downstream: "no tags" and "tags
            # unknown" are not different states for this column, and one NULL
            # is enough to fail a whole page of results.
            result = conn.execute(text("PRAGMA table_info(questions)")).fetchall()
            if any(row[1] == "tags" for row in result):
                conn.execute(text("UPDATE questions SET tags = '[]' WHERE tags IS NULL"))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("questions.tags nulls", exc)

        try:
            # Enum columns hold the member NAME, and a row holding the member
            # VALUE instead cannot be read back at all.
            #
            # SQLAlchemy's Enum() stores `QuestionDifficulty.MEDIUM` as the
            # string "MEDIUM". A row carrying "medium" -- the same member's
            # value -- raises LookupError while the result row is being
            # built, before any application code runs. One such question
            # therefore 500s the entire Question Bank listing, and the page
            # reports "check backend connection" over a backend that is
            # fine.
            #
            # This machine's database holds 25 of them, all imported on the
            # same second, all PSM I. Nothing in the application writes a
            # value in that form, so they arrived from outside it -- but they
            # are the learner's own questions, and "medium" and "MEDIUM" are
            # the same difficulty. So they are repaired, not removed, and
            # only where the mapping is exact: a string that matches no
            # member either way is left alone and logged, because guessing
            # what a corrupt row meant is the one thing worse than failing on
            # it.
            from app.models.design_review import DesignReview  # noqa: F401
            from app.models.exam_answer import ConfidenceLevel
            from app.models.exam_session import ExamMode, ExamStatus
            from app.models.interview_question import InterviewRoundType
            from app.models.question import QuestionDifficulty, QuestionType
            from app.models.subject import SubjectKind

            enum_columns = [
                ("questions", "question_type", QuestionType),
                ("questions", "difficulty", QuestionDifficulty),
                ("design_reviews", "difficulty", QuestionDifficulty),
                ("system_design_prompts", "difficulty", QuestionDifficulty),
                ("exam_sessions", "exam_mode", ExamMode),
                ("exam_sessions", "status", ExamStatus),
                ("exam_answers", "confidence_level", ConfidenceLevel),
                ("interview_questions", "round_type", InterviewRoundType),
                ("subjects", "kind", SubjectKind),
            ]
            for table, column, enum_cls in enum_columns:
                exists = conn.execute(text(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name=:t"
                ), {"t": table}).fetchone()
                if not exists:
                    continue
                names = {m.name for m in enum_cls}
                lookup = {m.name.lower(): m.name for m in enum_cls}
                lookup.update({str(m.value).lower(): m.name for m in enum_cls})
                rows = conn.execute(text(
                    f"SELECT DISTINCT {column} FROM {table} WHERE {column} IS NOT NULL"
                )).fetchall()
                for (raw,) in rows:
                    if raw in names:
                        continue
                    target = lookup.get(str(raw).lower())
                    if target is None:
                        from app.core.logging_config import logger
                        logger.warning(
                            "%s.%s holds %r, which is not a %s. Left as it is -- "
                            "reading those rows will fail until it is corrected by hand.",
                            table, column, raw, enum_cls.__name__,
                        )
                        continue
                    conn.execute(
                        text(f"UPDATE {table} SET {column} = :target WHERE {column} = :raw"),
                        {"target": target, "raw": raw},
                    )
            conn.commit()
        except Exception as exc:
            _log_migration_failure("enum column values", exc)

        try:
            # exam_sessions.source: where the row came from. Defaults to
            # 'learner' so that ordinary history keeps counting -- a row whose
            # provenance is unknown belongs to the learner until something
            # proves otherwise.
            table_exists = conn.execute(text(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='exam_sessions'"
            )).fetchone()
            if table_exists:
                result = conn.execute(text("PRAGMA table_info(exam_sessions)")).fetchall()
                columns = [row[1] for row in result]
                if "source" not in columns:
                    conn.execute(text(
                        "ALTER TABLE exam_sessions ADD COLUMN source VARCHAR(10) "
                        "NOT NULL DEFAULT 'learner'"
                    ))
                    # The one quarantine this migration performs, and the only
                    # rows it can perform it on honestly.
                    #
                    # "UnitTestCert-" is generated by tests/test_analytics.py
                    # and by nothing else in the product -- no import path, no
                    # seed, no UI can produce it. A session carrying that
                    # certification is provably a regression test that was run
                    # against a working database, so marking it is a
                    # statement of fact rather than a guess.
                    #
                    # Abandoned and low-scoring sessions are deliberately NOT
                    # touched. A paper someone walked away from is still
                    # something they did, and reclassifying it to make the
                    # averages look better would be fabricating provenance --
                    # the same failure as fabricating a score. Those sessions
                    # are drills, so they never reach readiness anyway.
                    conn.execute(text(
                        "UPDATE exam_sessions SET source = 'test' "
                        "WHERE certification LIKE 'UnitTestCert-%'"
                    ))
                    conn.commit()
        except Exception as exc:
            _log_migration_failure("exam_sessions.source", exc)

        try:
            # questions.subject_id: which preparation owns this question.
            #
            # Replaces inferring ownership from the certification string by
            # matching words. ExamEngine ORed an ILIKE for every token of a
            # subject's certification name across certification AND domain, so
            # "PSM I - Professional Scrum Master" matched anything whose domain
            # contained "Master" and a Databricks question could be served in a
            # PSM I mock.
            #
            # The backfill uses EXACT equality only. Exact match is the safe
            # half of the old rule -- it is what seed_subjects.py relies on when
            # it says 700-odd existing questions resolve to PSM I -- and the
            # fuzzy half is the bug, so it takes no part in repairing the data.
            # Anything that does not match exactly is left NULL and counted in
            # the log, because an unowned question is a fact the operator should
            # see rather than a blank for this migration to fill in.
            result = conn.execute(text("PRAGMA table_info(questions)")).fetchall()
            columns = [row[1] for row in result]
            if columns and "subject_id" not in columns:
                conn.execute(text(
                    "ALTER TABLE questions ADD COLUMN subject_id INTEGER "
                    "REFERENCES subjects(id)"
                ))
                conn.commit()
            if columns:
                conn.execute(text(
                    "CREATE INDEX IF NOT EXISTS ix_questions_subject_id "
                    "ON questions (subject_id)"
                ))
                conn.commit()

                subjects_exist = conn.execute(text(
                    "SELECT name FROM sqlite_master "
                    "WHERE type='table' AND name='subjects'"
                )).fetchone()
                if subjects_exist:
                    # Only certifications claimed by exactly ONE subject are
                    # backfilled.
                    #
                    # `subjects.certification` is not unique, and a plain loop
                    # over every (id, certification) pair would let whichever
                    # subject came first claim the lot -- so the owner of every
                    # affected question would be decided by insertion order.
                    # That is the same coin toss QuestionRepository.
                    # resolve_subject_id refuses at write time, and the two have
                    # to agree or a question's owner depends on whether it
                    # arrived before or after this migration ran.
                    grouped = conn.execute(text(
                        "SELECT certification, COUNT(*) AS claimants, MIN(id) AS sid "
                        "FROM subjects "
                        "WHERE certification IS NOT NULL AND certification <> '' "
                        "GROUP BY certification"
                    )).fetchall()
                    contested = []
                    for certification, claimants, sid in grouped:
                        if claimants > 1:
                            contested.append(certification)
                            continue
                        conn.execute(
                            text(
                                "UPDATE questions SET subject_id = :sid "
                                "WHERE subject_id IS NULL AND certification = :cert"
                            ),
                            {"sid": sid, "cert": certification},
                        )
                    conn.commit()

                    if contested:
                        from app.core.logging_config import logger
                        logger.warning(
                            "Left questions unowned for "
                            f"{len(contested)} certification(s) claimed by more "
                            f"than one preparation: {', '.join(contested)}. "
                            "Attributing them would have meant choosing a "
                            "preparation at random. Give each preparation a "
                            "distinct certification name and restart."
                        )

                    unowned = conn.execute(text(
                        "SELECT certification, COUNT(*) FROM questions "
                        "WHERE subject_id IS NULL GROUP BY certification"
                    )).fetchall()
                    if unowned:
                        from app.core.logging_config import logger
                        detail = ", ".join(
                            f"{cert or '(blank)'}: {count}" for cert, count in unowned
                        )
                        logger.info(
                            "questions.subject_id backfill left "
                            f"{sum(c for _, c in unowned)} question(s) unowned "
                            f"-- {detail}. These are reachable in the Question "
                            "Bank but belong to no preparation, so no mock or "
                            "drill will draw them."
                        )
        except Exception as exc:
            _log_migration_failure("questions.subject_id", exc)

        try:
            # app_settings.review_daily_cap: the ceiling on a day's review goal.
            #
            # Not daily_practice_goal coming back -- that is in the dead list
            # above and stays there, because nothing read it. This one is read by
            # HomeService.daily_goals and bounds GET /review/queue. DEFAULT 20 so
            # an existing install gets the value the queue was already built on.
            result = conn.execute(text("PRAGMA table_info(app_settings)")).fetchall()
            columns = [row[1] for row in result]
            if columns and "review_daily_cap" not in columns:
                conn.execute(text(
                    "ALTER TABLE app_settings ADD COLUMN review_daily_cap "
                    "INTEGER NOT NULL DEFAULT 20"
                ))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("app_settings.review_daily_cap", exc)

        try:
            # subjects: the columns prep-new and prep-edit collect.
            #
            # No backfill. `description` and `target_exam_date` are genuinely
            # unknown for the three seeded subjects, and a made-up target date
            # would drive a countdown the learner never set.
            result = conn.execute(text("PRAGMA table_info(subjects)")).fetchall()
            columns = [row[1] for row in result]
            if columns:
                if "description" not in columns:
                    conn.execute(text(
                        "ALTER TABLE subjects ADD COLUMN description VARCHAR(300)"
                    ))
                if "target_exam_date" not in columns:
                    conn.execute(text(
                        "ALTER TABLE subjects ADD COLUMN target_exam_date DATE"
                    ))
                if "is_archived" not in columns:
                    conn.execute(text(
                        "ALTER TABLE subjects ADD COLUMN is_archived "
                        "BOOLEAN NOT NULL DEFAULT 0"
                    ))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("subjects description/target_exam_date/is_archived", exc)

        try:
            # roadmaps.subject_id: which preparation this roadmap serves.
            #
            # Added with NO backfill, deliberately. Nothing in the old schema
            # recorded the answer, so matching a roadmap to a subject by title
            # words would be the same guess this migration is removing one step
            # above. Existing roadmaps stay unassigned and the UI says so; the
            # learner assigns them with one PUT.
            result = conn.execute(text("PRAGMA table_info(roadmaps)")).fetchall()
            columns = [row[1] for row in result]
            if columns and "subject_id" not in columns:
                conn.execute(text(
                    "ALTER TABLE roadmaps ADD COLUMN subject_id INTEGER "
                    "REFERENCES subjects(id)"
                ))
                conn.commit()
            if columns:
                conn.execute(text(
                    "CREATE INDEX IF NOT EXISTS ix_roadmaps_subject_id "
                    "ON roadmaps (subject_id)"
                ))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("roadmaps.subject_id", exc)

        try:
            # roadmaps.sheet_layout: the imported workbook's sheets in order.
            # Nullable and not backfilled -- sheet names were never recorded
            # for earlier imports, so there is nothing to recover.
            result = conn.execute(text("PRAGMA table_info(roadmaps)")).fetchall()
            columns = [row[1] for row in result]
            if columns and "sheet_layout" not in columns:
                conn.execute(text("ALTER TABLE roadmaps ADD COLUMN sheet_layout JSON"))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("roadmaps.sheet_layout", exc)

        try:
            # roadmap_resources.purpose: reference (also shown in the Study
            # Library) or plan (Roadmaps only). Every existing row is a
            # reference sheet, which is what the default says -- nothing is
            # guessed from content for rows imported before the column.
            result = conn.execute(text("PRAGMA table_info(roadmap_resources)")).fetchall()
            columns = [row[1] for row in result]
            if columns and "purpose" not in columns:
                conn.execute(text(
                    "ALTER TABLE roadmap_resources ADD COLUMN purpose VARCHAR(10) "
                    "NOT NULL DEFAULT 'reference'"
                ))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("roadmap_resources.purpose", exc)

        try:
            # learning_attempts: the sandbox and study evidence, moved off the
            # browser.
            #
            # This was localStorage under key prepbench.learning.attempts.v1,
            # which made a browser the system of record for the learner's own
            # history. New rather than altered, so create_all covers a fresh
            # database and this covers an upgrade in place -- the same pattern
            # as review_checks and system_design_drafts above.
            #
            # correct/transfer are nullable because an uncommitted attempt has
            # nothing to be right or wrong about; a DEFAULT 0 would record a
            # wrong answer that nobody gave.
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS learning_attempts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    attempt_uid VARCHAR(64) NOT NULL UNIQUE,
                    subject_id INTEGER REFERENCES subjects(id),
                    challenge_id VARCHAR(100) NOT NULL,
                    concept_id VARCHAR(100) NOT NULL,
                    scenario_fingerprint VARCHAR(1000) NOT NULL DEFAULT '',
                    mode VARCHAR(20) NOT NULL DEFAULT 'guided',
                    started_at DATETIME NOT NULL,
                    committed_at DATETIME,
                    prediction VARCHAR(100),
                    completed_at DATETIME,
                    explanation_mechanisms TEXT NOT NULL DEFAULT '[]',
                    selected_alternative_ids TEXT NOT NULL DEFAULT '[]',
                    rubric_coverage TEXT NOT NULL DEFAULT '{}',
                    correct BOOLEAN,
                    transfer BOOLEAN,
                    hint_count INTEGER NOT NULL DEFAULT 0,
                    duration_ms INTEGER,
                    created_at DATETIME NOT NULL,
                    updated_at DATETIME NOT NULL
                )
            """))
            conn.execute(text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_learning_attempts_attempt_uid "
                "ON learning_attempts (attempt_uid)"
            ))
            conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_learning_attempts_concept_id "
                "ON learning_attempts (concept_id)"
            ))
            conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_learning_attempts_subject_id "
                "ON learning_attempts (subject_id)"
            ))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("learning_attempts table", exc)

        try:
            # topic_demonstrations: the evidence a topic's completion rests on.
            #
            # New rather than altered, so create_all covers a fresh database and
            # this covers an upgrade. CASCADE from the topic: a demonstration of a
            # topic that no longer exists is not evidence of anything.
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS topic_demonstrations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    topic_id INTEGER NOT NULL
                        REFERENCES roadmap_topics(id) ON DELETE CASCADE,
                    response_text TEXT NOT NULL,
                    self_grade VARCHAR(10) NOT NULL,
                    repetition INTEGER NOT NULL DEFAULT 0,
                    interval_days INTEGER NOT NULL DEFAULT 1,
                    ease_factor FLOAT NOT NULL DEFAULT 2.5,
                    next_recheck_at DATETIME NOT NULL,
                    created_at DATETIME NOT NULL
                )
            """))
            conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_topic_demonstrations_topic_id "
                "ON topic_demonstrations (topic_id)"
            ))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("topic_demonstrations table", exc)

        try:
            # topic_guide_sections: a topic's study guide, AI-drafted or learner
            # written. New table; CASCADE from the topic like its demonstrations.
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS topic_guide_sections (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    topic_id INTEGER NOT NULL
                        REFERENCES roadmap_topics(id) ON DELETE CASCADE,
                    order_index INTEGER NOT NULL DEFAULT 0,
                    title VARCHAR(200) NOT NULL,
                    body TEXT NOT NULL,
                    example TEXT,
                    common_mistake TEXT,
                    check_question TEXT,
                    check_answer TEXT,
                    source VARCHAR(10) NOT NULL DEFAULT 'learner',
                    generated_by VARCHAR(200),
                    edited_at DATETIME,
                    read_at DATETIME,
                    created_at DATETIME NOT NULL,
                    updated_at DATETIME NOT NULL
                )
            """))
            conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_topic_guide_sections_topic_id "
                "ON topic_guide_sections (topic_id)"
            ))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("topic_guide_sections table", exc)

        try:
            # interview_sessions, and the two columns a take gains with them.
            #
            # The table is new, so create_all covers a fresh database. The columns
            # are added to an existing practice_recordings table: both nullable, so
            # every recording made before sessions existed stays a standalone take
            # with no plan note -- which is exactly what it was.
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS interview_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    round_type VARCHAR(30) NOT NULL,
                    category VARCHAR(150),
                    question_ids JSON NOT NULL,
                    thinking_seconds INTEGER NOT NULL DEFAULT 0,
                    created_at DATETIME NOT NULL,
                    ended_at DATETIME
                )
            """))
            columns = [
                row[1] for row in conn.execute(text("PRAGMA table_info(practice_recordings)")).fetchall()
            ]
            if columns and "session_id" not in columns:
                conn.execute(text(
                    "ALTER TABLE practice_recordings ADD COLUMN session_id INTEGER "
                    "REFERENCES interview_sessions(id) ON DELETE SET NULL"
                ))
            if columns and "plan_note" not in columns:
                conn.execute(text("ALTER TABLE practice_recordings ADD COLUMN plan_note TEXT"))
            if columns:
                conn.execute(text(
                    "CREATE INDEX IF NOT EXISTS ix_practice_recordings_session_id "
                    "ON practice_recordings (session_id)"
                ))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("interview sessions", exc)

        try:
            # System design answers by section. Nullable on both tables: an
            # attempt or draft saved before sections existed keeps its single
            # answer_text, which is still the whole answer.
            for table in ("system_design_attempts", "system_design_drafts"):
                columns = [row[1] for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()]
                if columns and "sections" not in columns:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN sections JSON"))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("system design sections", exc)

        try:
            # learning_attempts: the experiment as it ran, and the learner's own
            # explanation. Nullable; attempts recorded before this keep NULLs,
            # which is the truth -- nothing about them was stored.
            columns = [row[1] for row in conn.execute(text("PRAGMA table_info(learning_attempts)")).fetchall()]
            for name, ddl in (("manipulation", "JSON"), ("observed", "JSON"), ("explanation_text", "TEXT")):
                if columns and name not in columns:
                    conn.execute(text(f"ALTER TABLE learning_attempts ADD COLUMN {name} {ddl}"))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("learning attempt experiment columns", exc)

        try:
            # app_settings: display preferences, shortcuts and notification
            # triggers. Defaults match the model, so the existing row reads as a
            # fresh install would for everything it never had.
            columns = [row[1] for row in conn.execute(text("PRAGMA table_info(app_settings)")).fetchall()]
            for name, ddl in (
                ("text_size", "VARCHAR(10) NOT NULL DEFAULT 'standard'"),
                ("reduce_motion", "VARCHAR(10) NOT NULL DEFAULT 'system'"),
                ("shortcuts_enabled", "BOOLEAN NOT NULL DEFAULT 1"),
                ("notification_triggers", "JSON"),
            ):
                if columns and name not in columns:
                    conn.execute(text(f"ALTER TABLE app_settings ADD COLUMN {name} {ddl}"))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("app settings preferences", exc)

        try:
            # app_settings: the profile's name and email. Nullable with no default,
            # so an existing install reads as one where nobody has written them yet.
            columns = [row[1] for row in conn.execute(text("PRAGMA table_info(app_settings)")).fetchall()]
            for name, ddl in (("display_name", "VARCHAR(100)"), ("email", "VARCHAR(254)")):
                if columns and name not in columns:
                    conn.execute(text(f"ALTER TABLE app_settings ADD COLUMN {name} {ddl}"))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("app settings profile", exc)

        try:
            # interview_questions: prepared answers (model answer / STAR notes)
            # and key talking points to hit during practice.
            columns = [row[1] for row in conn.execute(text("PRAGMA table_info(interview_questions)")).fetchall()]
            for name, ddl in (("prepared_answer", "TEXT"), ("key_talking_points", "JSON")):
                if columns and name not in columns:
                    conn.execute(text(f"ALTER TABLE interview_questions ADD COLUMN {name} {ddl}"))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("interview questions prepared answers", exc)

        try:
            # recording_analyses: comparison against prepared answer / key talking points
            columns = [row[1] for row in conn.execute(text("PRAGMA table_info(recording_analyses)")).fetchall()]
            if columns and "answer_comparison" not in columns:
                conn.execute(text("ALTER TABLE recording_analyses ADD COLUMN answer_comparison JSON"))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("recording analyses answer comparison", exc)

        try:
            # subject_content_packs: a Skill preparation's pinned built-in
            # content pack (skills-and-content-packs-plan.md D3/D4).
            #
            # New rather than altered, so create_all covers a fresh database and
            # this covers an upgrade in place. ON DELETE CASCADE because the link
            # means nothing without the subject -- unlike the rest of this
            # schema, where cascades are done explicitly in SubjectService so
            # their counts can be reported, this link carries no reportable
            # count of its own and is meant to vanish silently with its subject.
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS subject_content_packs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    subject_id INTEGER NOT NULL
                        REFERENCES subjects(id) ON DELETE CASCADE,
                    pack_id VARCHAR(50) NOT NULL,
                    pack_version INTEGER NOT NULL,
                    attached_at DATETIME NOT NULL
                )
            """))
            conn.execute(text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_subject_content_pack "
                "ON subject_content_packs (subject_id, pack_id)"
            ))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("subject_content_packs table", exc)

        try:
            # interview_questions.subject_id / source_ref: a scenario's Say-it
            # answer saved to the interview question library (skills plan D7),
            # tied to the Skill it came from and to its source, so saving it
            # again from the same Skill updates that row instead of adding
            # another. The unique index can't fail on existing data: every
            # existing row's source_ref is NULL, and NULLs never collide.
            result = conn.execute(text("PRAGMA table_info(interview_questions)")).fetchall()
            columns = [row[1] for row in result]
            if columns and "subject_id" not in columns:
                conn.execute(text(
                    "ALTER TABLE interview_questions ADD COLUMN subject_id INTEGER "
                    "REFERENCES subjects(id) ON DELETE SET NULL"
                ))
                conn.commit()
            if columns and "source_ref" not in columns:
                conn.execute(text(
                    "ALTER TABLE interview_questions ADD COLUMN source_ref VARCHAR(150)"
                ))
                conn.commit()
            if columns:
                conn.execute(text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_interview_questions_source "
                    "ON interview_questions (source_ref, subject_id)"
                ))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("interview_questions.subject_id / source_ref", exc)

        try:
            # roles, role_requirements, role_diagnostic_attempts: jobs the
            # learner is preparing for, read from a job description (skills
            # plan §8, D8). New tables, so create_all covers a fresh database
            # and this covers an upgrade in place. A requirement's subject_id
            # is a link the learner confirmed; SET NULL makes a deleted Skill a
            # gap again rather than deleting the requirement.
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS roles (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name VARCHAR(200) NOT NULL,
                    interview_date DATE,
                    job_description TEXT NOT NULL DEFAULT '',
                    lens VARCHAR(10) NOT NULL DEFAULT 'po',
                    is_archived BOOLEAN NOT NULL DEFAULT 0,
                    created_at DATETIME NOT NULL,
                    updated_at DATETIME NOT NULL
                )
            """))
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS role_requirements (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
                    order_index INTEGER NOT NULL DEFAULT 0,
                    text TEXT NOT NULL,
                    kind VARCHAR(10) NOT NULL DEFAULT 'mandatory',
                    subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL
                )
            """))
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS role_diagnostic_attempts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
                    taken_at DATETIME NOT NULL,
                    lens VARCHAR(10) NOT NULL,
                    items TEXT NOT NULL DEFAULT '[]'
                )
            """))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("roles tables", exc)

        try:
            # lab_journal_entries: the Lakehouse Lab's record of what the learner
            # did (design §4.6). Its own table so engine operations never mix
            # with learning_attempts, from which every mastery figure comes.
            # New, so create_all covers a fresh database and this an upgrade.
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS lab_journal_entries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    entry_uid VARCHAR(64) NOT NULL UNIQUE,
                    pack_id VARCHAR(100) NOT NULL,
                    station VARCHAR(10) NOT NULL,
                    source VARCHAR(20) NOT NULL,
                    op VARCHAR(50) NOT NULL,
                    table_name VARCHAR(200),
                    result TEXT NOT NULL DEFAULT '{}',
                    attempt_uid VARCHAR(64),
                    created_at DATETIME NOT NULL
                )
            """))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("lab_journal_entries table", exc)

        try:
            # Domains, phase A (docs/product/domains-architecture-spec-v1.md §4, §9.4
            # steps 1-3): the Domain tables, the context columns on existing tables,
            # their unique index and the "at most one context" triggers. All additive
            # and idempotent, so a start after a failed data step repeats them harmlessly.
            #
            # The new tables come from their models, not hand-written DDL, so an
            # upgraded database gets exactly the CHECKs and indexes a fresh one does.
            from app.core.context_triggers import ONE_CONTEXT_TABLES, one_context_triggers
            from app.models.context_pack_pin import ContextPackPin
            from app.models.learning_domain import LearningDomain
            from app.models.schema_migration import SchemaMigration

            Base.metadata.create_all(
                bind=conn,
                tables=[LearningDomain.__table__, ContextPackPin.__table__, SchemaMigration.__table__],
            )
            conn.commit()

            # ALTER TABLE may add a column with REFERENCES when its default is NULL.
            # SET NULL on subjects: a Track outlives its Domain. RESTRICT on the
            # history tables: a Domain with history is tombstoned, never deleted.
            for table, on_delete in (
                ("subjects", "SET NULL"),
                ("learning_attempts", "RESTRICT"),
                ("interview_questions", "RESTRICT"),
            ):
                columns = [row[1] for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()]
                if columns and "learning_domain_id" not in columns:
                    conn.execute(text(
                        f"ALTER TABLE {table} ADD COLUMN learning_domain_id INTEGER "
                        f"REFERENCES learning_domains(id) ON DELETE {on_delete}"
                    ))
            conn.commit()

            tables_now = {row[0] for row in conn.execute(
                text("SELECT name FROM sqlite_master WHERE type = 'table'")
            ).fetchall()}
            if "interview_questions" in tables_now:
                # Unique indexes are left out of the model-indexes step below, so this
                # one is created here. Partial: NULLs never collide (§4.3).
                conn.execute(text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_interview_questions_source_domain "
                    "ON interview_questions (source_ref, learning_domain_id) "
                    "WHERE learning_domain_id IS NOT NULL"
                ))
            for table in ONE_CONTEXT_TABLES:
                if table in tables_now:
                    for statement in one_context_triggers(table):
                        conn.execute(text(statement))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("domains: tables, context columns and triggers", exc)

        try:
            # §9.4 step 4, phase A's part: copy every pin into context_pack_pins,
            # once, under its marker. The backup was taken before any of this
            # (prepare_database, step 0).
            _domains_pins_v1(engine)
        except Exception as exc:
            _log_migration_failure(DOMAINS_PINS_STEP, exc)

        try:
            # Domains, phase B (spec §4.2, §4.3): the M-3 tables, the criterion
            # revision on topics, private sections and their trigger. Additive and
            # idempotent. topic_demonstrations changes shape too, but that needs a
            # table rebuild, so it happens inside the data step's transaction below.
            from app.core.context_triggers import private_section_triggers
            from app.models.roadmap import RoadmapAssociation, RoadmapEnrolment, SectionRead, TopicProgress

            tables_now = {row[0] for row in conn.execute(
                text("SELECT name FROM sqlite_master WHERE type = 'table'")
            ).fetchall()}
            if {"roadmaps", "roadmap_topics", "subjects", "learning_domains"} <= tables_now:
                Base.metadata.create_all(
                    bind=conn,
                    tables=[
                        RoadmapAssociation.__table__, RoadmapEnrolment.__table__,
                        TopicProgress.__table__, SectionRead.__table__,
                    ],
                )
                conn.commit()

                topic_columns = [row[1] for row in conn.execute(text("PRAGMA table_info(roadmap_topics)")).fetchall()]
                if "criterion_revision" not in topic_columns:
                    conn.execute(text(
                        "ALTER TABLE roadmap_topics ADD COLUMN criterion_revision INTEGER NOT NULL DEFAULT 1"
                    ))
                if "topic_guide_sections" in tables_now:
                    section_columns = [
                        row[1] for row in conn.execute(text("PRAGMA table_info(topic_guide_sections)")).fetchall()
                    ]
                    if "enrolment_id" not in section_columns:
                        conn.execute(text(
                            "ALTER TABLE topic_guide_sections ADD COLUMN enrolment_id INTEGER "
                            "REFERENCES roadmap_enrolments(id) ON DELETE RESTRICT"
                        ))
                    for statement in private_section_triggers():
                        conn.execute(text(statement))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("domains: roadmap enrolment tables and columns", exc)

        try:
            # §9.4 step 4, phase B's part: roadmaps' owners become associations and
            # enrolments, progress moves onto them, learner sections become private,
            # demonstrations are rebuilt with their criterion. Once, under its marker.
            _domains_m3_v1(engine)
        except Exception as exc:
            _log_migration_failure(DOMAINS_M3_STEP, exc)

        try:
            # Domains, phase B part 2 (spec §4.2, §4.3): revisions and retirement on the
            # definition, plan sheets per enrolment and their trigger, the change log.
            # Additive and idempotent.
            from app.core.context_triggers import plan_sheet_triggers
            from app.models.roadmap import CurriculumChange

            tables_now = {row[0] for row in conn.execute(
                text("SELECT name FROM sqlite_master WHERE type = 'table'")
            ).fetchall()}
            if {"roadmaps", "roadmap_phases", "roadmap_topics", "roadmap_enrolments"} <= tables_now:
                additions = (
                    ("roadmaps", "retired_at", "DATETIME"),
                    ("roadmaps", "revision", "INTEGER NOT NULL DEFAULT 1"),
                    ("roadmap_phases", "revision", "INTEGER NOT NULL DEFAULT 1"),
                    ("roadmap_topics", "retired_at", "DATETIME"),
                    ("roadmap_topics", "revision", "INTEGER NOT NULL DEFAULT 1"),
                    ("topic_guide_sections", "revision", "INTEGER NOT NULL DEFAULT 1"),
                    ("roadmap_resources", "enrolment_id",
                     "INTEGER REFERENCES roadmap_enrolments(id) ON DELETE RESTRICT"),
                )
                for table, column, ddl in additions:
                    if table not in tables_now:
                        continue
                    columns = [row[1] for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()]
                    if column not in columns:
                        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))
                if "roadmap_resources" in tables_now:
                    for statement in plan_sheet_triggers():
                        conn.execute(text(statement))
                conn.commit()
                if {"subjects", "learning_domains", "topic_guide_sections"} <= tables_now:
                    Base.metadata.create_all(bind=conn, tables=[CurriculumChange.__table__])
                    conn.commit()
        except Exception as exc:
            _log_migration_failure("domains: revisions, retirement, plan sheets and the change log", exc)

        try:
            # Plan sheets, which had no owner, each go to an enrolment. Once, under
            # its marker, after the M-3 step.
            _domains_plans_v1(engine)
        except Exception as exc:
            _log_migration_failure(DOMAINS_PLANS_STEP, exc)

        try:
            # Domain navigation Phase 3 (plan §5.1): the learner's order of a Domain's
            # members. Additive and idempotent; the data step below fills it.
            subject_columns = {row[1] for row in conn.execute(text("PRAGMA table_info(subjects)")).fetchall()}
            if subject_columns and "learning_domain_position" not in subject_columns:
                conn.execute(text("ALTER TABLE subjects ADD COLUMN learning_domain_position INTEGER"))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("domains: the order of a Domain's preparations (column)", exc)

        try:
            # Each Domain's members numbered 1..n. Once, under its marker, after the
            # plan-sheet step.
            _domains_order_v1(engine)
        except Exception as exc:
            _log_migration_failure(DOMAINS_ORDER_STEP, exc)

        try:
            # Domains, phase D (spec §4.2): a live Domain and a Track never share a
            # name, held by triggers when two writes race. Idempotent.
            from app.core.context_triggers import domain_name_triggers, subject_name_triggers

            tables_now = {row[0] for row in conn.execute(
                text("SELECT name FROM sqlite_master WHERE type = 'table'")
            ).fetchall()}
            if {"subjects", "learning_domains"} <= tables_now:
                for statement in domain_name_triggers() + subject_name_triggers():
                    conn.execute(text(statement))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("domains: one name across Domains and preparations", exc)

        try:
            # Domain navigation Phase 3 (plan §5.2): exam sittings are append-only,
            # held by triggers. `create_all` makes the table with them; this re-runs
            # them on a table that exists. Idempotent.
            from app.core.context_triggers import exam_sitting_triggers

            tables_now = {row[0] for row in conn.execute(
                text("SELECT name FROM sqlite_master WHERE type = 'table'")
            ).fetchall()}
            if "exam_sittings" in tables_now:
                for statement in exam_sitting_triggers():
                    conn.execute(text(statement))
                conn.commit()
        except Exception as exc:
            _log_migration_failure("exam sittings: append-only triggers", exc)

        try:
            # Every index the models declare, on a database that was upgraded into
            # its schema rather than created with it.
            #
            # ALTER TABLE adds a column, not the column's index, so an index added
            # to a model after someone installed existed only on fresh installs.
            # A real install was missing six of them, including exam_sessions'
            # subject_id -- the column every preparation-scoped query filters on.
            #
            # Read from the metadata rather than listed here, so the next index
            # added to a model reaches existing installs without anyone
            # remembering to write a migration. Unique indexes are left out on
            # purpose: creating one can fail on data that already exists, and the
            # two that matter have their own steps above, which de-duplicate first.
            existing_tables = {row[0] for row in conn.execute(
                text("SELECT name FROM sqlite_master WHERE type = 'table'")
            ).fetchall()}
            existing_indexes = {row[0] for row in conn.execute(
                text("SELECT name FROM sqlite_master WHERE type = 'index'")
            ).fetchall()}
            for table in Base.metadata.sorted_tables:
                if table.name not in existing_tables:
                    continue
                columns_present = {
                    row[1] for row in conn.execute(text(f"PRAGMA table_info('{table.name}')")).fetchall()
                }
                for index in table.indexes:
                    if index.unique or not index.name or index.name in existing_indexes:
                        continue
                    index_columns = [c.name for c in index.columns]
                    if not index_columns or not set(index_columns).issubset(columns_present):
                        continue
                    quoted = ", ".join(f'"{name}"' for name in index_columns)
                    conn.execute(text(
                        f'CREATE INDEX IF NOT EXISTS "{index.name}" ON "{table.name}" ({quoted})'
                    ))
            conn.commit()
        except Exception as exc:
            _log_migration_failure("model indexes", exc)

    _raise_if_migrations_failed()


# ---- Domains: data steps that run once, and the backup taken before them ------------------
#
# docs/product/domains-architecture-spec-v1.md §9.3-§9.6. Each data step runs only while
# its row is absent from schema_migrations, inside one BEGIN IMMEDIATE transaction that
# verifies its counts and writes the row before committing. One step per phase, so each
# release's recovery restores the backup taken just before it (§9.3).

DOMAINS_PINS_STEP = "domains_pins_v1"
DOMAINS_M3_STEP = "domains_m3_v1"
DOMAINS_PLANS_STEP = "domains_plans_v1"
DOMAINS_ORDER_STEP = "domains_order_v1"
DOMAINS_DATA_STEPS = (DOMAINS_PINS_STEP, DOMAINS_M3_STEP, DOMAINS_PLANS_STEP, DOMAINS_ORDER_STEP)


class _StepPreconditionFailed(RuntimeError):
    """A data step found something it must not move, and moved nothing."""


def _domains_pins_v1(target_engine) -> None:
    """Copy every `subject_content_packs` pin into `context_pack_pins`, unchanged.

    Same subject, pack, version and attached_at; `origin = 'migrated'`. Nothing is
    upgraded, removed or guessed (§9.1). The old table stays, unread, for one release.
    """
    raw = target_engine.raw_connection()
    dbapi = getattr(raw, "driver_connection", None) or raw.connection
    previous_isolation = dbapi.isolation_level
    dbapi.isolation_level = None  # explicit BEGIN / COMMIT below
    try:
        cursor = dbapi.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        try:
            done = cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_PINS_STEP,)
            ).fetchone()
            # A database without preparations (a partial schema some tests build) has
            # no pins to move and no owner a pin could point at: nothing to do yet.
            has_subjects = cursor.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'subjects'"
            ).fetchone() is not None
            if done or not has_subjects:
                cursor.execute("ROLLBACK")
                return

            has_legacy = cursor.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'subject_content_packs'"
            ).fetchone() is not None
            pins_in = (
                cursor.execute("SELECT COUNT(*) FROM subject_content_packs").fetchone()[0]
                if has_legacy else 0
            )

            # The marker is what stops a second copy. A pin the app wrote here before
            # this step ran (only possible on a database built by create_all and
            # never started, as the test suite's is) is left as it is; a copy that
            # collides with one fails on the unique constraint and rolls back.
            if has_legacy:
                cursor.execute(
                    "INSERT INTO context_pack_pins "
                    "(subject_id, learning_domain_id, pack_id, pack_version, origin, attached_at) "
                    "SELECT subject_id, NULL, pack_id, pack_version, 'migrated', attached_at "
                    "FROM subject_content_packs ORDER BY id"
                )

            # Verify before commit: every pin arrived, each one exactly as it was.
            pins_out = cursor.execute(
                "SELECT COUNT(*) FROM context_pack_pins WHERE origin = 'migrated'"
            ).fetchone()[0]
            unmatched = cursor.execute(
                "SELECT COUNT(*) FROM subject_content_packs s WHERE NOT EXISTS ("
                "  SELECT 1 FROM context_pack_pins p WHERE p.subject_id = s.subject_id"
                "  AND p.learning_domain_id IS NULL AND p.pack_id = s.pack_id"
                "  AND p.pack_version = s.pack_version AND p.attached_at IS s.attached_at)"
            ).fetchone()[0] if has_legacy else 0
            broken = cursor.execute("PRAGMA foreign_key_check(context_pack_pins)").fetchall()
            if pins_out != pins_in or unmatched or broken:
                raise _StepPreconditionFailed(
                    f"{DOMAINS_PINS_STEP} did not verify: {pins_in} pin(s) in, {pins_out} out, "
                    f"{unmatched} changed, {len(broken)} foreign key problem(s). Nothing was changed."
                )

            import json
            from datetime import datetime, UTC

            cursor.execute(
                "INSERT INTO schema_migrations (name, applied_at, detail) VALUES (?, ?, ?)",
                (
                    DOMAINS_PINS_STEP,
                    datetime.now(UTC).replace(tzinfo=None).isoformat(sep=" "),
                    json.dumps({"pins_in": pins_in, "pins_out": pins_out}),
                ),
            )
            cursor.execute("COMMIT")
        except BaseException:
            cursor.execute("ROLLBACK")
            raise
    finally:
        dbapi.isolation_level = previous_isolation
        raw.close()


# Legacy progress that differs from a topic that was never opened. Only these topics get a
# topic_progress row: a missing row already means "not started, 0%" (§4.2).
_LEGACY_PROGRESS = (
    "(t.status <> 'NOT_STARTED' OR t.progress_percentage <> 0 OR t.started_at IS NOT NULL "
    "OR t.completed_at IS NOT NULL OR t.evidence_notes IS NOT NULL)"
)


def _m3_stranded_message(stranded) -> str:
    """Why the m3 step stopped, and the one backup that takes the learner back (Recovery in
    docs/wiki/Domains.md). Decidable from the files in backups/ alone: the pins backup if this
    attempt took one, else the m3 one; never another step's (222f0f7 minors)."""
    names = "; ".join(f"roadmap {rid} ({title!r})" for rid, title in stranded)
    several = len(stranded) > 1
    return (
        f"{DOMAINS_M3_STEP} stopped before changing anything: {names} {'have' if several else 'has'} progress, "
        f"demonstrations, reads or sections you wrote, but {'belong' if several else 'belongs'} to no preparation, so "
        f"there is no context to move them to. To link {'them' if several else 'it'}, go back to the previous release "
        "as the Recovery steps in docs/wiki/Domains.md say: stop PrepBench and restore to "
        "exam_simulator.db the first backup this upgrade took, from backups/ (the folder next to "
        "it). That is the earliest backup of the current upgrade attempt named "
        "pre-domains-pins-v1-<UTC timestamp>.db; if backups/ holds none of that name from this "
        "attempt, the earliest named pre-domains-m3-v1-<UTC timestamp>.db. Never a backup named "
        "after another step (pre-domains-order-v1 runs after this one), and never a later backup "
        "with the same prefix merely because it is newer: a backup made by a retry may contain "
        "partial changes from the failed start. If you can't identify that backup, stop and do "
        "not guess. Start the release you had before this upgrade, link "
        f"{'the roadmaps to their preparations' if several else 'the roadmap to its preparation'} there, "
        "then upgrade again."
    )


def _domains_m3_v1(target_engine) -> None:
    """M-3 (spec §9.4 step 4, sub-steps 2-8): a roadmap's owner becomes an association
    and an enrolment, and what the roadmap held for that owner moves onto the enrolment.

    In one BEGIN IMMEDIATE transaction, verified before commit, recorded by its marker:
      - each roadmap with a preparation: an association, and an enrolment (archived if
        the roadmap was archived) carrying its start date and weekly budget;
      - each of those roadmaps' topics whose progress isn't the default: a
        topic_progress row, the five values copied exactly;
      - learner-written sections on those roadmaps become private to the enrolment;
        a section marked read becomes a section_reads row;
      - topic_demonstrations is rebuilt (SQLite can't add a NOT NULL column or change
        a foreign key in place): each row gets its enrolment and the topic's current
        criterion, revision 1.

    Before any of it, progress, demonstrations, reads or learner sections on a roadmap
    with no preparation stop the step: they would have no context to go to, and
    nothing guesses one (§9.1). The legacy columns are left as they were.
    """
    raw = target_engine.raw_connection()
    dbapi = getattr(raw, "driver_connection", None) or raw.connection
    previous_isolation = dbapi.isolation_level
    dbapi.isolation_level = None  # explicit BEGIN / COMMIT below
    try:
        cursor = dbapi.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        try:
            tables = {row[0] for row in cursor.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            done = "schema_migrations" in tables and cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_M3_STEP,)
            ).fetchone()
            needed = {
                "subjects", "roadmaps", "roadmap_topics", "roadmap_associations", "roadmap_enrolments",
                "topic_progress", "section_reads", "topic_demonstrations", "topic_guide_sections",
                "schema_migrations",
            }
            # A partial schema (some tests build one) has nothing to move yet.
            if done or not needed <= tables:
                cursor.execute("ROLLBACK")
                return
            # Data steps run in order: while an earlier one is still to do (it failed
            # this start), this one waits, so a retry starts from where it stopped.
            if not cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_PINS_STEP,)
            ).fetchone():
                cursor.execute("ROLLBACK")
                return

            def count(sql: str, *args) -> int:
                return cursor.execute(sql, args).fetchone()[0]

            # ---- preconditions: nothing on a roadmap that has no owner to move it to
            stranded = cursor.execute(
                "SELECT r.id, r.title FROM roadmaps r WHERE r.subject_id IS NULL AND ("
                f"  EXISTS (SELECT 1 FROM roadmap_topics t WHERE t.roadmap_id = r.id AND {_LEGACY_PROGRESS})"
                "  OR EXISTS (SELECT 1 FROM topic_demonstrations d JOIN roadmap_topics t ON t.id = d.topic_id"
                "             WHERE t.roadmap_id = r.id)"
                "  OR EXISTS (SELECT 1 FROM topic_guide_sections g JOIN roadmap_topics t ON t.id = g.topic_id"
                "             WHERE t.roadmap_id = r.id AND (g.read_at IS NOT NULL OR g.source = 'learner'))"
                ") ORDER BY r.id"
            ).fetchall()
            if stranded:
                raise _StepPreconditionFailed(_m3_stranded_message(stranded))

            from datetime import datetime, UTC

            now = datetime.now(UTC).replace(tzinfo=None).isoformat(sep=" ")
            owned = count("SELECT COUNT(*) FROM roadmaps WHERE subject_id IS NOT NULL")
            owned_archived = count("SELECT COUNT(*) FROM roadmaps WHERE subject_id IS NOT NULL AND is_archived")
            legacy_progress = count(
                "SELECT COUNT(*) FROM roadmap_topics t JOIN roadmaps r ON r.id = t.roadmap_id "
                f"WHERE r.subject_id IS NOT NULL AND {_LEGACY_PROGRESS}"
            )
            learner_sections = count(
                "SELECT COUNT(*) FROM topic_guide_sections g JOIN roadmap_topics t ON t.id = g.topic_id "
                "JOIN roadmaps r ON r.id = t.roadmap_id WHERE r.subject_id IS NOT NULL AND g.source = 'learner'"
            )
            legacy_reads = count(
                "SELECT COUNT(*) FROM topic_guide_sections g JOIN roadmap_topics t ON t.id = g.topic_id "
                "JOIN roadmaps r ON r.id = t.roadmap_id WHERE r.subject_id IS NOT NULL AND g.read_at IS NOT NULL"
            )
            demonstrations_in = count("SELECT COUNT(*) FROM topic_demonstrations")
            status_before = cursor.execute(
                "SELECT t.roadmap_id, t.status, COUNT(*) FROM roadmap_topics t JOIN roadmaps r ON r.id = t.roadmap_id "
                "WHERE r.subject_id IS NOT NULL GROUP BY t.roadmap_id, t.status"
            ).fetchall()

            # ---- associations and enrolments
            cursor.execute(
                "INSERT INTO roadmap_associations (roadmap_id, subject_id, learning_domain_id, created_at) "
                "SELECT id, subject_id, NULL, COALESCE(created_at, ?) FROM roadmaps "
                "WHERE subject_id IS NOT NULL ORDER BY id",
                (now,),
            )
            cursor.execute(
                "INSERT INTO roadmap_enrolments (roadmap_id, subject_id, learning_domain_id, archived_at, "
                "start_date, weekly_hours_budget, created_at, updated_at) "
                "SELECT id, subject_id, NULL, CASE WHEN is_archived THEN ? ELSE NULL END, "
                "start_date, weekly_hours_budget, COALESCE(created_at, ?), ? FROM roadmaps "
                "WHERE subject_id IS NOT NULL ORDER BY id",
                (now, now, now),
            )

            # ---- progress, exactly as the topic held it
            cursor.execute(
                "INSERT INTO topic_progress (enrolment_id, topic_id, status, progress_percentage, started_at, "
                "completed_at, evidence_notes, updated_at) "
                "SELECT e.id, t.id, t.status, t.progress_percentage, t.started_at, t.completed_at, "
                "t.evidence_notes, COALESCE(t.updated_at, ?) "
                "FROM roadmap_topics t JOIN roadmap_enrolments e ON e.roadmap_id = t.roadmap_id "
                f"WHERE {_LEGACY_PROGRESS} ORDER BY t.id",
                (now,),
            )

            # ---- sections: learner-written ones become private; reads become rows
            cursor.execute(
                "UPDATE topic_guide_sections SET enrolment_id = ("
                "  SELECT e.id FROM roadmap_topics t JOIN roadmap_enrolments e ON e.roadmap_id = t.roadmap_id"
                "  WHERE t.id = topic_guide_sections.topic_id"
                ") WHERE source = 'learner' AND topic_id IN ("
                "  SELECT t.id FROM roadmap_topics t JOIN roadmap_enrolments e ON e.roadmap_id = t.roadmap_id)"
            )
            cursor.execute(
                "INSERT INTO section_reads (enrolment_id, section_id, read_at) "
                "SELECT e.id, g.id, g.read_at FROM topic_guide_sections g "
                "JOIN roadmap_topics t ON t.id = g.topic_id JOIN roadmap_enrolments e ON e.roadmap_id = t.roadmap_id "
                "WHERE g.read_at IS NOT NULL ORDER BY g.id"
            )

            # ---- demonstrations: rebuilt into the new shape (a fresh install already has it)
            demo_columns = {row[1] for row in cursor.execute("PRAGMA table_info(topic_demonstrations)")}
            if "enrolment_id" not in demo_columns:
                from sqlalchemy.dialects import sqlite as sqlite_dialect
                from sqlalchemy.schema import CreateIndex, CreateTable

                from app.models.roadmap import TopicDemonstration

                table = TopicDemonstration.__table__
                dialect = sqlite_dialect.dialect()
                create = str(CreateTable(table).compile(dialect=dialect)).strip()
                cursor.execute(create.replace(
                    "CREATE TABLE topic_demonstrations ", "CREATE TABLE topic_demonstrations_m3 ", 1,
                ))
                cursor.execute(
                    "INSERT INTO topic_demonstrations_m3 (id, enrolment_id, topic_id, response_text, self_grade, "
                    "criterion_text, criterion_revision, repetition, interval_days, ease_factor, "
                    "next_recheck_at, created_at) "
                    "SELECT d.id, e.id, d.topic_id, d.response_text, d.self_grade, COALESCE(t.success_criteria, ''), "
                    "1, d.repetition, d.interval_days, d.ease_factor, d.next_recheck_at, d.created_at "
                    "FROM topic_demonstrations d JOIN roadmap_topics t ON t.id = d.topic_id "
                    "JOIN roadmap_enrolments e ON e.roadmap_id = t.roadmap_id ORDER BY d.id"
                )
                cursor.execute("DROP TABLE topic_demonstrations")
                cursor.execute("ALTER TABLE topic_demonstrations_m3 RENAME TO topic_demonstrations")
                for index in table.indexes:
                    cursor.execute(str(CreateIndex(index, if_not_exists=True).compile(dialect=dialect)))

            # ---- verify before commit
            problems = []

            def expect(label: str, got: int, want: int) -> None:
                if got != want:
                    problems.append(f"{label}: {got}, expected {want}")

            associations = count("SELECT COUNT(*) FROM roadmap_associations")
            enrolments = count("SELECT COUNT(*) FROM roadmap_enrolments")
            archived = count("SELECT COUNT(*) FROM roadmap_enrolments WHERE archived_at IS NOT NULL")
            progress_rows = count("SELECT COUNT(*) FROM topic_progress")
            private = count("SELECT COUNT(*) FROM topic_guide_sections WHERE enrolment_id IS NOT NULL")
            reads = count("SELECT COUNT(*) FROM section_reads")
            demonstrations_out = count("SELECT COUNT(*) FROM topic_demonstrations")
            expect("associations", associations, owned)
            expect("enrolments", enrolments, owned)
            expect("archived enrolments", archived, owned_archived)
            expect("topic_progress rows", progress_rows, legacy_progress)
            expect("private sections", private, learner_sections)
            expect("section reads", reads, legacy_reads)
            expect("demonstrations", demonstrations_out, demonstrations_in)
            expect("schedules changed", count(
                "SELECT COUNT(*) FROM roadmap_enrolments e JOIN roadmaps r ON r.id = e.roadmap_id "
                "WHERE e.subject_id IS NOT r.subject_id OR e.start_date IS NOT r.start_date "
                "OR e.weekly_hours_budget IS NOT r.weekly_hours_budget"
            ), 0)
            expect("progress changed", count(
                "SELECT COUNT(*) FROM topic_progress p JOIN roadmap_topics t ON t.id = p.topic_id "
                "JOIN roadmap_enrolments e ON e.id = p.enrolment_id "
                "WHERE e.roadmap_id <> t.roadmap_id OR p.status IS NOT t.status "
                "OR p.progress_percentage IS NOT t.progress_percentage OR p.started_at IS NOT t.started_at "
                "OR p.completed_at IS NOT t.completed_at OR p.evidence_notes IS NOT t.evidence_notes"
            ), 0)
            expect("demonstrations on the wrong enrolment", count(
                "SELECT COUNT(*) FROM topic_demonstrations d JOIN roadmap_topics t ON t.id = d.topic_id "
                "JOIN roadmap_enrolments e ON e.id = d.enrolment_id WHERE e.roadmap_id <> t.roadmap_id"
            ), 0)
            status_after = cursor.execute(
                "SELECT t.roadmap_id, COALESCE(p.status, 'NOT_STARTED'), COUNT(*) FROM roadmap_topics t "
                "JOIN roadmap_enrolments e ON e.roadmap_id = t.roadmap_id "
                "LEFT JOIN topic_progress p ON p.enrolment_id = e.id AND p.topic_id = t.id "
                "GROUP BY t.roadmap_id, COALESCE(p.status, 'NOT_STARTED')"
            ).fetchall()
            if sorted(status_before) != sorted(status_after):
                problems.append(f"status counts per roadmap changed: {sorted(status_before)} -> {sorted(status_after)}")
            for checked in ("roadmap_associations", "roadmap_enrolments", "topic_progress", "section_reads",
                            "topic_demonstrations", "topic_guide_sections"):
                broken = cursor.execute(f"PRAGMA foreign_key_check({checked})").fetchall()
                if broken:
                    problems.append(f"{len(broken)} foreign key problem(s) in {checked}")
            if problems:
                raise _StepPreconditionFailed(
                    f"{DOMAINS_M3_STEP} did not verify, so nothing was changed: " + "; ".join(problems)
                )

            import json

            cursor.execute(
                "INSERT INTO schema_migrations (name, applied_at, detail) VALUES (?, ?, ?)",
                (
                    DOMAINS_M3_STEP,
                    now,
                    json.dumps({
                        "associations": associations,
                        "enrolments": enrolments,
                        "archived_enrolments": archived,
                        "topic_progress": progress_rows,
                        "private_sections": private,
                        "section_reads": reads,
                        "demonstrations": demonstrations_out,
                    }),
                ),
            )
            cursor.execute("COMMIT")
        except BaseException:
            cursor.execute("ROLLBACK")
            raise
    finally:
        dbapi.isolation_level = previous_isolation
        raw.close()


def _domains_plans_v1(target_engine) -> None:
    """Plan sheets become per enrolment (spec §4.3, decision 18; phase B part 2).

    Before Domains a plan sheet (a roadmap's extra sheet with planning columns) had no
    owner. Its hours, status and dates are one context's, so each now belongs to an
    enrolment. In one BEGIN IMMEDIATE transaction, verified before commit, recorded by
    its marker, for each plan sheet with no enrolment:
      - the roadmap has enrolments: the sheet goes to the first (active before
        archived, then oldest), and each other enrolment gets its own copy, so no
        context loses the plan it could see;
      - it has none: no context could own it, so it becomes a reference sheet, kept
        and shared, and the learner can make it a plan again from a preparation.
    Nothing is deleted. Waits for the M-3 step, which makes the enrolments.
    """
    raw = target_engine.raw_connection()
    dbapi = getattr(raw, "driver_connection", None) or raw.connection
    previous_isolation = dbapi.isolation_level
    dbapi.isolation_level = None  # explicit BEGIN / COMMIT below
    try:
        cursor = dbapi.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        try:
            tables = {row[0] for row in cursor.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            if not {"roadmap_resources", "roadmap_enrolments", "schema_migrations"} <= tables:
                cursor.execute("ROLLBACK")
                return
            columns = {row[1] for row in cursor.execute("PRAGMA table_info(roadmap_resources)")}
            done = cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_PLANS_STEP,)
            ).fetchone()
            m3_done = cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_M3_STEP,)
            ).fetchone()
            if done or not m3_done or "enrolment_id" not in columns:
                cursor.execute("ROLLBACK")
                return

            from datetime import datetime, UTC

            sheets_before = cursor.execute("SELECT COUNT(*) FROM roadmap_resources").fetchone()[0]
            orphans = cursor.execute(
                "SELECT id, roadmap_id, title, order_index, columns, rows, created_at FROM roadmap_resources "
                "WHERE purpose = 'plan' AND enrolment_id IS NULL ORDER BY id"
            ).fetchall()
            assigned = copies = to_reference = 0
            for sheet_id, roadmap_id, title, order_index, cols, rows, created_at in orphans:
                enrolments = [eid for (eid,) in cursor.execute(
                    "SELECT id FROM roadmap_enrolments WHERE roadmap_id = ? "
                    "ORDER BY archived_at IS NOT NULL, id", (roadmap_id,)
                )]
                if not enrolments:
                    cursor.execute("UPDATE roadmap_resources SET purpose = 'reference' WHERE id = ?", (sheet_id,))
                    to_reference += 1
                    continue
                cursor.execute("UPDATE roadmap_resources SET enrolment_id = ? WHERE id = ?", (enrolments[0], sheet_id))
                assigned += 1
                for eid in enrolments[1:]:
                    cursor.execute(
                        "INSERT INTO roadmap_resources "
                        "(roadmap_id, title, order_index, columns, rows, purpose, enrolment_id, created_at) "
                        "VALUES (?, ?, ?, ?, ?, 'plan', ?, ?)",
                        (roadmap_id, title, order_index, cols, rows, eid, created_at),
                    )
                    copies += 1

            problems = []
            left = cursor.execute(
                "SELECT COUNT(*) FROM roadmap_resources WHERE (purpose = 'plan') <> (enrolment_id IS NOT NULL)"
            ).fetchone()[0]
            if left:
                problems.append(f"{left} sheet(s) still with a plan/owner mismatch")
            sheets_after = cursor.execute("SELECT COUNT(*) FROM roadmap_resources").fetchone()[0]
            if sheets_after != sheets_before + copies:
                problems.append(f"sheets {sheets_before} + {copies} copies != {sheets_after}")
            broken = cursor.execute("PRAGMA foreign_key_check(roadmap_resources)").fetchall()
            if broken:
                problems.append(f"{len(broken)} foreign key problem(s) in roadmap_resources")
            if problems:
                raise _StepPreconditionFailed(
                    f"{DOMAINS_PLANS_STEP} did not verify, so nothing was changed: " + "; ".join(problems)
                )

            import json

            cursor.execute(
                "INSERT INTO schema_migrations (name, applied_at, detail) VALUES (?, ?, ?)",
                (
                    DOMAINS_PLANS_STEP,
                    datetime.now(UTC).replace(tzinfo=None).isoformat(sep=" "),
                    json.dumps({
                        "plan_sheets_assigned": assigned,
                        "plan_sheet_copies": copies,
                        "plan_sheets_made_reference": to_reference,
                    }),
                ),
            )
            cursor.execute("COMMIT")
        except BaseException:
            cursor.execute("ROLLBACK")
            raise
    finally:
        dbapi.isolation_level = previous_isolation
        raw.close()


def _verify_domain_order(cursor) -> list:
    """What is wrong with the positions, if anything: every member numbered, each
    Domain exactly 1..n, and no position without a Domain."""
    problems = []
    unnumbered = cursor.execute(
        "SELECT COUNT(*) FROM subjects WHERE learning_domain_id IS NOT NULL AND learning_domain_position IS NULL"
    ).fetchone()[0]
    if unnumbered:
        problems.append(f"{unnumbered} member(s) without a position")
    stray = cursor.execute(
        "SELECT COUNT(*) FROM subjects WHERE learning_domain_id IS NULL AND learning_domain_position IS NOT NULL"
    ).fetchone()[0]
    if stray:
        problems.append(f"{stray} preparation(s) with a position and no Domain")
    for domain_id, count, low, high, distinct in cursor.execute(
        "SELECT learning_domain_id, COUNT(*), MIN(learning_domain_position), MAX(learning_domain_position), "
        "COUNT(DISTINCT learning_domain_position) FROM subjects WHERE learning_domain_id IS NOT NULL "
        "GROUP BY learning_domain_id"
    ).fetchall():
        if (low, high, distinct) != (1, count, count):
            problems.append(f"Domain {domain_id}'s positions are not 1..{count}")
    return problems


def _domains_order_v1(target_engine) -> None:
    """Number each Domain's members 1..n (Domain navigation Phase 3, plan §5.1).

    Before this release a Domain listed its members by display order and name. Now
    the learner's order is stored. In one BEGIN IMMEDIATE transaction, verified before
    commit, recorded by its marker: within each Domain, positions 1..n by `created_at`
    (NULLs first, SQLite's ascending order), then `id`; no position for a preparation
    with no Domain. Nothing else changes. Waits for the plan-sheet step, so the data
    steps run in order.
    """
    raw = target_engine.raw_connection()
    dbapi = getattr(raw, "driver_connection", None) or raw.connection
    previous_isolation = dbapi.isolation_level
    dbapi.isolation_level = None  # explicit BEGIN / COMMIT below
    try:
        cursor = dbapi.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        try:
            tables = {row[0] for row in cursor.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            if not {"subjects", "schema_migrations"} <= tables:
                cursor.execute("ROLLBACK")
                return
            columns = {row[1] for row in cursor.execute("PRAGMA table_info(subjects)")}
            done = cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_ORDER_STEP,)
            ).fetchone()
            plans_done = cursor.execute(
                "SELECT 1 FROM schema_migrations WHERE name = ?", (DOMAINS_PLANS_STEP,)
            ).fetchone()
            if done or not plans_done or "learning_domain_position" not in columns:
                cursor.execute("ROLLBACK")
                return

            from datetime import datetime, UTC
            import json

            cursor.execute("UPDATE subjects SET learning_domain_position = NULL WHERE learning_domain_id IS NULL")
            members = cursor.execute(
                "SELECT id, learning_domain_id FROM subjects WHERE learning_domain_id IS NOT NULL "
                "ORDER BY learning_domain_id, created_at, id"
            ).fetchall()
            next_position: dict = {}
            for subject_id, domain_id in members:
                next_position[domain_id] = next_position.get(domain_id, 0) + 1
                cursor.execute(
                    "UPDATE subjects SET learning_domain_position = ? WHERE id = ?",
                    (next_position[domain_id], subject_id),
                )

            problems = _verify_domain_order(cursor)
            if problems:
                raise _StepPreconditionFailed(
                    f"{DOMAINS_ORDER_STEP} did not verify, so nothing was changed: " + "; ".join(problems)
                )

            cursor.execute(
                "INSERT INTO schema_migrations (name, applied_at, detail) VALUES (?, ?, ?)",
                (
                    DOMAINS_ORDER_STEP,
                    datetime.now(UTC).replace(tzinfo=None).isoformat(sep=" "),
                    json.dumps({"domains": len(next_position), "positioned": len(members)}),
                ),
            )
            cursor.execute("COMMIT")
        except BaseException:
            cursor.execute("ROLLBACK")
            raise
    finally:
        dbapi.isolation_level = previous_isolation
        raw.close()


def pending_data_steps(target_engine) -> list:
    """The Domains data steps an existing install has still to run, in order.

    A fresh database (no file yet, or no `subjects` table) has none: there is
    nothing in it to move or to back up.
    """
    from app.core.sqlite_backup import sqlite_file_path

    path = sqlite_file_path(target_engine)
    if path is None or not path.exists():
        return []
    with target_engine.connect() as conn:
        tables = {row[0] for row in conn.execute(
            text("SELECT name FROM sqlite_master WHERE type = 'table'")
        ).fetchall()}
        if "subjects" not in tables:
            return []
        applied = set()
        if "schema_migrations" in tables:
            applied = {row[0] for row in conn.execute(text("SELECT name FROM schema_migrations")).fetchall()}
    return [step for step in DOMAINS_DATA_STEPS if step not in applied]


def backup_before_data_steps(target_engine=None):
    """§9.4 step 0: back up an existing install before any schema change, when a
    Domains data step has still to run. Returns the backup's path, or None.

    Written to `backups/` next to the database file in use, never a hard-coded
    path, so tests and the upgrade rehearsal write into their own temporary
    folders (CLAUDE.md rule 1). Named after the first pending step: recovery from an
    upgrade restores the first backup named after that upgrade's first data step in
    the current attempt, taken before anything changed; never a later retry's (a
    failed or interrupted start's changes stay: a failed step is logged and the
    remaining steps still run before startup refuses) nor another step's; if that
    backup can't be identified, stop rather than guess (§9.6, docs/wiki/Domains.md).
    If the backup can't
    be written, startup stops here, before any table, column, trigger or row has
    changed, and no partial file is left.
    """
    from datetime import datetime, UTC

    from app.core.logging_config import logger
    from app.core.sqlite_backup import backup_raw_connection, sqlite_file_path

    target_engine = target_engine if target_engine is not None else engine
    pending = pending_data_steps(target_engine)
    if not pending:
        return None
    path = sqlite_file_path(target_engine)
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
    destination = path.parent / "backups" / f"pre-{pending[0].replace('_', '-')}-{stamp}.db"
    try:
        destination.parent.mkdir(parents=True, exist_ok=True)
        raw = target_engine.raw_connection()
        try:
            backup_raw_connection(raw, destination)
        finally:
            raw.close()
    except Exception as exc:
        raise MigrationFailedError(
            f"PrepBench could not back up the database before upgrading it, so it "
            f"changed nothing and will not start. The backup was to be written to "
            f"{destination}. Free some disk space or fix the folder's permissions, then "
            f"start again. Details -- {exc}"
        ) from exc
    logger.info(f"Backed up the database to {destination} before the {pending[0]} upgrade.")
    return destination


def prepare_database() -> None:
    """Everything a start does to the database, in the order §9.4 requires:

    0. back up an existing install that has a Domains data step still to run;
    1. create_all (new tables);
    2-5. apply_lightweight_migrations (columns, triggers, data steps, indexes).

    The backup comes first so that a failed backup really leaves nothing changed.
    """
    import app.models  # noqa: F401 -- every table registered before create_all

    backup_before_data_steps(engine)
    Base.metadata.create_all(bind=engine)
    apply_lightweight_migrations()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
