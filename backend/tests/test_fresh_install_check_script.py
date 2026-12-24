# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
scripts/fresh_install_check.py: it checks the checkout it is in, and touches nobody's data.

It used to load the backend from one fixed folder, so run from any other checkout it checked
that folder's code and could still say OK. The script rewrites os.environ when imported, so it
is only ever run here in a subprocess.
"""
import os
import subprocess
import sys
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "fresh_install_check.py"

# Stands in for a checkout's backend: says where it was loaded from and which folders it was
# given, then stops the script.
STUB_CONFIG = """
import os
print("LOADED", __file__)
print("RECORDINGS", os.environ.get("PREPBENCH_RECORDINGS_DIR"))
print("SECRETS", os.environ.get("PREPBENCH_SECRETS_DIR"))
raise SystemExit(0)
"""


def _run(script: Path, tmp_path: Path):
    """Runs it from an unrelated folder, with temp, recordings and secrets all under tmp_path,
    so even a regressed script reaches nothing of the learner's."""
    temp, elsewhere = tmp_path / "temp", tmp_path / "elsewhere"
    temp.mkdir()
    elsewhere.mkdir()
    env = {**os.environ, "TEMP": str(temp), "TMP": str(temp), "TMPDIR": str(temp),
           "PREPBENCH_RECORDINGS_DIR": str(tmp_path / "inherited"),
           "PREPBENCH_SECRETS_DIR": str(tmp_path / "inherited"),
           "PYTHONDONTWRITEBYTECODE": "1"}
    env.pop("PYTHONPATH", None)
    env.pop("RUN_STARTUP_DB_INIT", None)  # conftest turns startup off; startup is what is checked here
    return subprocess.run([sys.executable, str(script)], cwd=elsewhere,
                          capture_output=True, text=True, env=env, timeout=120)


def _reported(stdout: str) -> dict:
    return dict(line.split(" ", 1) for line in stdout.splitlines()
                if line.startswith(("LOADED ", "RECORDINGS ", "SECRETS ")))


def _stub_checkout(tmp_path: Path) -> Path:
    backend = tmp_path / "another checkout" / "backend"
    (backend / "scripts").mkdir(parents=True)
    (backend / "app" / "core").mkdir(parents=True)
    (backend / "app" / "__init__.py").write_text("")
    (backend / "app" / "core" / "__init__.py").write_text("")
    (backend / "app" / "core" / "config.py").write_text(STUB_CONFIG)
    script = backend / "scripts" / SCRIPT.name
    script.write_bytes(SCRIPT.read_bytes())
    return script


def test_it_loads_the_backend_of_the_checkout_it_is_in(tmp_path):
    script = _stub_checkout(tmp_path)
    result = _run(script, tmp_path)
    reported = _reported(result.stdout)
    assert "LOADED" in reported, "it loaded some other backend: " + (result.stdout + result.stderr)[-600:]
    assert Path(reported["LOADED"]).resolve() == (script.parents[1] / "app" / "core" / "config.py").resolve()


def test_recordings_and_secrets_go_to_its_own_temp_folder(tmp_path):
    result = _run(_stub_checkout(tmp_path), tmp_path)
    reported = _reported(result.stdout)
    for name in ("RECORDINGS", "SECRETS"):
        folder = Path(reported[name])
        assert folder.parent.name.startswith("prepbench-fresh-"), reported
        assert folder.parent.parent.resolve() == (tmp_path / "temp").resolve(), reported


def test_a_fresh_install_of_this_checkout_passes(tmp_path):
    result = _run(SCRIPT, tmp_path)
    assert result.returncode == 0, (result.stdout + result.stderr)[-2000:]
    assert "FRESH INSTALL OK" in result.stdout
