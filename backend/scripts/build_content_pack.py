# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
Build a content pack's JSON from its Markdown sources.

A pack written this way keeps one readable file per chapter under
`backend/app/content/packs/<pack_id>/src/`, which is what a reviewer reads in a
PR, and this script turns them into the `v<version>.json` the app loads. The
committed JSON is the shipped artifact; tests/test_content_packs.py rebuilds it
from the sources and fails if the two differ, so neither can drift.

    cd backend && ./.venv/Scripts/python.exe scripts/build_content_pack.py kafka

Source format:

- `src/pack.json`: the pack's own fields (pack_id, version, title, summary,
  docs_url, source_notes), and optionally `diagnostic_questions`,
  `scenario_levels`, each level a name, an about line and the numbers of its
  scenarios, and `chapter_groups`, each group a title, an about line and the ids
  of its chapters. A chapter in no group is listed after the groups. `experiments`
  names the Learning Lab experiments (slug) a chapter is enough for.
- `src/labs/NN-<id>.md`: a hands-on lab, written like a chapter, whose front
  matter also has `chapter` (the last one it needs) and `minutes`.
- `src/scenarios/NN-<slug>.json`, one per written scenario: the scenario as the
  app reads it (id, number, title, outcome, sources, chapter, content). A
  chapter's `practice_links` are built from the scenarios that name it, so the
  two can't disagree.
- `src/NN-<id>.md`, one per chapter, in order: a front-matter block of
  `key: value` lines (id, title, summary, sources) between `---` lines, then
  sections, each starting `## Heading`. A section's Markdown becomes the block's
  `md`; a pipe table at the very end of a section becomes its `table`. Lines
  inside ``` fences are never read as headings or tables. A ```scene fence is an
  interactive 3D figure (app/content/scenes.py): its JSON is checked here.
"""
import json
import re
import sys
from pathlib import Path
from typing import Dict, List, Optional

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))
from app.content.scenes import scenes_in  # noqa: E402  (this script runs from anywhere)

PACKS_DIR = BACKEND_DIR / "app" / "content" / "packs"

_FENCE = re.compile(r"^\s*```")


def _split_sections(body: str) -> List[Dict[str, str]]:
    sections: List[Dict[str, str]] = []
    current: Optional[Dict[str, object]] = None
    in_fence = False
    for line in body.split("\n"):
        if _FENCE.match(line):
            in_fence = not in_fence
        if not in_fence and line.startswith("## "):
            current = {"heading": line[3:].strip(), "lines": []}
            sections.append(current)  # type: ignore[arg-type]
            continue
        if current is None:
            if line.strip():
                raise ValueError(f"text before the first '## ' heading: {line!r}")
            continue
        current["lines"].append(line)  # type: ignore[union-attr]
    return sections  # type: ignore[return-value]


def _cells(line: str) -> List[str]:
    return [c.strip() for c in line.strip().strip("|").split("|")]


def _block(heading: str, lines: List[str]) -> dict:
    # Trailing pipe table, if any: the run of '|' lines at the end of the section.
    while lines and not lines[-1].strip():
        lines.pop()
    end = len(lines)
    start = end
    while start > 0 and lines[start - 1].lstrip().startswith("|"):
        start -= 1
    block: dict = {"heading": heading}
    table = None
    if end - start >= 3 and re.fullmatch(r"\|?(\s*:?-{3,}:?\s*\|)+\s*:?-*:?\s*\|?", lines[start + 1].strip()):
        head = _cells(lines[start])
        rows = [_cells(l) for l in lines[start + 2:end]]
        for row in rows:
            if len(row) != len(head):
                raise ValueError(f"{heading!r}: table row has {len(row)} cells, header has {len(head)}: {row}")
        table = {"head": head, "rows": rows}
        lines = lines[:start]
    # The page draws a block's Markdown, then its table; a table anywhere else would
    # show as raw pipes, so refuse it here rather than ship it.
    in_fence = False
    for line in lines:
        if _FENCE.match(line):
            in_fence = not in_fence
        elif not in_fence and line.lstrip().startswith("|"):
            raise ValueError(f"{heading!r}: a table must come last in its section: {line.strip()[:60]!r}")
    md = "\n".join(lines).strip("\n")
    if md:
        block["md"] = md
    if table:
        block["table"] = table
    return block


def _chapter(path: Path, extra: tuple = ()) -> dict:
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    m = re.match(r"---\n(.*?)\n---\n", text, re.S)
    if not m:
        raise ValueError(f"{path.name}: missing front matter")
    meta = {}
    for line in m.group(1).split("\n"):
        key, _, value = line.partition(":")
        meta[key.strip()] = value.strip()
    for key in ("id", "title", "summary", "sources", *extra):
        if not meta.get(key):
            raise ValueError(f"{path.name}: front matter needs {key!r}")
    blocks = [_block(s["heading"], s["lines"]) for s in _split_sections(text[m.end():])]
    return {
        "id": meta["id"],
        "title": meta["title"],
        "summary": meta["summary"],
        "sources": meta["sources"],
        **{key: meta[key] for key in extra},
        "blocks": blocks,
    }


def _labs(src: Path) -> List[dict]:
    labs = [_chapter(p, ("chapter", "minutes")) for p in sorted((src / "labs").glob("[0-9][0-9]-*.md"))]
    return [{**lab, "minutes": int(lab["minutes"])} for lab in labs]


def _check_practice(labs: List[dict], experiments: List[dict], chapters: List[dict]) -> None:
    ids = {c["id"] for c in chapters}
    unknown = [p for p in [*labs, *experiments] if p["chapter"] not in ids]
    if unknown:
        raise ValueError(f"practice names unknown chapters: {[p['chapter'] for p in unknown]}")
    if len({lab["id"] for lab in labs}) != len(labs):
        raise ValueError("two labs share an id")


def _scenarios(src: Path, levels: List[dict]) -> List[dict]:
    by_number: Dict[int, dict] = {}
    for path in sorted((src / "scenarios").glob("[0-9][0-9]-*.json")):
        scenario = json.loads(path.read_text(encoding="utf-8"))
        if scenario.get("number") != int(path.name[:2]):
            raise ValueError(f"{path.name}: number {scenario.get('number')!r} doesn't match the file name")
        by_number[scenario["number"]] = scenario
    placed = [n for level in levels for n in level["scenarios"]]
    if sorted(placed) != sorted(by_number):
        raise ValueError(f"scenario_levels place {sorted(placed)}, files are {sorted(by_number)}")
    return [
        {"name": level["name"], "about": level["about"], "scenarios": [by_number[n] for n in level["scenarios"]]}
        for level in levels
    ]


def _check_groups(groups: List[dict], chapters: List[dict]) -> None:
    """Groups follow the chapter order, so the numbers shown on the guide page never jump back."""
    ids = [c["id"] for c in chapters]
    grouped = [cid for group in groups for cid in group["chapters"]]
    if grouped != [cid for cid in ids if cid in grouped]:
        raise ValueError(f"chapter_groups name {grouped}; expected chapters once each, in this order: {ids}")


def _check_scenes(chapters: List[dict]) -> None:
    """Every 3D figure parses and agrees with itself, and its id is used once in the pack."""
    seen: Dict[str, str] = {}
    for chapter in chapters:
        for block in chapter["blocks"]:
            try:
                scenes = scenes_in(block.get("md"))
            except ValueError as err:
                raise ValueError(f"{chapter['id']}, {block['heading']!r}: bad scene: {err}") from err
            for scene in scenes:
                if scene.id in seen:
                    raise ValueError(f"scene {scene.id!r} is in both {seen[scene.id]} and {chapter['id']}")
                seen[scene.id] = chapter["id"]


def build(pack_id: str, packs_dir: Path = PACKS_DIR) -> dict:
    src = packs_dir / pack_id / "src"
    pack = json.loads((src / "pack.json").read_text(encoding="utf-8"))
    diagnostics = pack.pop("diagnostic_questions", [])
    levels = _scenarios(src, pack.pop("scenario_levels", []))
    chapters = [_chapter(p) for p in sorted(src.glob("[0-9][0-9]-*.md"))]
    for chapter in chapters:
        links = [
            {"scenario_id": s["id"], "label": f"Scenario {s['number']}: {s['title']}"}
            for level in levels for s in level["scenarios"] if s["chapter"] == chapter["id"]
        ]
        if links:
            chapter["practice_links"] = links
    groups = pack.pop("chapter_groups", [])
    _check_groups(groups, chapters)
    _check_scenes(chapters)
    experiments = pack.pop("experiments", [])
    labs = _labs(src)
    _check_practice(labs, experiments, chapters)
    pack["chapters"] = chapters
    if groups:
        pack["chapter_groups"] = groups
    if experiments:
        pack["experiments"] = experiments
    if labs:
        pack["labs"] = labs
    pack["scenario_levels"] = levels
    pack["diagnostic_questions"] = diagnostics
    return pack


def render(pack: dict) -> str:
    return json.dumps(pack, ensure_ascii=False, indent=2) + "\n"


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("usage: build_content_pack.py <pack_id>")
    pack = build(sys.argv[1])
    out = PACKS_DIR / pack["pack_id"] / f"v{pack['version']}.json"
    out.write_text(render(pack), encoding="utf-8")
    scenarios = sum(len(level["scenarios"]) for level in pack["scenario_levels"])
    print(f"wrote {out} ({len(pack['chapters'])} chapters, {scenarios} scenarios)")


if __name__ == "__main__":
    main()
