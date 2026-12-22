# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
The rules upgrade_check.py applies to what it reads, kept apart from the script so they can be
tested: the script rewrites os.environ and makes a temp folder at import, this module touches
nothing (tests/test_upgrade_check_script.py, Phase 4 minor U2).
"""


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


class LogTally:
    """Counts the app's log lines by level, and keeps none of their text."""

    def __init__(self) -> None:
        self.counts = {"info": 0, "warning": 0, "error": 0}

    def summary(self) -> str:
        c = self.counts
        return (f"App log: {c['info']} info, {c['warning']} warning, {c['error']} error "
                "(kept out of this output: it can name a preparation)")


def divert_app_logs() -> LogTally:
    """The app logs to the console and to the checkout's logs/ file, and its lines can name a
    certification (Phase 4 minor U3). For the rest of this process, every handler goes and the
    lines are only counted: the report stays anonymous, and the copy's start writes nothing into
    the learner's own log."""
    import logging

    tally = LogTally()

    class _Count(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            level = "error" if record.levelno >= logging.ERROR else "warning" if record.levelno >= logging.WARNING else "info"
            tally.counts[level] += 1

    for logger in [logging.getLogger(), *(l for l in logging.Logger.manager.loggerDict.values() if isinstance(l, logging.Logger))]:
        for handler in list(logger.handlers):
            logger.removeHandler(handler)
    logging.getLogger().addHandler(_Count(level=logging.INFO))
    return tally


def failure_line(exc: BaseException) -> str:
    """One line for a check that stopped: the exception's type only. Its message can name a roadmap
    or a preparation (the m3 step's stop names roadmap titles), and this output may be copied into a
    report, so neither the message nor a traceback is printed."""
    return (f"FAIL: the check stopped: {type(exc).__name__} (its message and traceback are kept out "
            "of this output: they can name a roadmap or a preparation)")
