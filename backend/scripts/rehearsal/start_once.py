# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""Domain navigation Phase 4, rehearsal C: one real PrepBench start (the lifespan: prepare_database, seeders) of the code in CODE against DB, in a fresh
process. Optional: --fail-order makes the current release's order step raise, to rehearse a failed start and its
retry (the injected failure is the only thing not from the release's own code). Prints JSON, no names."""
import json, os, sqlite3, sys
from pathlib import Path

def outside_repo(path: Path) -> Path:
    """Rehearsal files live outside every git checkout: copies of the learner's data never go into a
    repository, and the learner's own database (inside the main checkout) is never a target (CLAUDE.md rule 1)."""
    path = Path(path).resolve()
    for folder in (path, *path.parents):
        if (folder / ".git").exists():
            raise SystemExit(f"refusing to use {path}: it is inside the git checkout {folder}")
    return path

code, db = Path(sys.argv[1]), outside_repo(Path(sys.argv[2])); fail = "--fail-order" in sys.argv  # usage: start_once.py <backend folder> <db> [--fail-order]
work = db.parent / "_runtime"; work.mkdir(exist_ok=True)
os.environ["SQLALCHEMY_DATABASE_URI"] = f"sqlite:///{db.as_posix()}"
os.environ["PREPBENCH_RECORDINGS_DIR"] = str(work / "recordings")
os.environ["PREPBENCH_SECRETS_DIR"] = str(work / "secrets")
os.environ["PREPBENCH_LAB_DIR"] = str(work / "lab")
os.environ["GEMINI_API_KEY"] = ""
os.chdir(code); sys.path.insert(0, str(code))
backups = db.parent / "backups"
before = sorted(p.name for p in backups.glob("*.db")) if backups.exists() else []
import app.core.database as dbm
if Path(dbm.engine.url.database).resolve() != db.resolve():  # the release must honour SQLALCHEMY_DATABASE_URI
    raise SystemExit(f"refusing to start: this release's engine is not the rehearsal copy ({dbm.engine.url.database})")
if fail:
    def boom(_engine):
        raise RuntimeError("rehearsal: injected failure in the order step")
    dbm._domains_order_v1 = boom
from fastapi.testclient import TestClient
from app.main import app
out = {"code": code.parent.name, "fail_injected": fail}
try:
    with TestClient(app) as c:
        out["started"] = True
        out["served"] = {u: c.get(u).status_code for u in ("/api/v1/subjects", "/api/v1/learning-domains", "/api/v1/home")}
except Exception as exc:
    out["started"] = False
    out["error_type"] = type(exc).__name__
    out["error"] = str(exc)
dbm.engine.dispose()
after = sorted(p.name for p in backups.glob("*.db")) if backups.exists() else []
out["new_backups"] = [n for n in after if n not in before]
if db.exists():
    con = sqlite3.connect(f"file:{db.as_posix()}?mode=ro", uri=True)
    tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    out["markers"] = [r[0] for r in con.execute("SELECT name FROM schema_migrations ORDER BY applied_at")] if "schema_migrations" in tables else []
    out["has_position_column"] = "learning_domain_position" in {r[1] for r in con.execute("PRAGMA table_info(subjects)")}
    out["has_sittings_table"] = "exam_sittings" in tables
    out["integrity"] = con.execute("PRAGMA integrity_check").fetchone()[0]
    con.close()
print("RESULT " + json.dumps(out))
