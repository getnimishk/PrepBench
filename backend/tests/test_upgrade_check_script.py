# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
scripts/upgrade_check.py: its safety guards and its checks (Phase 4 minors U1, U2).

The script rewrites os.environ and makes a temp folder when imported, so it is only ever run
here in a subprocess. Its rules live in scripts/upgrade_check_rules.py, which touches nothing
at import, and are tested directly, each with a negative control: a check that can't fail
proves nothing.
"""
import importlib.util
import os
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parent.parent / "scripts"
SCRIPT = SCRIPTS / "upgrade_check.py"


def _rules():
    spec = importlib.util.spec_from_file_location("upgrade_check_rules", SCRIPTS / "upgrade_check_rules.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _run(args, temp: Path):
    """Runs a copy of the script from a folder of its own, so even a regressed default path
    points at nothing of the learner's: the script finds its default relative to itself."""
    temp.mkdir(parents=True, exist_ok=True)
    home = temp.parent / "script-copy" / "scripts"
    home.mkdir(parents=True, exist_ok=True)
    for name in ("upgrade_check.py", "upgrade_check_rules.py"):
        if (SCRIPTS / name).exists():
            (home / name).write_bytes((SCRIPTS / name).read_bytes())
    env = {**os.environ, "TEMP": str(temp), "TMP": str(temp), "TMPDIR": str(temp)}
    return subprocess.run([sys.executable, str(home / "upgrade_check.py"), *args],
                          capture_output=True, text=True, env=env, timeout=120)


def _copies(temp: Path) -> list:
    """The script's own temp folders (another program, an antivirus say, may keep its own there)."""
    return [p.name for p in temp.iterdir() if p.name.startswith("prepbench-upgrade-")]


# --- U1: the guards -------------------------------------------------------------------------

def test_with_no_path_it_refuses_rather_than_reading_the_learners_database(tmp_path):
    result = _run([], tmp_path / "temp")
    assert result.returncode == 2
    assert "file copy" in result.stdout + result.stderr
    # Nothing was made: no temp folder for a copy.
    assert _copies(tmp_path / "temp") == []


def test_a_path_inside_a_git_checkout_is_refused(tmp_path):
    # A path in this checkout that is no database at all: the guard refuses it by where it is.
    inside = SCRIPTS.parent / "tests" / "not-a-database-copy.db"
    result = _run([str(inside)], tmp_path / "temp")
    assert result.returncode == 2
    assert "inside the git checkout" in result.stdout + result.stderr
    assert _copies(tmp_path / "temp") == []


def test_a_failure_midway_still_deletes_the_copy(tmp_path):
    not_a_database = tmp_path / "copy" / "broken.db"
    not_a_database.parent.mkdir()
    not_a_database.write_bytes(b"this is not an SQLite file" * 100)
    temp = tmp_path / "temp"
    result = _run([str(not_a_database)], temp)
    # It got past the guards (review M4: an exit-2 refusal would also leave no copy) and failed.
    assert "Source:" in result.stdout
    assert result.returncode == 1
    assert _copies(temp) == []
    # Review M3: the failure is one line naming its kind, never a traceback or the exception's text.
    assert "Traceback" not in result.stderr
    assert "FAIL: the check stopped:" in result.stdout


def test_a_failure_is_reported_by_its_kind_never_its_text():
    """Review M3: a startup failure's message can name a roadmap or a preparation (m3's stop names
    roadmap titles), so the script prints only the exception's type."""
    line = _rules().failure_line(RuntimeError("roadmap 3 ('Private plan') has progress"))
    assert "RuntimeError" in line
    assert "Private plan" not in line and "roadmap 3" not in line


# --- U2: the rules, each with a negative control --------------------------------------------

def test_owners_changed_reports_a_moved_or_missing_row_and_nothing_else():
    rules = _rules()
    before = {"learning_attempts": {1: {"subject_id": 4}, 2: {"subject_id": 5}}}
    assert rules.owners_changed(before, before) == {}
    moved = {"learning_attempts": {1: {"subject_id": 9}, 2: {"subject_id": 5}}}
    assert rules.owners_changed(before, moved) == {"learning_attempts": 1}
    gone = {"learning_attempts": {2: {"subject_id": 5}}}
    assert rules.owners_changed(before, gone) == {"learning_attempts": 1}
    # A column added by the release isn't a change; a skipped table isn't compared.
    added = {"learning_attempts": {1: {"subject_id": 4, "learning_domain_id": None}, 2: {"subject_id": 5, "learning_domain_id": None}}}
    assert rules.owners_changed(before, added) == {}
    assert rules.owners_changed(before, moved, skip=("learning_attempts",)) == {}


def test_domain_problems_finds_a_gap_a_missing_position_and_a_stray_one():
    rules = _rules()
    assert rules.domain_problems({1: (7, 1), 2: (7, 2), 3: (None, None)}) == []
    assert rules.domain_problems({1: (7, 1), 2: (7, 3)}) == ["a Domain's positions are not 1..2"]
    assert rules.domain_problems({1: (7, 1), 2: (7, None)}) == ["a Domain's positions are not 1..2"]
    assert rules.domain_problems({1: (None, 2)}) == ["a preparation with no Domain has position 2"]


def test_moved_problems_allows_a_gap_but_not_a_shared_position():
    rules = _rules()
    assert rules.moved_problems({1: (7, 1), 2: (7, 3)}) == []
    assert rules.moved_problems({1: (7, 2), 2: (7, 2)}) == ["a Domain's members do not hold distinct positions"]
    assert rules.moved_problems({1: (None, 1)}) == ["a preparation with no Domain has position 1"]


def test_the_order_check_finds_a_changed_membership_and_a_wrong_numbering(capsys):
    rules = _rules()
    members = {7: {"deleted": False, "shown": [2, 1], "created": [1, 2]}}
    assert rules.check_order_after_upgrade(members, {1: (7, 1), 2: (7, 2)}) == []
    assert "shown before 1, 2 -> stored order 2, 1  (CHANGED)" in capsys.readouterr().out
    assert rules.check_order_after_upgrade(members, {1: (7, 2), 2: (7, 1)}) == ["Domain D1 is not numbered by created_at, then id"]
    assert rules.check_order_after_upgrade(members, {1: (7, 1), 3: (7, 2)}) == ["Domain D1's membership changed in the upgrade"]


def test_the_order_report_names_no_preparation(capsys):
    rules = _rules()
    rules.check_order_after_upgrade({7: {"deleted": True, "shown": [11, 12], "created": [11, 12]}}, {11: (7, 1), 12: (7, 2)})
    out = capsys.readouterr().out
    assert "D1 (deleted, 2 members)" in out
    assert "11" not in out and "12" not in out


@pytest.mark.parametrize("name", ["owners_changed", "domain_problems", "moved_problems", "check_order_after_upgrade"])
def test_the_script_uses_these_rules_not_a_copy(name):
    source = SCRIPT.read_text(encoding="utf-8")
    assert f"def {name}(" not in source
    assert "from upgrade_check_rules import" in source


# --- U3: the app's log lines stay out of the output -------------------------------------------

def test_the_apps_log_lines_are_counted_not_printed(capsys):
    import logging

    rules = _rules()
    root = logging.getLogger()
    every = [root, *(l for l in logging.Logger.manager.loggerDict.values() if isinstance(l, logging.Logger))]
    saved_handlers = {id(l): (l, list(l.handlers)) for l in every}
    saved = (list(root.handlers), root.level)
    console = logging.StreamHandler(sys.stdout)
    named = logging.getLogger("uvicorn")
    named.addHandler(logging.StreamHandler(sys.stdout))
    root.addHandler(console)
    root.setLevel(logging.INFO)
    try:
        tally = rules.divert_app_logs()
        logging.getLogger("exam_simulator").info("Seeded the CCDAK question bank")
        logging.getLogger("uvicorn").warning("Something about Associate")
        out = capsys.readouterr().out
        assert "CCDAK" not in out and "Associate" not in out
        assert tally.summary() == "App log: 1 info, 1 warning, 0 error (kept out of this output: it can name a preparation)"
    finally:
        for logger, handlers in saved_handlers.values():
            logger.handlers[:] = handlers
        root.handlers[:] = saved[0]
        root.setLevel(saved[1])


def test_the_script_diverts_the_logs_once_the_app_is_imported():
    source = SCRIPT.read_text(encoding="utf-8")
    assert source.index("from app.main import app") < source.index("divert_app_logs()")
    assert "tally.summary()" in source
