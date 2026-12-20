# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""Domain navigation Phase 4, rehearsal C: a failed first start, its retry, then the documented recovery (docs/wiki/Domains.md, Recovery), on
disposable copies of the consolidated snapshot. Every start is a real start of a release's code (start_once.py)."""
import hashlib, json, shutil, sqlite3, subprocess, sys
from pathlib import Path

def outside_repo(path: Path) -> Path:
    """Rehearsal files live outside every git checkout: copies of the learner's data never go into a
    repository, and the learner's own database (inside the main checkout) is never a target (CLAUDE.md rule 1)."""
    path = Path(path).resolve()
    for folder in (path, *path.parents):
        if (folder / ".git").exists():
            raise SystemExit(f"refusing to use {path}: it is inside the git checkout {folder}")
    return path

# usage: recovery.py <work folder> <python> <this release's backend> <previous release's backend> <baseline.db>
W = outside_repo(Path(sys.argv[1])) / "recovery"; PY = sys.argv[2]; CUR = Path(sys.argv[3]); PREV = Path(sys.argv[4])
BASE = outside_repo(Path(sys.argv[5])); T = Path(__file__).resolve().parent / "start_once.py"
shutil.rmtree(W, ignore_errors=True)
def start(code, db, *flags):
    p = subprocess.run([PY, str(T), str(code), str(db), *flags], capture_output=True, text=True)
    line = [l for l in p.stdout.splitlines() if l.startswith("RESULT ")]
    if not line:
        raise SystemExit(f"start failed to report: {p.stderr[-2000:]}")
    return json.loads(line[-1][7:])
def dump_hash(db):
    con = sqlite3.connect(f"file:{Path(db).as_posix()}?mode=ro", uri=True)
    h = hashlib.sha256("\n".join(con.iterdump()).encode()).hexdigest(); con.close(); return h
def install(name):
    d = W / name; (d / "backups").mkdir(parents=True); shutil.copyfile(BASE, d / "exam_simulator.db"); return d
report = {"baseline_dump": dump_hash(BASE)[:16]}

# 1-2. A failed first start of this release, then the retry.
inst = install("attempt")
decoy = inst / "backups" / "pre-domains-pins-v1-20261210T090529000000Z.db"   # another step's backup (decoy)
shutil.copyfile(BASE, decoy)
first = start(CUR, inst / "exam_simulator.db", "--fail-order")
retry = start(CUR, inst / "exam_simulator.db")
again = start(CUR, inst / "exam_simulator.db")                 # an upgraded install: no data step pending
report["first_start"] = {k: first.get(k) for k in ("started", "error_type", "new_backups", "markers", "has_position_column", "has_sittings_table", "integrity")}
msg = first.get("error", "")
report["refusal_message"] = {
    "points_to_recovery_steps": "Recovery steps in docs/wiki/Domains.md" in msg,
    "earliest_of_current_attempt": "earliest backup from the current upgrade attempt" in msg,
    "names_order_prefix": "pre-domains-order-v1-" in msg,
    "not_newer_retry": "Do not select a later backup with the same prefix merely because it is newer" in msg,
    "never_another_step": "Never use a backup named after another step" in msg,
    "stop_if_unsure": "If you can't identify that backup, stop and do not guess" in msg,
    "no_backup_case": "restore nothing" in msg,
}
report["retry_start"] = {k: retry.get(k) for k in ("started", "new_backups", "markers", "integrity")}
report["third_start_upgraded"] = {k: again.get(k) for k in ("started", "new_backups")}
first_b, retry_b = (inst / "backups" / first["new_backups"][0]), (inst / "backups" / retry["new_backups"][0])
def shape(db):
    con = sqlite3.connect(f"file:{db.as_posix()}?mode=ro", uri=True)
    t = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    r = {"position_column": "learning_domain_position" in {x[1] for x in con.execute("PRAGMA table_info(subjects)")},
         "sittings_table": "exam_sittings" in t,
         "order_marker": bool(con.execute("SELECT 1 FROM schema_migrations WHERE name='domains_order_v1'").fetchone())}
    con.close(); return r
report["first_backup"] = {"equals_pre_upgrade": dump_hash(first_b) == dump_hash(BASE), **shape(first_b)}
report["retry_backup"] = {"equals_pre_upgrade": dump_hash(retry_b) == dump_hash(BASE), **shape(retry_b)}
upgraded_copy = W / "upgraded.db"; shutil.copyfile(inst / "exam_simulator.db", upgraded_copy)

# 3. The documented recovery: stop (nothing running), move the database and its -wal/-shm aside, copy to
# exam_simulator.db the earliest backup of the current attempt named after this upgrade's first data step
# (pre-domains-order-v1-), never a later retry's, never another step's; then start the previous release.
aside = inst / "aside"; aside.mkdir()
for n in ("exam_simulator.db", "exam_simulator.db-wal", "exam_simulator.db-shm"):
    if (inst / n).exists():
        shutil.move(str(inst / n), str(aside / n))
names = sorted(p.name for p in (inst / "backups").glob("*.db"))
candidates = [n for n in names if n.startswith("pre-domains-order-v1-")]   # this upgrade's first step only
chosen = min(candidates)                                                   # UTC stamps sort in time order
report["selection"] = {"backups_present": len(names), "named_for_this_step": len(candidates),
                       "other_step_excluded": decoy.name not in candidates,
                       "chosen_is_first_backup": chosen == first_b.name, "retry_not_chosen": chosen != retry_b.name}
shutil.copyfile(inst / "backups" / chosen, inst / "exam_simulator.db")
report["restored_equals_pre_upgrade"] = dump_hash(inst / "exam_simulator.db") == dump_hash(BASE)
prev_on_restored = start(PREV, inst / "exam_simulator.db")
report["previous_release_on_restored"] = {k: prev_on_restored.get(k) for k in ("started", "served", "new_backups", "markers", "integrity")}
report["restored_after_previous_start_equals_pre_upgrade"] = dump_hash(inst / "exam_simulator.db") == dump_hash(BASE)

# 4. The previous release on an upgraded database: it ignores the extra column and table.
prev_on_upgraded = start(PREV, upgraded_copy)
report["previous_release_on_upgraded"] = {k: prev_on_upgraded.get(k) for k in ("started", "served", "new_backups", "has_position_column", "has_sittings_table", "integrity")}

# 5. No backup: a fresh install takes none.
fresh = W / "fresh"; fresh.mkdir()
f = start(CUR, fresh / "exam_simulator.db")
report["fresh_install"] = {k: f.get(k) for k in ("started", "new_backups", "markers")}
print(json.dumps(report, indent=1))
