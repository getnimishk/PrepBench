# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
"Reset Entire Application" must actually reset the entire application.

The bug these tests exist to prevent: the reset endpoint carried a hand-written
list of seven tables while the schema grew to nineteen, so recordings, roadmaps,
system design attempts and the configured AI provider all survived a reset that
told the user it had restored a "brand-new empty state". The old regression test
could not catch it -- it created a question and an exam session, and checked
those two were gone.

So the coverage here is driven from the mapper metadata instead of a list. A new
model is included automatically, and if the reset ever stops clearing it, this
fails without anyone having to remember to come back here.
"""
import datetime

import pytest
from sqlalchemy import (
    Enum as SAEnum,
    Boolean,
    Date,
    DateTime,
    Float,
    Integer,
    JSON,
    Numeric,
)

from app.core.database import Base
from tests.conftest import TestingSessionLocal, test_engine
from tests.roadmap_helpers import delete_roadmap

# Emptied and then repopulated, exactly as a first boot would: the settings
# singleton, the built-in practice content, and a provider row rebuilt from
# GEMINI_API_KEY if one is present in the environment. Everything NOT named here
# must be empty after a reset.
RESEEDED_TABLES = {
    "app_settings",
    "system_design_prompts",
    "interview_questions",
    "design_reviews",
    "design_options",
    "subjects",
    # Rewritten alongside the built-ins it tracks: reset empties it, the
    # seeders refill it as they recreate each item. It must not be exempted
    # from the wipe itself -- a ledger that survived a reset would tell the
    # seeders every built-in had already been offered, and the user would come
    # out of a reset with empty practice banks.
    "seeded_content",
    "llm_provider_config",
}

# Kept as they are: which data steps the schema has been through is not learner
# data (settings_repository.KEPT_ON_RESET).
KEPT_TABLES = {"schema_migrations"}


def _dummy_value(column):
    """A type-appropriate value for a NOT NULL column we do not care about."""
    type_ = column.type
    if isinstance(type_, Boolean):
        return True
    if isinstance(type_, (Integer,)):
        return 1
    if isinstance(type_, (Float, Numeric)):
        return 1.0
    if isinstance(type_, DateTime):
        return datetime.datetime(2026, 1, 1, 12, 0, 0)
    if isinstance(type_, Date):
        return datetime.date(2026, 1, 1)
    if isinstance(type_, JSON):
        return {}
    # An Enum column rejects "probe", which made this test pass or fail
    # depending on whether an earlier file had happened to seed the table
    # first. Any member is fine -- the row exists to be deleted.
    if isinstance(type_, SAEnum):
        members = list(type_.enums or [])
        return members[0] if members else "probe"
    # Named after its table: a Domain and a preparation never share a name (a trigger), and with
    # one word for every table both were "probe" whenever this file ran before anything had
    # made a preparation.
    return f"probe {column.table.name}"


def _parent_table(column) -> str:
    """The table a foreign-key column points at: the one that is not the row's own,
    when it has one (a composite self-reference shares the column)."""
    targets = sorted({fk.column.table.name for fk in column.foreign_keys})
    others = [name for name in targets if name != column.table.name]
    return (others or targets)[0]


def _a_certification(db) -> int:
    """A certification's id, made if there is none: only a certification has sittings."""
    from app.models.subject import Subject, SubjectKind

    existing = db.query(Subject).filter(Subject.kind == SubjectKind.CERTIFICATION).first()
    if existing is not None:
        return existing.id
    cert = Subject(name="Reset Probe Cert", slug="reset-probe-cert", kind=SubjectKind.CERTIFICATION,
                   certification="Reset Probe Cert")
    db.add(cert)
    db.flush()
    return cert.id


def _fill_every_table(db):
    """
    Put at least one row in every table in the schema.

    Walks sorted_tables forwards -- parents before children -- keeping each
    table's new primary key so a NOT NULL foreign key further down can point at
    a row that genuinely exists.
    """
    created_pk = {}

    for table in Base.metadata.sorted_tables:
        # Already populated -- by app startup seeding, or by an earlier test in
        # this session. A row is a row for our purposes, and inserting a second
        # one would collide on singletons like app_settings (whose id defaults
        # to 1) and on unique columns like llm_provider_config.name.
        existing = db.execute(table.select().limit(1)).first()
        if existing is not None:
            pk_column = list(table.primary_key.columns)[0]
            created_pk[table.name] = existing._mapping[pk_column.name]
            continue

        values = {}
        for column in table.columns:
            if column.primary_key and isinstance(column.type, Integer):
                continue  # let SQLite autoincrement it
            if column.nullable or column.default is not None or column.server_default is not None:
                continue

            if column.foreign_keys:
                parent = _parent_table(column)
                if parent not in created_pk:
                    pytest.skip(f"{table.name}.{column.name} references unseeded {parent}")
                values[column.name] = created_pk[parent]
            else:
                values[column.name] = _dummy_value(column)

        # A context row (a pin, an association, an enrolment) must name exactly one
        # of a Track or a Domain (the one-context CHECKs): give it the Track.
        if {"subject_id", "learning_domain_id"} <= set(table.columns.keys()) and "subject_id" not in values:
            values["subject_id"] = created_pk["subjects"]

        # A sitting's own rules (exam_sittings' triggers and CHECKs): it belongs to a
        # certification and its result is passed or failed.
        if table.name == "exam_sittings":
            values["subject_id"] = _a_certification(db)
            values["result"] = "passed"

        result = db.execute(table.insert().values(**values))
        created_pk[table.name] = result.inserted_primary_key[0]

    db.commit()
    return created_pk


def _row_counts():
    with test_engine.connect() as conn:
        return {
            table.name: len(conn.execute(table.select()).fetchall())
            for table in Base.metadata.sorted_tables
        }


def test_reset_clears_every_table_in_the_schema(client):
    """
    The assertion the old test was missing. Every table gets a row, and every
    table that is not deliberately reseeded must be empty afterwards.
    """
    db = TestingSessionLocal()
    try:
        _fill_every_table(db)
    finally:
        db.close()

    before = _row_counts()
    assert all(count > 0 for count in before.values()), (
        f"probe failed to populate: {[t for t, c in before.items() if c == 0]}"
    )

    assert client.post("/api/v1/settings/reset-app").status_code == 200

    after = _row_counts()
    survivors = {
        name: count
        for name, count in after.items()
        if count > 0 and name not in RESEEDED_TABLES | KEPT_TABLES
    }
    assert not survivors, f"these tables survived a full reset: {survivors}"


def test_the_probe_points_a_foreign_key_at_its_parent_table_not_its_own():
    """exam_sittings.subject_id has two foreign keys: subjects.id, and the composite
    correction key back to exam_sittings. A set has no fixed order, so taking the
    first one made the probe skip, and the whole-table reset test with it, in some
    runs. The parent is the table that is not the row's own."""
    sittings = Base.metadata.tables["exam_sittings"]
    assert _parent_table(sittings.c.subject_id) == "subjects"
    for table in Base.metadata.sorted_tables:
        for column in table.columns:
            targets = {fk.column.table.name for fk in column.foreign_keys}
            if targets - {table.name}:
                assert _parent_table(column) != table.name, f"{table.name}.{column.name}"


def test_reset_empties_exam_sittings_through_the_preparation_cascade(client):
    """The reset leaves `exam_sittings` to the preparation's cascade: deleting the
    table's rows directly is exactly what its delete trigger refuses while the
    preparation exists, so a reset that tried would fail."""
    from sqlalchemy import text
    from app.models.subject import Subject, SubjectKind

    db = TestingSessionLocal()
    try:
        cert = Subject(name="Reset Sittings Cert", slug="reset-sittings-cert",
                       kind=SubjectKind.CERTIFICATION, certification="Reset Sittings Cert")
        db.add(cert)
        db.commit()
        db.execute(text(
            "INSERT INTO exam_sittings (id, subject_id, sat_on, result, supersedes_id, created_at) VALUES "
            "(9001, :s, '2026-11-01', 'failed', NULL, '2026-11-02'), "
            "(9002, :s, '2026-11-01', 'passed', 9001, '2026-11-03')"
        ), {"s": cert.id})
        db.commit()
    finally:
        db.close()
    assert _row_counts()["exam_sittings"] == 2

    response = client.post("/api/v1/settings/reset-app")

    assert response.status_code == 200, response.text
    assert _row_counts()["exam_sittings"] == 0


def test_reset_keeps_the_migration_markers_so_startup_does_not_redo_them(client):
    """A reset empties the learner's data, not the schema's record of its data steps.

    Emptied, the next startup would run the Domains steps again over data already
    in the new shape: a learner section on a roadmap with no preparation is an
    ordinary shared section after M-3, and M-3 would refuse it and stop startup.
    """
    from app.core.database import apply_lightweight_migrations
    from sqlalchemy import text

    def markers():
        with test_engine.connect() as conn:
            return [tuple(r) for r in conn.execute(text("SELECT name, applied_at FROM schema_migrations ORDER BY name"))]

    before = markers()
    assert {"domains_pins_v1", "domains_m3_v1"} <= {name for name, _ in before}
    assert client.post("/api/v1/settings/reset-app").status_code == 200
    assert markers() == before

    # Shared learner writing on a roadmap no preparation uses: what M-3 refuses.
    roadmap = client.post("/api/v1/roadmaps", json={"title": "After reset"}).json()["id"]
    phase = client.post(f"/api/v1/roadmaps/{roadmap}/phases", json={"name": "P"}).json()["id"]
    topic = client.post(f"/api/v1/roadmaps/{roadmap}/topics", json={"phase_id": phase, "title": "T"}).json()["id"]
    added = client.post(f"/api/v1/roadmaps/{roadmap}/topics/{topic}/guide/sections",
                        json={"title": "Shared", "body": "Notes."})
    assert added.status_code == 201, added.text
    try:
        apply_lightweight_migrations()  # raises MigrationFailedError if a step re-ran and refused
    finally:
        delete_roadmap(client, roadmap)


def test_reset_does_not_keep_the_configured_ai_provider(client):
    """
    Called out separately because it is the one with a privacy edge: someone
    resetting to hand the machine on, or to start clean, must not keep a
    provider row pointing at their stored credential.
    """
    from app.models.llm_config import LLMProviderConfig

    db = TestingSessionLocal()
    try:
        db.add(
            LLMProviderConfig(
                name="Reset Probe Provider",
                profile_key="llamafile",
                api_key_ref="env:SOME_KEY_THAT_IS_NOT_SET",
            )
        )
        db.commit()
    finally:
        db.close()

    assert client.post("/api/v1/settings/reset-app").status_code == 200

    db = TestingSessionLocal()
    try:
        remaining = (
            db.query(LLMProviderConfig)
            .filter(LLMProviderConfig.name == "Reset Probe Provider")
            .first()
        )
    finally:
        db.close()

    assert remaining is None, "the user's configured provider survived a full reset"


def test_reset_restores_the_built_in_content_a_fresh_install_has(client):
    """
    Emptying every table is only half of "brand-new empty state". A fresh
    install has the built-in system design prompts and interview questions, so a
    reset that leaves those empty until the next server restart has not actually
    restored a fresh install.
    """
    assert client.post("/api/v1/settings/reset-app").status_code == 200

    counts = _row_counts()
    assert counts["system_design_prompts"] > 0, "built-in prompts were not restored"
    assert counts["interview_questions"] > 0, "built-in interview questions were not restored"


def test_reset_restores_default_settings(client):
    """Settings come back as the model's declared defaults, not as whatever the
    user last saved."""
    client.put(
        "/api/v1/settings",
        json={
            "theme": "dark",
            "timer_sound_enabled": False,
            "initial_seed_completed": True,
            "default_target_role": "Staff SRE",
        },
    )

    assert client.post("/api/v1/settings/reset-app").status_code == 200

    settings = client.get("/api/v1/settings").json()
    assert settings["theme"] == "light"
    assert settings["timer_sound_enabled"] is True
    assert settings["default_target_role"] is None
