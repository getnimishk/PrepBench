# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""The schema steps a start runs on an existing database, in the order they were added.

Each is idempotent: it reads what the database already has and adds only what is missing.
Each takes the start's one connection and commits its own work. `apply_lightweight_migrations`
(app/core/database.py) runs them, records a failure under the step's name and carries on, then
refuses to start if any failed.

Adding one: write the function, then list it in AFTER_DATA_STEPS, before `model_indexes`, which
stays last because it adds the indexes of every column the other steps add. The earlier groups
only exist because each Domains data step needs the columns the group before it adds.
"""
from sqlalchemy import text


def app_settings_columns(conn) -> None:
    # Check app_settings columns
    result = conn.execute(text("PRAGMA table_info(app_settings)")).fetchall()
    columns = [row[1] for row in result]
    if "initial_seed_completed" not in columns and len(columns) > 0:
        conn.execute(text("ALTER TABLE app_settings ADD COLUMN initial_seed_completed BOOLEAN DEFAULT 0"))
        conn.commit()
    if "default_target_role" not in columns and len(columns) > 0:
        conn.execute(text("ALTER TABLE app_settings ADD COLUMN default_target_role VARCHAR(200)"))
        conn.commit()


def exam_answers_unique_index(conn) -> None:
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


def exam_answers_first_answered_at(conn) -> None:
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


def app_settings_dead_columns(conn) -> None:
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


def design_reviews_axis_label(conn) -> None:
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


def exam_sessions_session_kind_subject_id(conn) -> None:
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


def exam_answers_reviewed_at(conn) -> None:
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


def question_options_match_target(conn) -> None:
    # question_options.match_target: a matching question's right-hand side (added 2026-10-30).
    result = conn.execute(text("PRAGMA table_info(question_options)")).fetchall()
    columns = [row[1] for row in result]
    if "match_target" not in columns and len(columns) > 0:
        conn.execute(text("ALTER TABLE question_options ADD COLUMN match_target TEXT"))
        conn.commit()


def questions_is_reviewed(conn) -> None:
    # Check questions columns
    result = conn.execute(text("PRAGMA table_info(questions)")).fetchall()
    columns = [row[1] for row in result]
    if "is_reviewed" not in columns and len(columns) > 0:
        conn.execute(text("ALTER TABLE questions ADD COLUMN is_reviewed BOOLEAN DEFAULT 0"))
        conn.commit()


def practice_recordings_interview_question_id(conn) -> None:
    # practice_recordings: link to an optional interview_question (added
    # when Practice Recordings became round-based Interview Practice --
    # NULL stays valid and means "freeform/General Practice", so this is
    # a pure additive column, no backfill needed).
    result = conn.execute(text("PRAGMA table_info(practice_recordings)")).fetchall()
    columns = [row[1] for row in result]
    if "interview_question_id" not in columns and len(columns) > 0:
        conn.execute(text("ALTER TABLE practice_recordings ADD COLUMN interview_question_id INTEGER"))
        conn.commit()


def llm_provider_configuration_tables(conn) -> None:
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


def review_checks_table(conn) -> None:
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


def system_design_drafts_table(conn) -> None:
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


def recording_analyses_content_columns(conn) -> None:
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


def questions_tags_nulls(conn) -> None:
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


def enum_column_values(conn) -> None:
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


def exam_sessions_source(conn) -> None:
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


def questions_subject_id(conn) -> None:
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


def app_settings_review_daily_cap(conn) -> None:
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


def subjects_description_target_exam_date_is_archived(conn) -> None:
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


def roadmaps_subject_id(conn) -> None:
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


def roadmaps_sheet_layout(conn) -> None:
    # roadmaps.sheet_layout: the imported workbook's sheets in order.
    # Nullable and not backfilled -- sheet names were never recorded
    # for earlier imports, so there is nothing to recover.
    result = conn.execute(text("PRAGMA table_info(roadmaps)")).fetchall()
    columns = [row[1] for row in result]
    if columns and "sheet_layout" not in columns:
        conn.execute(text("ALTER TABLE roadmaps ADD COLUMN sheet_layout JSON"))
        conn.commit()


def roadmap_resources_purpose(conn) -> None:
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


def learning_attempts_table(conn) -> None:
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


def topic_demonstrations_table(conn) -> None:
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


def topic_guide_sections_table(conn) -> None:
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


def interview_sessions(conn) -> None:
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


def system_design_sections(conn) -> None:
    # System design answers by section. Nullable on both tables: an
    # attempt or draft saved before sections existed keeps its single
    # answer_text, which is still the whole answer.
    for table in ("system_design_attempts", "system_design_drafts"):
        columns = [row[1] for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()]
        if columns and "sections" not in columns:
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN sections JSON"))
    conn.commit()


def learning_attempt_experiment_columns(conn) -> None:
    # learning_attempts: the experiment as it ran, and the learner's own
    # explanation. Nullable; attempts recorded before this keep NULLs,
    # which is the truth -- nothing about them was stored.
    columns = [row[1] for row in conn.execute(text("PRAGMA table_info(learning_attempts)")).fetchall()]
    for name, ddl in (("manipulation", "JSON"), ("observed", "JSON"), ("explanation_text", "TEXT")):
        if columns and name not in columns:
            conn.execute(text(f"ALTER TABLE learning_attempts ADD COLUMN {name} {ddl}"))
    conn.commit()


def app_settings_preferences(conn) -> None:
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


def app_settings_profile(conn) -> None:
    # app_settings: the profile's name and email. Nullable with no default,
    # so an existing install reads as one where nobody has written them yet.
    columns = [row[1] for row in conn.execute(text("PRAGMA table_info(app_settings)")).fetchall()]
    for name, ddl in (("display_name", "VARCHAR(100)"), ("email", "VARCHAR(254)")):
        if columns and name not in columns:
            conn.execute(text(f"ALTER TABLE app_settings ADD COLUMN {name} {ddl}"))
    conn.commit()


def interview_questions_prepared_answers(conn) -> None:
    # interview_questions: prepared answers (model answer / STAR notes)
    # and key talking points to hit during practice.
    columns = [row[1] for row in conn.execute(text("PRAGMA table_info(interview_questions)")).fetchall()]
    for name, ddl in (("prepared_answer", "TEXT"), ("key_talking_points", "JSON")):
        if columns and name not in columns:
            conn.execute(text(f"ALTER TABLE interview_questions ADD COLUMN {name} {ddl}"))
    conn.commit()


def recording_analyses_answer_comparison(conn) -> None:
    # recording_analyses: comparison against prepared answer / key talking points
    columns = [row[1] for row in conn.execute(text("PRAGMA table_info(recording_analyses)")).fetchall()]
    if columns and "answer_comparison" not in columns:
        conn.execute(text("ALTER TABLE recording_analyses ADD COLUMN answer_comparison JSON"))
    conn.commit()


def subject_content_packs_table(conn) -> None:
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


def interview_questions_subject_id_source_ref(conn) -> None:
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


def roles_tables(conn) -> None:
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


def lab_journal_entries_table(conn) -> None:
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


def domains_tables_context_columns_and_triggers(conn) -> None:
    from app.core.database import Base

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


def domains_roadmap_enrolment_tables_and_columns(conn) -> None:
    from app.core.database import Base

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


def domains_revisions_retirement_plan_sheets_and_the_change_log(conn) -> None:
    from app.core.database import Base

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


def domains_the_order_of_a_domain_s_preparations_column(conn) -> None:
    # Domain navigation Phase 3 (plan §5.1): the learner's order of a Domain's
    # members. Additive and idempotent; the data step below fills it.
    subject_columns = {row[1] for row in conn.execute(text("PRAGMA table_info(subjects)")).fetchall()}
    if subject_columns and "learning_domain_position" not in subject_columns:
        conn.execute(text("ALTER TABLE subjects ADD COLUMN learning_domain_position INTEGER"))
        conn.commit()


def domains_one_name_across_domains_and_preparations(conn) -> None:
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


def exam_sittings_append_only_triggers(conn) -> None:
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


def model_indexes(conn) -> None:
    from app.core.database import Base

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


BEFORE_PINS = [
    ("app_settings columns", app_settings_columns),
    ("exam_answers unique index", exam_answers_unique_index),
    ("exam_answers.first_answered_at", exam_answers_first_answered_at),
    ("app_settings dead columns", app_settings_dead_columns),
    ("design_reviews.axis_label", design_reviews_axis_label),
    ("exam_sessions.session_kind / subject_id", exam_sessions_session_kind_subject_id),
    ("exam_answers.reviewed_at", exam_answers_reviewed_at),
    ("question_options.match_target", question_options_match_target),
    ("questions.is_reviewed", questions_is_reviewed),
    ("practice_recordings.interview_question_id", practice_recordings_interview_question_id),
    ("llm provider configuration tables", llm_provider_configuration_tables),
    ("review_checks table", review_checks_table),
    ("system_design_drafts table", system_design_drafts_table),
    ("recording_analyses content columns", recording_analyses_content_columns),
    ("questions.tags nulls", questions_tags_nulls),
    ("enum column values", enum_column_values),
    ("exam_sessions.source", exam_sessions_source),
    ("questions.subject_id", questions_subject_id),
    ("app_settings.review_daily_cap", app_settings_review_daily_cap),
    ("subjects description/target_exam_date/is_archived", subjects_description_target_exam_date_is_archived),
    ("roadmaps.subject_id", roadmaps_subject_id),
    ("roadmaps.sheet_layout", roadmaps_sheet_layout),
    ("roadmap_resources.purpose", roadmap_resources_purpose),
    ("learning_attempts table", learning_attempts_table),
    ("topic_demonstrations table", topic_demonstrations_table),
    ("topic_guide_sections table", topic_guide_sections_table),
    ("interview sessions", interview_sessions),
    ("system design sections", system_design_sections),
    ("learning attempt experiment columns", learning_attempt_experiment_columns),
    ("app settings preferences", app_settings_preferences),
    ("app settings profile", app_settings_profile),
    ("interview questions prepared answers", interview_questions_prepared_answers),
    ("recording analyses answer comparison", recording_analyses_answer_comparison),
    ("subject_content_packs table", subject_content_packs_table),
    ("interview_questions.subject_id / source_ref", interview_questions_subject_id_source_ref),
    ("roles tables", roles_tables),
    ("lab_journal_entries table", lab_journal_entries_table),
    ("domains: tables, context columns and triggers", domains_tables_context_columns_and_triggers),
]
BEFORE_ROADMAP_ENROLMENTS = [
    ("domains: roadmap enrolment tables and columns", domains_roadmap_enrolment_tables_and_columns),
]
BEFORE_PLAN_SHEETS = [
    ("domains: revisions, retirement, plan sheets and the change log", domains_revisions_retirement_plan_sheets_and_the_change_log),
]
BEFORE_DOMAIN_ORDER = [
    ("domains: the order of a Domain's preparations (column)", domains_the_order_of_a_domain_s_preparations_column),
]
AFTER_DATA_STEPS = [
    ("domains: one name across Domains and preparations", domains_one_name_across_domains_and_preparations),
    ("exam sittings: append-only triggers", exam_sittings_append_only_triggers),
    ("model indexes", model_indexes),
]
