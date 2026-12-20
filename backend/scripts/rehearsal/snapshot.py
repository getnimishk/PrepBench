# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""Domain navigation Phase 4, rehearsal A: a file-copy snapshot of the learner's database (CLAUDE.md: rehearse on a file copy of the .db and -wal,
never open the learner's file through SQLite). Reads bytes only; writes only under the rehearsal folder."""
import hashlib, json, shutil, sys
from pathlib import Path

def outside_repo(path: Path) -> Path:
    """Rehearsal files live outside every git checkout: copies of the learner's data never go into a
    repository, and the learner's own database (inside the main checkout) is never a target (CLAUDE.md rule 1)."""
    path = Path(path).resolve()
    for folder in (path, *path.parents):
        if (folder / ".git").exists():
            raise SystemExit(f"refusing to use {path}: it is inside the git checkout {folder}")
    return path

SRC = Path(sys.argv[1]); OUT = outside_repo(Path(sys.argv[2]))  # usage: snapshot.py <data folder> <work folder>
NAMES = ["exam_simulator.db", "exam_simulator.db-wal", "exam_simulator.db-shm"]
def facts(d):
    r = {}
    for n in NAMES:
        p = d / n
        if p.exists():
            st = p.stat()
            r[n] = {"size": st.st_size, "mtime_ns": st.st_mtime_ns, "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
    return r
before = facts(SRC)
for label in ("snapA", "snapB"):
    dest = OUT / label; dest.mkdir(parents=True, exist_ok=True)
    for n in NAMES[:2]:
        shutil.copyfile(SRC / n, dest / n)
after = facts(SRC)
a, b = facts(OUT / "snapA"), facts(OUT / "snapB")
res = {
    "original_unchanged": before == after,
    "copies_identical": all(a[n]["sha256"] == b[n]["sha256"] for n in NAMES[:2]),
    "copies_match_original": all(a[n]["sha256"] == before[n]["sha256"] for n in NAMES[:2]),
    "original": {n: {"size": v["size"], "sha256": v["sha256"][:16]} for n, v in before.items()},
}
print(json.dumps(res, indent=1))
