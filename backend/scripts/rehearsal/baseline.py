# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""Domain navigation Phase 4, rehearsal A: consolidate the file copy into one standalone .db (SQLite backup API, on the COPY), then inspect,
read-only, only what Domain membership and order need. Prints no names: Domains are D1.., members are labelled by
their position in the order the previous release displays (display_order, then name)."""
import json, sqlite3, sys
from pathlib import Path

def outside_repo(path: Path) -> Path:
    """Rehearsal files live outside every git checkout: copies of the learner's data never go into a
    repository, and the learner's own database (inside the main checkout) is never a target (CLAUDE.md rule 1)."""
    path = Path(path).resolve()
    for folder in (path, *path.parents):
        if (folder / ".git").exists():
            raise SystemExit(f"refusing to use {path}: it is inside the git checkout {folder}")
    return path

SNAP = outside_repo(Path(sys.argv[1])) / "exam_simulator.db"; BASE = outside_repo(Path(sys.argv[2]))  # usage: baseline.py <snapshot folder> <baseline.db>
src = sqlite3.connect(f"file:{SNAP.as_posix()}", uri=True)
dst = sqlite3.connect(BASE); src.backup(dst); dst.close(); src.close()
db = sqlite3.connect(f"file:{BASE.as_posix()}?mode=ro", uri=True)
q = lambda s, *a: db.execute(s, a).fetchall()
cols = {r[1] for r in q("PRAGMA table_info(subjects)")}
tables = {r[0] for r in q("SELECT name FROM sqlite_master WHERE type='table'")}
out = {
    "integrity_check": q("PRAGMA integrity_check")[0][0],
    "foreign_key_check_problems": len(q("PRAGMA foreign_key_check")),
    "tables": len([t for t in tables if not t.startswith("sqlite_")]),
    "markers": [(n, a) for n, a in q("SELECT name, applied_at FROM schema_migrations ORDER BY applied_at")],
    "subjects_has_learning_domain_position": "learning_domain_position" in cols,
    "exam_sittings_table": "exam_sittings" in tables,
    "subjects": q("SELECT COUNT(*) FROM subjects")[0][0],
    "subjects_in_a_domain": q("SELECT COUNT(*) FROM subjects WHERE learning_domain_id IS NOT NULL")[0][0],
    "subjects_null_created_at": q("SELECT COUNT(*) FROM subjects WHERE created_at IS NULL")[0][0],
    "exam_sessions": q("SELECT COUNT(*) FROM exam_sessions")[0][0],
    "exam_sessions_null_start_time": q("SELECT COUNT(*) FROM exam_sessions WHERE start_time IS NULL")[0][0],
    "domains": [],
}
domains = q("SELECT id, deleted_at IS NOT NULL FROM learning_domains ORDER BY deleted_at IS NOT NULL, display_order, name")
for i, (did, deleted) in enumerate(domains, 1):
    old = q("SELECT id FROM subjects WHERE learning_domain_id=? ORDER BY display_order, name", did)
    new = q("SELECT id FROM subjects WHERE learning_domain_id=? ORDER BY created_at, id", did)
    label = {sid: n for n, (sid,) in enumerate(old, 1)}
    ties = q("SELECT COUNT(*) FROM (SELECT created_at FROM subjects WHERE learning_domain_id=? GROUP BY created_at HAVING COUNT(*)>1)", did)[0][0]
    out["domains"].append({
        "domain": f"D{i}", "deleted": bool(deleted), "members": len(old),
        "archived_members": q("SELECT COUNT(*) FROM subjects WHERE learning_domain_id=? AND is_archived=1", did)[0][0],
        "previous_display_order": [label[s] for (s,) in old],
        "backfill_order_by_created_at": [label[s] for (s,) in new],
        "order_changes": [label[s] for (s,) in old] != [label[s] for (s,) in new],
        "created_at_ties": ties,
    })
# The plan's expectation (measured 2026-12-11): Databricks backfills as Data Platform, Associate, Professional.
# Checked in memory; only the boolean is printed.
dbx = q("SELECT id FROM learning_domains WHERE name LIKE '%Databricks%' AND deleted_at IS NULL")
if dbx:
    names = [n for (n,) in q("SELECT name FROM subjects WHERE learning_domain_id=? ORDER BY created_at, id", dbx[0][0])]
    want = ["Data Platform", "Associate", "Professional"]
    idx = [next((i for i, n in enumerate(names) if w.lower() in n.lower()), None) for w in want]
    out["databricks_expectation_holds"] = None not in idx and idx == sorted(idx)
print(json.dumps(out, indent=1))
db.close()
