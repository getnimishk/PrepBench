# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
"At most one context" on existing tables, enforced by the database.

A row of `learning_attempts` or `interview_questions` belongs to a Track
(`subject_id`), a Domain (`learning_domain_id`) or neither ("no context"),
never both (Domains spec v1.0 §4.1, §4.5).

SQLite can't add a table-level CHECK to an existing table without rebuilding
it, and rebuilding these two would rewrite the learner's history to gain a
constraint. A BEFORE INSERT and a BEFORE UPDATE trigger refuse the same rows.

The same statements serve both paths: the models attach them to `create_all`
(a fresh database), and the migration runs them on an existing one. `IF NOT
EXISTS` makes the second run harmless.
"""
from typing import List

ONE_CONTEXT_TABLES = ("learning_attempts", "interview_questions")


def one_context_triggers(table: str) -> List[str]:
    message = f"{table}: a row belongs to a Track or a Domain, never both"
    condition = "NEW.subject_id IS NOT NULL AND NEW.learning_domain_id IS NOT NULL"
    return [
        f"CREATE TRIGGER IF NOT EXISTS trg_{table}_one_context_insert "
        f"BEFORE INSERT ON {table} WHEN {condition} "
        f"BEGIN SELECT RAISE(ABORT, '{message}'); END",
        f"CREATE TRIGGER IF NOT EXISTS trg_{table}_one_context_update "
        f"BEFORE UPDATE OF subject_id, learning_domain_id ON {table} WHEN {condition} "
        f"BEGIN SELECT RAISE(ABORT, '{message}'); END",
    ]


def attach_to_create_all(table) -> None:
    """Have `create_all` create the triggers with the table (a fresh database)."""
    from sqlalchemy import DDL, event

    for statement in one_context_triggers(table.name):
        event.listen(table, "after_create", DDL(statement))


# ---- private guide sections (Domains spec §4.3, Issue 2) ----------------------------------------
#
# A section private to an enrolment is one the learner wrote: course lessons and AI
# drafts belong to the definition and every context sees them. Relabelling a private
# section as a course lesson has to share it first (clear `enrolment_id`).

def private_section_triggers() -> List[str]:
    message = "topic_guide_sections: only a section the learner wrote can be private to an enrolment"
    condition = "NEW.enrolment_id IS NOT NULL AND NEW.source <> 'learner'"
    return [
        "CREATE TRIGGER IF NOT EXISTS trg_topic_guide_sections_private_insert "
        f"BEFORE INSERT ON topic_guide_sections WHEN {condition} "
        f"BEGIN SELECT RAISE(ABORT, '{message}'); END",
        "CREATE TRIGGER IF NOT EXISTS trg_topic_guide_sections_private_update "
        f"BEFORE UPDATE OF enrolment_id, source ON topic_guide_sections WHEN {condition} "
        f"BEGIN SELECT RAISE(ABORT, '{message}'); END",
    ]


def attach_statements(table, statements: List[str]) -> None:
    """Have `create_all` run these statements after creating `table` (a fresh database)."""
    from sqlalchemy import DDL, event

    for statement in statements:
        event.listen(table, "after_create", DDL(statement))


# ---- plan sheets (Domains spec §4.3, decision 18) ----------------------------------------------
#
# A roadmap's extra sheet is a reference sheet (`enrolment_id` NULL, shared with every
# context) or a plan sheet (its hours, status and dates belong to one enrolment). Never
# a plan sheet with no enrolment, never a reference sheet held by one.

def plan_sheet_triggers() -> List[str]:
    message = "roadmap_resources: a plan sheet belongs to one enrolment, a reference sheet to none"
    condition = "(NEW.purpose = 'plan') <> (NEW.enrolment_id IS NOT NULL)"
    return [
        "CREATE TRIGGER IF NOT EXISTS trg_roadmap_resources_plan_insert "
        f"BEFORE INSERT ON roadmap_resources WHEN {condition} "
        f"BEGIN SELECT RAISE(ABORT, '{message}'); END",
        "CREATE TRIGGER IF NOT EXISTS trg_roadmap_resources_plan_update "
        f"BEFORE UPDATE OF purpose, enrolment_id ON roadmap_resources WHEN {condition} "
        f"BEGIN SELECT RAISE(ABORT, '{message}'); END",
    ]


# ---- one name across Domains and Tracks (Domains spec §4.2, phase D) ---------------------------
#
# A live Domain never has a Track's name, ignoring case, so the picker never shows two
# identical entries. The services check first and say why; these triggers hold the rule
# when two writes race, since each table's own unique index can't see the other table.
# SQLite runs them inside the write, under its single writer lock.

NAME_SHARED_MESSAGE = "names: a Domain and a preparation never share a name"


def domain_name_triggers() -> List[str]:
    """On `learning_domains`: a live Domain can't take a Track's name."""
    condition = (
        "NEW.deleted_at IS NULL AND EXISTS "
        "(SELECT 1 FROM subjects WHERE lower(subjects.name) = lower(trim(NEW.name)))"
    )
    return [
        "CREATE TRIGGER IF NOT EXISTS trg_learning_domains_name_insert "
        f"BEFORE INSERT ON learning_domains WHEN {condition} "
        f"BEGIN SELECT RAISE(ABORT, '{NAME_SHARED_MESSAGE}'); END",
        "CREATE TRIGGER IF NOT EXISTS trg_learning_domains_name_update "
        f"BEFORE UPDATE OF name, deleted_at ON learning_domains WHEN {condition} "
        f"BEGIN SELECT RAISE(ABORT, '{NAME_SHARED_MESSAGE}'); END",
    ]


def subject_name_triggers() -> List[str]:
    """On `subjects`: a Track can't take a live Domain's name."""
    condition = (
        "EXISTS (SELECT 1 FROM learning_domains WHERE learning_domains.deleted_at IS NULL "
        "AND lower(learning_domains.name) = lower(trim(NEW.name)))"
    )
    return [
        "CREATE TRIGGER IF NOT EXISTS trg_subjects_domain_name_insert "
        f"BEFORE INSERT ON subjects WHEN {condition} "
        f"BEGIN SELECT RAISE(ABORT, '{NAME_SHARED_MESSAGE}'); END",
        "CREATE TRIGGER IF NOT EXISTS trg_subjects_domain_name_update "
        f"BEFORE UPDATE OF name ON subjects WHEN {condition} "
        f"BEGIN SELECT RAISE(ABORT, '{NAME_SHARED_MESSAGE}'); END",
    ]


# ---- exam sittings (Domain navigation Phase 3, plan §5.2) --------------------------------------
#
# A sitting is append-only: never updated, never deleted while its preparation exists
# (the preparation's ON DELETE CASCADE is the one way out), a correction names an
# existing sitting of the same preparation, and only a certification has sittings.
# `kind` is stored as the enum member's name.

def exam_sitting_triggers() -> List[str]:
    return [
        "CREATE TRIGGER IF NOT EXISTS trg_exam_sittings_no_update "
        "BEFORE UPDATE ON exam_sittings "
        "BEGIN SELECT RAISE(ABORT, 'exam_sittings: a sitting is never changed; record a correction'); END",
        "CREATE TRIGGER IF NOT EXISTS trg_exam_sittings_no_delete "
        "BEFORE DELETE ON exam_sittings "
        "WHEN EXISTS (SELECT 1 FROM subjects WHERE id = OLD.subject_id) "
        "BEGIN SELECT RAISE(ABORT, 'exam_sittings: a sitting is deleted only with its preparation'); END",
        "CREATE TRIGGER IF NOT EXISTS trg_exam_sittings_supersedes_existing "
        "BEFORE INSERT ON exam_sittings "
        "WHEN NEW.supersedes_id IS NOT NULL AND NOT EXISTS "
        "(SELECT 1 FROM exam_sittings WHERE id = NEW.supersedes_id AND subject_id = NEW.subject_id) "
        "BEGIN SELECT RAISE(ABORT, "
        "'exam_sittings: a correction names an existing sitting of the same preparation'); END",
        "CREATE TRIGGER IF NOT EXISTS trg_exam_sittings_certification_only "
        "BEFORE INSERT ON exam_sittings "
        "WHEN NOT EXISTS (SELECT 1 FROM subjects WHERE id = NEW.subject_id AND kind = 'CERTIFICATION') "
        "BEGIN SELECT RAISE(ABORT, 'exam_sittings: only a certification has exam sittings'); END",
        # REPLACE removes a conflicting row without firing delete triggers, so without
        # this one INSERT OR REPLACE could rewrite a sitting or swap a correction out.
        # BEFORE INSERT runs before conflict resolution, whatever the statement's mode.
        "CREATE TRIGGER IF NOT EXISTS trg_exam_sittings_never_replaced "
        "BEFORE INSERT ON exam_sittings "
        "WHEN EXISTS (SELECT 1 FROM exam_sittings WHERE id = NEW.id) "
        "OR (NEW.supersedes_id IS NOT NULL "
        "AND EXISTS (SELECT 1 FROM exam_sittings WHERE supersedes_id = NEW.supersedes_id)) "
        "BEGIN SELECT RAISE(ABORT, 'exam_sittings: a sitting is never replaced'); END",
        # No route changes a kind; this keeps a direct UPDATE from leaving a skill holding
        # sittings (audit N4).
        "CREATE TRIGGER IF NOT EXISTS trg_exam_sittings_keep_certification "
        "BEFORE UPDATE OF kind ON subjects "
        "WHEN NEW.kind <> 'CERTIFICATION' AND EXISTS (SELECT 1 FROM exam_sittings WHERE subject_id = OLD.id) "
        "BEGIN SELECT RAISE(ABORT, "
        "'exam_sittings: a preparation with exam sittings stays a certification'); END",
    ]
