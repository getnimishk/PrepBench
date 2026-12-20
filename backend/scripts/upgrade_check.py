# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
The upgrade path, run against a copy of the database it will actually meet
(plan §32).

backend/tests/test_phase2_migrations.py proves the migration on a synthetic old
schema. This proves it on the real one: the learner's own database, with the
question banks they imported by hand, copied and upgraded so that the answer to
"will this install survive the next start?" is a result rather than a hope.

The original is opened read-only and copied with SQLite's backup API. Nothing is
written to it at any point; every check runs on the copy, in a temporary folder.

    cd backend && ./.venv/Scripts/python.exe scripts/upgrade_check.py [path-to.db]
"""
import os
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent
SOURCE = Path(sys.argv[1]) if len(sys.argv) > 1 else BACKEND / "data" / "exam_simulator.db"

TMP = Path(tempfile.mkdtemp(prefix="prepbench-upgrade-"))
COPY = TMP / "upgraded.db"
FRESH = TMP / "fresh.db"

os.environ["SQLALCHEMY_DATABASE_URI"] = f"sqlite:///{COPY.as_posix()}"
os.environ["PREPBENCH_RECORDINGS_DIR"] = str(TMP / "recordings")
os.environ["PREPBENCH_SECRETS_DIR"] = str(TMP / "secrets")
os.environ["GEMINI_API_KEY"] = ""
sys.path.insert(0, str(BACKEND))


def copy_read_only(source: Path, destination: Path) -> None:
    """A consistent copy, without opening the original for writing."""
    source_connection = sqlite3.connect(f"file:{source.as_posix()}?mode=ro", uri=True)
    try:
        target = sqlite3.connect(destination)
        try:
            source_connection.backup(target)
        finally:
            target.close()
    finally:
        source_connection.close()


def counts(path: Path) -> dict:
    db = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
    try:
        tables = [r[0] for r in db.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
        )]
        return {t: db.execute(f"SELECT COUNT(*) FROM '{t}'").fetchone()[0] for t in tables}
    finally:
        db.close()


def schema(path: Path) -> dict:
    db = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
    try:
        out = {}
        for (table,) in db.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"):
            columns = {row[1] for row in db.execute(f"PRAGMA table_info('{table}')")}
            indexes = {row[1] for row in db.execute(f"PRAGMA index_list('{table}')") if not row[1].startswith("sqlite_autoindex")}
            out[table] = (columns, indexes)
        return out
    finally:
        db.close()


OWNER_COLUMNS = ("subject_id", "learning_domain_id", "enrolment_id")


def owner_rows(path: Path) -> dict:
    """Every row's owner columns, by table and rowid: whose record each row is.

    Domain navigation Phase 4 (spec §5.9, step 4): an upgrade, a move and a deletion must
    leave every record's owner as it was. Only ids are read; nothing is printed from it.
    """
    db = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
    try:
        out = {}
        for (table,) in db.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"):
            present = [c for c in (row[1] for row in db.execute(f"PRAGMA table_info('{table}')")) if c in OWNER_COLUMNS]
            if present:
                cols = ", ".join(present)
                out[table] = {row[0]: dict(zip(present, row[1:]))
                              for row in db.execute(f"SELECT rowid, {cols} FROM '{table}'")}
        return out
    finally:
        db.close()


def owners_changed(before: dict, after: dict, skip: tuple = ()) -> dict:
    """Rows present before whose owner columns differ after (or that are gone), per table.

    Only the owner columns a row had before are compared, so a release that adds an owner
    column to an existing table is not reported as changing every row of it."""
    changed = {}
    for table, rows in before.items():
        if table in skip:
            continue
        now = after.get(table, {})
        bad = sum(1 for rowid, owner in rows.items()
                  if rowid not in now or any(now[rowid].get(col) != value for col, value in owner.items()))
        if bad:
            changed[table] = bad
    return changed


def domain_members(path: Path) -> dict:
    """Each Domain's members, in the order the previous release showed them (display order,
    then name) and in the order the upgrade's backfill gives (created_at, then id). Ids only."""
    db = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
    try:
        out = {}
        domains = db.execute(
            "SELECT id, deleted_at IS NOT NULL FROM learning_domains ORDER BY deleted_at IS NOT NULL, display_order, name"
        ).fetchall()
        for domain_id, deleted in domains:
            shown = [r[0] for r in db.execute(
                "SELECT id FROM subjects WHERE learning_domain_id = ? ORDER BY display_order, name", (domain_id,))]
            created = [r[0] for r in db.execute(
                "SELECT id FROM subjects WHERE learning_domain_id = ? ORDER BY created_at, id", (domain_id,))]
            out[domain_id] = {"deleted": bool(deleted), "shown": shown, "created": created}
        return out
    finally:
        db.close()


def positions(path: Path) -> dict:
    """subject id -> (Domain id, position)."""
    db = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
    try:
        return {r[0]: (r[1], r[2]) for r in db.execute(
            "SELECT id, learning_domain_id, learning_domain_position FROM subjects")}
    finally:
        db.close()


def domain_problems(place: dict) -> list:
    """Each Domain's positions are exactly 1..n, and a preparation with no Domain has none."""
    problems, by_domain = [], {}
    for subject_id, (domain_id, position) in place.items():
        if domain_id is None:
            if position is not None:
                problems.append(f"a preparation with no Domain has position {position}")
        else:
            by_domain.setdefault(domain_id, []).append(position)
    for domain_id, got in by_domain.items():
        if sorted(p for p in got if p is not None) != list(range(1, len(got) + 1)) or None in got:
            problems.append(f"a Domain's positions are not 1..{len(got)}")
    return problems


def moved_problems(place: dict) -> list:
    """After a move: members hold distinct positions, and no preparation without a Domain has one.
    A Domain someone left keeps a gap (by design, plan §6); only the backfill promises 1..n."""
    problems, by_domain = [], {}
    for subject_id, (domain_id, position) in place.items():
        if domain_id is None and position is not None:
            problems.append(f"a preparation with no Domain has position {position}")
        elif domain_id is not None:
            by_domain.setdefault(domain_id, []).append(position)
    for got in by_domain.values():
        if None in got or len(set(got)) != len(got):
            problems.append("a Domain's members do not hold distinct positions")
    return problems


def check_order_after_upgrade(members: dict, place: dict) -> list:
    """The backfill numbered each Domain by created_at, then id; membership is unchanged.
    Prints each Domain's order change anonymously: members are labelled by their place in
    the order the previous release showed, so "2, 1, 3" means the first two swapped."""
    problems = domain_problems(place)
    for n, (domain_id, m) in enumerate(members.items(), 1):
        now = sorted((s for s, (d, _) in place.items() if d == domain_id), key=lambda s: place[s][1] or 0)
        if set(now) != set(m["shown"]):
            problems.append(f"Domain D{n}'s membership changed in the upgrade")
            continue
        if now != m["created"]:
            problems.append(f"Domain D{n} is not numbered by created_at, then id")
        label = {s: i for i, s in enumerate(m["shown"], 1)}
        shown = ", ".join(str(label[s]) for s in m["shown"])
        new = ", ".join(str(label[s]) for s in now)
        state = "deleted" if m["deleted"] else "live"
        print(f"  D{n} ({state}, {len(now)} members): shown before {shown} -> stored order {new}"
              f"{'  (CHANGED)' if shown != new else '  (unchanged)'}")
    return problems


def main() -> int:
    if not SOURCE.exists():
        print(f"No database at {SOURCE}; nothing to upgrade.")
        return 0

    print(f"Source: {SOURCE} ({SOURCE.stat().st_size / 1_000_000:.1f} MB), read-only")
    before_bytes = SOURCE.read_bytes()
    copy_read_only(SOURCE, COPY)
    before = counts(COPY)
    owners_before = owner_rows(COPY)
    members_before = domain_members(COPY)

    # The lifespan runs prepare_database (the backup, create_all, the migrations), the
    # seeders and the evidence reconciliation -- the whole of what a real start does.
    from fastapi.testclient import TestClient  # noqa: E402
    from sqlalchemy import create_engine  # noqa: E402

    from app.core.database import Base, apply_lightweight_migrations, engine  # noqa: E402
    from app.main import app  # noqa: E402

    assert "upgraded.db" in str(engine.url), "refusing to run against anything but the copy"

    with TestClient(app) as client:
        # Twice: an upgrade that is not idempotent breaks the second start, not the first.
        apply_lightweight_migrations()

        after = counts(COPY)
        lost = {t: (before[t], after.get(t, 0)) for t in before if after.get(t, 0) < before[t]}
        print(f"Rows before/after: {sum(before.values())} -> {sum(after.values())}")
        if lost:
            print(f"  ROWS LOST: {lost}")

        fresh_engine = create_engine(f"sqlite:///{FRESH.as_posix()}")
        Base.metadata.create_all(bind=fresh_engine)
        fresh_engine.dispose()

        upgraded_schema, fresh_schema = schema(COPY), schema(FRESH)
        differences = []
        for table, (columns, indexes) in fresh_schema.items():
            if table not in upgraded_schema:
                differences.append(f"{table}: missing from the upgraded database")
                continue
            missing_columns = columns - upgraded_schema[table][0]
            missing_indexes = indexes - upgraded_schema[table][1]
            if missing_columns:
                differences.append(f"{table}: columns missing after upgrade: {sorted(missing_columns)}")
            if missing_indexes:
                differences.append(f"{table}: indexes missing after upgrade: {sorted(missing_indexes)}")
        print(f"Schema: {len(fresh_schema)} tables in a fresh database, {len(differences)} differences after upgrade")
        for line in differences:
            print(f"  {line}")

        integrity = sqlite3.connect(f"file:{COPY.as_posix()}?mode=ro", uri=True)
        try:
            ok = integrity.execute("PRAGMA integrity_check").fetchone()[0]
            broken_keys = integrity.execute("PRAGMA foreign_key_check").fetchall()
            orphans = {
                "answers with no session": "SELECT COUNT(*) FROM exam_answers a LEFT JOIN exam_sessions s ON s.id = a.session_id WHERE s.id IS NULL",
                "answers with no question": "SELECT COUNT(*) FROM exam_answers a LEFT JOIN questions q ON q.id = a.question_id WHERE q.id IS NULL",
                "options with no question": "SELECT COUNT(*) FROM question_options o LEFT JOIN questions q ON q.id = o.question_id WHERE q.id IS NULL",
                "topics with no roadmap": "SELECT COUNT(*) FROM roadmap_topics t LEFT JOIN roadmaps r ON r.id = t.roadmap_id WHERE r.id IS NULL",
                "schedule rows with no question": "SELECT COUNT(*) FROM spaced_repetition s LEFT JOIN questions q ON q.id = s.question_id WHERE q.id IS NULL",
            }
            found = {name: integrity.execute(sql).fetchone()[0] for name, sql in orphans.items()}
        finally:
            integrity.close()
        print(f"integrity_check: {ok}; foreign_key_check: {len(broken_keys)} problems")
        print(f"Orphans: {found}")

        # The Domains data steps (spec v1.0 §9.5): each one's verified counts, to compare
        # with the counts expected on the day of release, and the backup taken before them.
        from app.core.database import DOMAINS_DATA_STEPS  # noqa: E402

        markers_db = sqlite3.connect(f"file:{COPY.as_posix()}?mode=ro", uri=True)
        try:
            markers = dict(markers_db.execute("SELECT name, detail FROM schema_migrations").fetchall())
        finally:
            markers_db.close()
        for step in DOMAINS_DATA_STEPS:
            print(f"Data step {step}: {markers.get(step, 'NOT RUN')}")
        missing_steps = [step for step in DOMAINS_DATA_STEPS if step not in markers]
        backups = sorted(p.name for p in (TMP / "backups").glob("*.db"))
        print(f"Backups taken before the data steps: {backups or 'none'}")

        # Domain navigation Phase 4 (spec §5.9, step 4): the order backfill and ownership.
        print(f"Domain order ({len(members_before)} Domains; members labelled by the previous display order):")
        order_problems = check_order_after_upgrade(members_before, positions(COPY))
        for line in order_problems:
            print(f"  ORDER PROBLEM: {line}")
        upgrade_owner_changes = owners_changed(owners_before, owner_rows(COPY))
        print(f"Owners after upgrade: {sum(len(r) for r in owners_before.values())} rows in "
              f"{len(owners_before)} tables, {upgrade_owner_changes or 'none'} changed")

        # And it serves: the screens a start lands on, against the upgraded copy.
        served = {}
        for name, url in (
            ("preparations", "/api/v1/subjects"),
            ("home", "/api/v1/home"),
            ("questions", "/api/v1/questions?limit=5"),
            ("review queue", "/api/v1/review/queue"),
            ("insights", "/api/v1/analytics/domain-performance"),
            ("storage", "/api/v1/system/storage"),
            ("review counts", "/api/v1/review/counts"),
            ("search", "/api/v1/search?q=the"),
            ("profile", "/api/v1/profile"),
        ):
            served[name] = client.get(url).status_code
        # The Domains release (spec §12, E3): the Domains list, and every preparation's
        # roadmaps, Workspace and Evidence -- the screens that read the data the M-3 step
        # moved (associations, enrolments, progress, private sections).
        for name, url in (
            ("domains", "/api/v1/learning-domains?include_deleted=true"),
            ("roadmaps, no context", "/api/v1/roadmaps?unassigned=true"),
            ("workspace, no context", "/api/v1/workspace"),
            ("evidence, no context", "/api/v1/evidence"),
        ):
            served[name] = client.get(url).status_code
        subjects = client.get("/api/v1/subjects").json()
        per_preparation = {"roadmaps": 0, "workspace": 0, "evidence": 0, "failed": []}
        for subject in subjects:
            for surface, url in (("roadmaps", "/api/v1/roadmaps"), ("workspace", "/api/v1/workspace"),
                                 ("evidence", "/api/v1/evidence")):
                code = client.get(url, params={"subject_id": subject["id"]}).status_code
                if code == 200:
                    per_preparation[surface] += 1
                else:
                    per_preparation["failed"].append(f"{surface} for preparation {subject['id']}: {code}")
        served["per preparation"] = 200 if not per_preparation["failed"] else 500
        domains = [d for d in client.get("/api/v1/learning-domains").json() if not d.get("deleted_at")]
        for n, domain in enumerate(domains, 1):
            served[f"delete-preview, Domain {n} of {len(domains)}"] = client.get(
                f"/api/v1/learning-domains/{domain['id']}/delete-preview").status_code
            served_order = [t["id"] for t in domain["tracks"]]
            stored = sorted(served_order, key=lambda s: positions(COPY)[s][1] or 0)
            if served_order != stored:
                order_problems.append("a Domain's preparations are not served in their stored order")
        print(f"Endpoints: {served}")
        print(f"Per preparation ({len(subjects)}): {per_preparation}")

        # Moves and deletion on the copy, last (spec §5.9 step 4): they change the copy only.
        move_problems = []
        owners_before_moves = owner_rows(COPY)
        for domain in domains:
            ids = [t["id"] for t in domain["tracks"]]
            if len(ids) < 2:
                continue
            res = client.put(f"/api/v1/learning-domains/{domain['id']}/order", json={"subject_ids": ids[::-1]})
            if res.status_code != 200 or [t["id"] for t in res.json()["tracks"]] != ids[::-1]:
                move_problems.append(f"reordering a Domain: {res.status_code}")
            place = positions(COPY)
            if domain_problems(place) or sorted(ids, key=lambda s: place[s][1]) != ids[::-1]:
                move_problems.append("a reordered Domain's stored positions are not 1..n in the new order")
            leaving, staying = ids[-1], ids[-2::-1]  # the first in the reversed order, then the rest in it
            res = client.put(f"/api/v1/subjects/{leaving}/learning-domain", json={"learning_domain_id": None})
            place = positions(COPY)
            kept = [place[s][1] for s in staying]
            if (res.status_code != 200 or place[leaving] != (None, None) or moved_problems(place)
                    or kept != sorted(kept)):
                move_problems.append(f"leaving a Domain: {res.status_code}")
            res = client.put(f"/api/v1/subjects/{leaving}/learning-domain", json={"learning_domain_id": domain["id"]})
            place = positions(COPY)
            if (res.status_code != 200 or place[leaving] != (domain["id"], max(kept) + 1)
                    or moved_problems(place)):
                move_problems.append(f"joining a Domain goes last: {res.status_code}")
        # A move between Domains (one request: leave one, join the other last), when there are two.
        if len(domains) >= 2:
            target = max(domains, key=lambda d: len(d["tracks"]))
            source = next((d for d in domains if d is not target and d["tracks"]), None)
            if source is not None:
                mover = source["tracks"][0]["id"]
                before_target = [place_[1] for s, place_ in positions(COPY).items() if place_[0] == target["id"]]
                res = client.put(f"/api/v1/subjects/{mover}/learning-domain", json={"learning_domain_id": target["id"]})
                place = positions(COPY)
                if (res.status_code != 200 or place[mover] != (target["id"], max(before_target) + 1)
                        or moved_problems(place)):
                    move_problems.append(f"moving between Domains: {res.status_code}")
        # A move changes only the moved preparation's Domain and position; every other record
        # (attempts, enrolments, questions, sessions) keeps its owner.
        move_owner_changes = owners_changed(owners_before_moves, owner_rows(COPY), skip=("subjects",))
        owners_before_delete = owner_rows(COPY)
        deletions = {"tombstoned": 0, "deleted": 0}
        domains = [d for d in client.get("/api/v1/learning-domains").json() if not d.get("deleted_at")]
        for domain in domains:
            members = [t["id"] for t in domain["tracks"]]
            res = client.delete(f"/api/v1/learning-domains/{domain['id']}")
            if res.status_code != 200:
                move_problems.append(f"deleting a Domain: {res.status_code}")
                continue
            deletions[res.json()["outcome"]] += 1
            place = positions(COPY)
            if any(place[s] != (None, None) for s in members):
                move_problems.append("a deleted Domain's preparations did not become standalone")
        # A deletion removes the Domain's pins and roadmap associations and clears its
        # members' Domain (by design); every other record keeps its owner.
        delete_owner_changes = owners_changed(
            owners_before_delete, owner_rows(COPY), skip=("subjects", "context_pack_pins", "roadmap_associations"))
        print(f"Moves and deletion on the copy: {len(domains)} Domains, {deletions}; "
              f"problems: {move_problems or 'none'}; owners changed by moves: {move_owner_changes or 'none'}; "
              f"owners changed by deletion: {delete_owner_changes or 'none'}")

    unchanged = SOURCE.read_bytes() == before_bytes
    print(f"Original database unchanged: {unchanged}")

    failures = (
        bool(lost) or bool(differences) or ok != "ok" or bool(broken_keys)
        or any(v for v in found.values()) or any(code != 200 for code in served.values())
        or not unchanged or bool(missing_steps)
        or bool(order_problems) or bool(upgrade_owner_changes) or bool(move_problems) or bool(move_owner_changes) or bool(delete_owner_changes)
    )
    print("\n" + ("FAIL" if failures else "PASS"))
    # The copy holds the learner's data, so it must not outlive the check. On Windows a
    # file the engine's pool still holds open can't be deleted, and ignore_errors hid
    # that: dispose first, then say so if anything is left.
    engine.dispose()
    shutil.rmtree(TMP, ignore_errors=True)
    if TMP.exists():
        print(f"WARNING: could not delete {TMP}; it holds a copy of the database. Delete it by hand.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
