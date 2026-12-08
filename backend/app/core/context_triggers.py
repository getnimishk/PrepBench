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
