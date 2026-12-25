# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
test_kafka_pack.py

The Kafka study guide (`backend/app/content/packs/kafka/`) is written as one
Markdown file per chapter and one JSON file per scenario under `src/`, and built
into the newest `v<N>.json` by `scripts/build_content_pack.py`. These tests hold
the two together and hold the guide to its sources:

  * the shipped JSON is exactly what the sources build to, and v1 and v2, the
    published guides, never change;
  * v2's 18 written scenarios have the full shape the scenario page reads, cite
    real notes sections, and end each role with a Say-it question;
  * in v2, every topic of the 45-topic Apache Kafka Mastery Roadmap maps to a
    chapter, by number and by its exact title (the learner's roadmap matches by
    title);
  * every chapter cites sections that exist in
    docs/research/kafka-documentation-notes.md;
  * the hands-on commands use the 4.3 tool options, not the ones 4.3 deprecated.

v3 (2026-12-10) is the learner's own topic-by-topic draft, copied from their
prototype: 7 topic chapters with new ids and no roadmap alignment blocks, then
chapter 8, the learner's rewrite of v2's `delivery` chapter (same id), and 3 planned
scenarios (listed, not yet written). The sources under `src/` are v3's; v2's are
in git history, and its published file is pinned by fingerprint.
"""
import json
import re
import sys
from pathlib import Path

import pytest

from app.content import packs as pack_store
from app.content.scenes import scenes_in
from app.services.content_pack_service import get_pack_roadmap_alignments, normalize_topic_title

BACKEND = Path(__file__).resolve().parents[1]
REPO = BACKEND.parent
sys.path.insert(0, str(BACKEND / "scripts"))

import build_content_pack  # noqa: E402

NOTES = REPO / "docs" / "research" / "kafka-documentation-notes.md"

# The version the sources build. Earlier versions are published files that never change.
LATEST = 3
# The guide with roadmap alignment and 18 written scenarios, published 2026-10-28.
V2 = 2

# The learner's Apache Kafka Mastery Roadmap, in roadmap order. A topic maps to a
# chapter by the title its alignment block names, so these must match exactly.
ROADMAP_TOPICS = [
    "Event Streaming Fundamentals",
    "Kafka Record Structure",
    "Topics, Partitions, Offsets",
    "Broker & Cluster Architecture",
    "ZooKeeper vs. KRaft",
    "Local Install & First Cluster",
    "Topic Design",
    "Producer Internals",
    "Consumer Internals",
    "Consumer Groups & Assignment",
    "Offset Commit Strategies",
    "Delivery Semantics",
    "Producer Acknowledgements",
    "Idempotent Producer",
    "Transactions & EOS",
    "Rebalancing Protocols",
    "Consumer Lag",
    "Partition Key Design",
    "Ordering Guarantees",
    "Throughput Tuning",
    "Hot Partitions & Skew",
    "Replication & ISR",
    "Log Retention & Compaction",
    "Poison Pill Messages & DLQ",
    "Resilience Patterns",
    "Key Metrics & Monitoring",
    "JSON",
    "Avro",
    "Protobuf",
    "Parquet",
    "Schema Registry",
    "Kafka Connect",
    "Kafka Streams",
    "ksqlDB",
    "Tiered Storage",
    "Authentication (SASL/mTLS)",
    "Authorization (ACLs)",
    "Encryption in Transit",
    "Audit & Compliance Logging",
    "MirrorMaker 2 / Cluster Linking",
    "Multi-Region Architectures",
    "Backup & Disaster Recovery",
    "Event-Driven Architecture Design",
    "Capacity Planning",
    "Mock System Design Practice",
]

# Options the 4.3 tools mark DEPRECATED, and what replaced them.
DEPRECATED_OPTIONS = {
    "--producer-props": "--command-property",
    "--producer-property": "--command-property",
    "--consumer-property": "--command-property",
    "--producer.config": "--command-config",
    "--consumer.config": "--command-config",
    "--messages": "--num-records",
}


def _kafka(version: int = LATEST):
    pack = pack_store.get("kafka", version)
    assert pack is not None, f"the kafka pack v{version} failed to load"
    return pack


def test_the_shipped_json_is_what_the_sources_build_to():
    built = build_content_pack.render(build_content_pack.build("kafka"))
    shipped = (BACKEND / "app" / "content" / "packs" / "kafka" / f"v{LATEST}.json").read_text(encoding="utf-8")
    assert built == shipped, "the newest kafka pack is out of date: run scripts/build_content_pack.py kafka"


def test_the_builder_refuses_a_table_that_is_not_last_in_its_section(tmp_path):
    """The page draws a block's text, then its table: a table followed by text would show as raw pipes."""

    src = tmp_path / "demo" / "src"
    src.mkdir(parents=True)
    (src / "pack.json").write_text('{"pack_id": "demo", "version": 1, "title": "D", "summary": "s", '
                                   '"docs_url": "https://example.org", "source_notes": "n"}', encoding="utf-8")
    front = "---\nid: one\ntitle: One\nsummary: s\nsources: §1\n---\n"
    (src / "01-one.md").write_text(front + "## Ok\nText.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n", encoding="utf-8")
    built = build_content_pack.build("demo", packs_dir=tmp_path)
    assert built["chapters"][0]["blocks"][0] == {"heading": "Ok", "md": "Text.", "table": {"head": ["a", "b"], "rows": [["1", "2"]]}}

    (src / "01-one.md").write_text(front + "## Bad\n| a | b |\n|---|---|\n| 1 | 2 |\n\nMore text.\n", encoding="utf-8")
    with pytest.raises(ValueError, match="must come last"):
        build_content_pack.build("demo", packs_dir=tmp_path)


def test_every_roadmap_topic_maps_to_a_chapter_by_number_and_title():
    alignments = get_pack_roadmap_alignments("kafka", V2)
    for number, title in enumerate(ROADMAP_TOPICS, start=1):
        by_title = alignments.get(normalize_topic_title(title))
        assert by_title, f"Topic {number} {title!r} has no chapter"
        by_number = alignments[str(number)]
        assert {normalize_topic_title(m.topic_title) for m in by_number} == {normalize_topic_title(title)}, (
            f"Topic {number} is aligned under another title: {[m.topic_title for m in by_number]}"
        )
    numbers = {m.topic_number for ms in alignments.values() for m in ms}
    assert numbers == set(range(1, len(ROADMAP_TOPICS) + 1))


def test_coverage_is_stated_for_every_mapping():
    for mappings in get_pack_roadmap_alignments("kafka", V2).values():
        for m in mappings:
            assert m.coverage in {"Full", "Partial"}
            assert m.relevant_sections and m.learning_evidence


def test_each_v2_chapter_opens_with_its_alignment():
    for chapter in _kafka(V2).chapters:
        assert chapter.blocks[0].heading == "Roadmap alignment", chapter.id


@pytest.mark.parametrize("version", [V2, LATEST])
def test_each_chapter_cites_real_notes_sections(version):
    notes = NOTES.read_text(encoding="utf-8")
    sections = {int(n) for n in re.findall(r"^## (\d+)\. ", notes, re.M)}
    for chapter in _kafka(version).chapters:
        cited = {int(n) for n in re.findall(r"§(\d+)", chapter.sources)}
        assert cited, f"{chapter.id} cites no notes section"
        assert cited <= sections, f"{chapter.id} cites missing sections {sorted(cited - sections)}"


def test_relevant_sections_name_headings_that_exist():
    """A relevant section is a heading in the chapter, or a 'Ch N (Title)' pointer to another chapter."""
    pack = _kafka(V2)
    titles = {c.title for c in pack.chapters}
    for chapter in pack.chapters:
        headings = {b.heading for b in chapter.blocks if b.heading}
        alignment = chapter.blocks[0].md or ""
        for line in re.findall(r"\*Relevant sections:\*\s*(.+)", alignment):
            for part in (p.strip() for p in line.split(";")):
                pointer = re.fullmatch(r"Ch (\d+) \((.+)\)", part)
                if pointer:
                    n, title = int(pointer.group(1)), pointer.group(2)
                    assert pack.chapters[n - 1].title == title, f"{chapter.id}: {part!r}"
                    assert title in titles
                else:
                    assert part in headings, f"{chapter.id}: no heading {part!r}"


@pytest.mark.parametrize("version", [V2, LATEST])
def test_every_table_header_cell_has_text(version):
    """An empty header cell fails axe's empty-table-header rule on the chapter page."""
    for chapter in _kafka(version).chapters:
        for block in chapter.blocks:
            if block.table:
                assert all(cell.strip() for cell in block.table.head), f"{chapter.id}/{block.heading}"


@pytest.mark.parametrize("version, count", [(V2, 5), (LATEST, 10)])
def test_every_figure_the_guide_shows_exists(version, count):
    public = REPO / "frontend" / "public"
    figures = []
    for chapter in _kafka(version).chapters:
        for block in chapter.blocks:
            figures += re.findall(r"^!\[[^\]]+\]\(([^)\s]+)\)$", block.md or "", re.M)
            figures += [scene.fallback.src for scene in scenes_in(block.md)]
    assert len(figures) == count
    assert all(path.startswith("/assets/content/packs/kafka/") for path in figures), figures
    for path in figures:
        assert (public / path.lstrip("/")).is_file(), path


@pytest.mark.parametrize("version", [V2, LATEST])
def test_hands_on_commands_use_the_current_tool_options(version):
    for chapter in _kafka(version).chapters:
        for block in chapter.blocks:
            text = block.md or ""
            for old, new in DEPRECATED_OPTIONS.items():
                assert not re.search(re.escape(old) + r"(?![\w.-])", text), (
                    f"{chapter.id} uses {old}, deprecated in Kafka 4.3: use {new}"
                )


@pytest.mark.parametrize("version", [V2, LATEST])
def test_the_guide_never_teaches_zookeeper_as_current(version):
    """Kafka 4.0 removed ZooKeeper; it may only appear as history."""
    for chapter in _kafka(version).chapters:
        for block in chapter.blocks:
            if block.heading == "Roadmap alignment":
                continue  # names the roadmap topic "ZooKeeper vs. KRaft", nothing more
            for sentence in re.split(r"(?<!vs\.)(?<=[.!?])\s+", block.md or ""):
                if "ZooKeeper" in sentence:
                    assert re.search(r"removed|is gone|Before KRaft|Prior to Kafka 4\.0|no ZooKeeper|went away|migrate|still on ZooKeeper|vs\. KRaft|instead of", sentence), (
                        f"{chapter.id}: {sentence!r}"
                    )


# ---- published versions and scenarios ---------------------------------------

# Kafka v1, the guide without scenarios as first published (PR #109). A skill pinned at v1 keeps reading it until the
# learner upgrades, so the file must not change: publish a new version instead.
KAFKA_V1_FINGERPRINT = "1fffc901c4c00ded433853e0dd231c4ef09fa0c3aeb1628d139c1ad4fc09f67a"
# Kafka v2, the guide with 18 written scenarios (2026-10-28). Pinned when v3 arrived, for the same reason.
KAFKA_V2_FINGERPRINT = "fef43f07fe4e5da4e7a08795f7f0a90b3b806290a580597660edb805880b7a15"

ROLES = {"po", "pm", "dm", "em"}


def _canonical_hash(pack) -> str:
    import hashlib
    import json

    data = pack.model_dump(mode="json")
    for key in ("chapter_groups", "experiments", "labs"):  # added after these versions were published; none of them has any
        if not data[key]:
            del data[key]
    payload = json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _scenarios(version: int = V2):
    return [s for level in _kafka(version).scenario_levels for s in level.scenarios]


def test_the_first_published_kafka_guide_is_kept_unchanged():
    v1 = pack_store.get("kafka", 1)
    assert v1 is not None and v1.scenario_levels == []
    assert _canonical_hash(v1) == KAFKA_V1_FINGERPRINT
    # v2 kept every v1 chapter, in order, so links and pinned progress still resolved on upgrade.
    assert [c.id for c in v1.chapters] == [c.id for c in _kafka(V2).chapters]
    assert pack_store.latest("kafka").version == LATEST


def test_the_published_v2_guide_is_kept_unchanged():
    v2 = _kafka(V2)
    assert _canonical_hash(v2) == KAFKA_V2_FINGERPRINT
    assert len(v2.chapters) == 21 and len(_scenarios(V2)) == 18


# ---- v3: the learner's topic-by-topic draft ---------------------------------

V3_CHAPTERS = [
    "event-streaming-fundamentals",
    "kafka-introduction",
    "kafka-core-concepts",
    "kafka-architecture-overview",
    "first-cluster",
    "kafka-record-structure",
    "topics-and-partitions",
    "hot-partitions-and-ordering",
    "delivery",
]


def test_v3_has_its_nine_chapters_in_order():
    assert [c.id for c in _kafka().chapters] == V3_CHAPTERS


def test_v3_groups_its_chapters_into_the_learners_phases():
    """The learner's own grouping. Chapter 9 is in no phase yet, so the page lists it after them."""
    assert [(g.title, g.chapters) for g in _kafka().chapter_groups] == [
        ("Phase 1 · Introduction", V3_CHAPTERS[:5]),
        ("Phase 2 · Core Foundations: Records, Topics & Partitions", V3_CHAPTERS[5:8]),
    ]


@pytest.mark.parametrize("bad", [["one", "missing"], ["one", "one"], ["two", "one"]])
def test_the_builder_refuses_a_group_with_unknown_repeated_or_reordered_chapters(bad):
    chapters = [{"id": "one"}, {"id": "two"}, {"id": "three"}]
    build_content_pack._check_groups([{"title": "A", "about": "a", "chapters": ["one", "two"]}], chapters)
    with pytest.raises(ValueError, match="chapter_groups"):
        build_content_pack._check_groups([{"title": "A", "about": "a", "chapters": bad}], chapters)


def test_v3_has_two_written_scenarios_and_three_planned_ones():
    """The Phase 1 ones are written; the others are listed as not written yet, and can't be opened."""
    notes = NOTES.read_text(encoding="utf-8")
    sections = {int(n) for n in re.findall(r"^## (\d+)\. ", notes, re.M)}
    scenarios = _scenarios(LATEST)
    assert [s.number for s in scenarios] == [1, 2, 3, 4, 5]
    assert [s.content is not None for s in scenarios] == [True, True, False, False, False]
    assert {s.chapter for s in scenarios if s.content} <= set(V3_CHAPTERS[:5])
    for s in scenarios:
        assert s.chapter in V3_CHAPTERS, s.id
        cited = {int(n) for n in re.findall(r"§(\d+)", s.sources)}
        assert cited and cited <= sections, s.id


def test_phase_1_practice_needs_only_phase_1():
    """Labs, experiments and scenarios for Phase 1 stay inside chapters 1 to 5."""
    pack = _kafka()
    phase1 = set(V3_CHAPTERS[:5])
    assert [(e.slug, e.chapter) for e in pack.experiments] == [("groups", "kafka-core-concepts")]
    assert [lab.id for lab in pack.labs] == ["predict-the-lag", "share-the-work"]
    commands = set(re.findall(r"^(kafka-[\w-]+\.bat)", "\n".join(b.md or "" for c in pack.chapters[:5] for b in c.blocks), re.M))
    for lab in pack.labs:
        text = "\n".join(b.md or "" for b in lab.blocks)
        assert lab.chapter in phase1
        # The page keeps these headings closed (HandsOnLabPage.tsx), so a prediction comes first.
        headings = [b.heading or "" for b in lab.blocks]
        assert "Answers" in headings and any(h.endswith(": What you should see") for h in headings)
        assert set(re.findall(r"^(kafka-[\w-]+\.bat)", text, re.M)) <= commands
        assert {int(n) for n in re.findall(r"Chapter (\d+)", text)} <= {1, 2, 3, 4, 5}
    later = ("acks", "min.insync", "idempot", "transaction", "hot partition")
    for text in [json.dumps(s.content, ensure_ascii=False) for s in _scenarios(LATEST) if s.content] + \
            [b.md or "" for lab in pack.labs for b in lab.blocks]:
        assert not [w for w in later if w in text.lower()]


def test_the_builder_refuses_practice_for_an_unknown_chapter():
    chapters = [{"id": "one"}]
    build_content_pack._check_practice([{"id": "a", "chapter": "one"}], [{"slug": "x", "chapter": "one"}], chapters)
    with pytest.raises(ValueError, match="unknown chapters"):
        build_content_pack._check_practice([], [{"slug": "x", "chapter": "two"}], chapters)


def _written(version: int):
    return [s for s in _scenarios(version) if s.content]


def test_eighteen_written_scenarios_numbered_in_order():
    scenarios = _scenarios()
    assert [s.number for s in scenarios] == list(range(1, 19))
    assert [s.id for s in scenarios] == [str(n) for n in range(1, 19)]
    assert all(s.content for s in scenarios)


def test_each_scenario_cites_real_notes_sections():
    notes = NOTES.read_text(encoding="utf-8")
    sections = {int(n) for n in re.findall(r"^## (\d+)\. ", notes, re.M)}
    for s in _scenarios():
        cited = {int(n) for n in re.findall(r"§(\d+)", s.sources)}
        assert cited and cited <= sections, f"scenario {s.id} cites {sorted(cited - sections) or 'nothing'}"


@pytest.mark.parametrize("version", [V2, LATEST])
def test_each_scenario_has_the_shape_the_scenario_page_reads(version):
    """The page keys lists by their text, so repeated lines in one list would collide."""
    for s in _written(version):
        c = s.content
        where = f"scenario {s.id}"
        assert c["bookmark"].strip() and c["honesty"].strip(), where
        assert len(c["check"]) == 4, where
        for q in c["check"]:
            assert len(q["options"]) == len(set(q["options"])) >= 3, where
            assert 0 <= q["answer"] < len(q["options"]) and q["why"].strip(), where
        case = c["caseStudy"]
        assert case["setting"].strip() and case["tasks"] and case["pipeline"], where
        for key_list in ([e["when"] for e in case["events"]], case["pipeline"], case["tasks"], c["takeaway"]):
            assert len(key_list) == len(set(key_list)), where
        assert len(c["debrief"]) >= 2, where
        assert set(c["lenses"]) == ROLES, where
        for role, lens in c["lenses"].items():
            assert lens["tasks"] and len(lens["tasks"]) == len(set(lens["tasks"])), f"{where}/{role}"
            assert lens["debrief"], f"{where}/{role}"
            assert lens["sayIt"]["question"].strip() and len(lens["sayIt"]["points"]) >= 3, f"{where}/{role}"
        for block in c["debrief"] + [b for lens in c["lenses"].values() for b in lens["debrief"]]:
            assert block["title"].strip() and len(block["text"]) == len(set(block["text"])), where


@pytest.mark.parametrize("version", [V2, LATEST])
def test_chapters_link_to_the_scenarios_that_practise_them(version):
    by_chapter = {}
    for s in _scenarios(version):
        by_chapter.setdefault(s.chapter, []).append(s.id)
    for chapter in _kafka(version).chapters:
        assert [link.scenario_id for link in chapter.practice_links] == by_chapter.get(chapter.id, []), chapter.id


@pytest.mark.parametrize("version", [V2, LATEST])
def test_scenarios_use_current_tool_options_and_never_teach_zookeeper(version):
    import json

    for s in _written(version):
        text = json.dumps(s.content, ensure_ascii=False)
        assert "ZooKeeper" not in text, s.id
        for old, new in DEPRECATED_OPTIONS.items():
            assert not re.search(re.escape(old) + r"(?![\w.-])", text), f"scenario {s.id} uses {old}: use {new}"


@pytest.mark.parametrize("version", [V2, LATEST])
def test_correct_answers_are_spread_over_the_option_positions(version):
    """If the right answer is nearly always in one place, the check tests guessing, not understanding."""
    from collections import Counter

    positions = Counter(q["answer"] for s in _written(version) for q in s.content["check"])
    assert max(positions.values()) <= sum(positions.values()) / 2, positions


# ---- 3D figures -------------------------------------------------------------

def _scene_json(**changes):
    scene = next(s for c in _kafka().chapters for b in c.blocks for s in scenes_in(b.md)).model_dump()
    return "```scene\n" + json.dumps({**scene, **changes}) + "\n```"


def test_every_scene_cites_sections_the_notes_have():
    notes = NOTES.read_text(encoding="utf-8")
    sections = {int(n) for n in re.findall(r"^## (\d+)\. ", notes, re.M)}
    scenes = [(c.id, s) for c in _kafka().chapters for b in c.blocks for s in scenes_in(b.md)]
    assert [(chapter, s.id) for chapter, s in scenes] == [
        ("kafka-introduction", "what-is-kafka"), ("kafka-architecture-overview", "kafka-cluster"),
    ]
    for _, scene in scenes:
        for sources in [scene.sources, *(step.sources for step in scene.steps)]:
            cited = {int(n) for n in re.findall(r"§(\d+)", sources)}
            assert cited and cited <= sections, sources


@pytest.mark.parametrize("bad, message", [
    ({"extra": 1}, "extra"),
    ({"sources": "the docs"}, "sources"),
    ({"steps": [{"title": "t", "body": "b", "sources": "§1", "highlight": ["nobody"], "camera": "whole"}]}, "unknown parts"),
    ({"steps": [{"title": "t", "body": "b", "sources": "§1", "camera": "nowhere"}]}, "unknown camera"),
])
def test_a_broken_scene_is_refused(bad, message):
    assert scenes_in(_scene_json())
    with pytest.raises(ValueError, match=message):
        scenes_in(_scene_json(**bad))


def test_the_builder_names_the_chapter_of_a_broken_or_repeated_scene():
    with pytest.raises(ValueError, match="one.*bad scene"):
        build_content_pack._check_scenes([{"id": "one", "blocks": [{"heading": "H", "md": "```scene\n{}\n```"}]}])
    with pytest.raises(ValueError, match="closed"):
        scenes_in("```scene\n{}")
    block = {"heading": "H", "md": _scene_json()}
    with pytest.raises(ValueError, match="both one and two"):
        build_content_pack._check_scenes([{"id": "one", "blocks": [block]}, {"id": "two", "blocks": [block]}])
