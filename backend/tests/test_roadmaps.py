# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""
test_roadmaps.py

Covers the Learning Roadmap vertical slice: progress math, the
status/progress invariant, schedule derivation, and the generic importer.

Workbooks are built in memory with openpyxl rather than committed as
fixtures, so the tests describe the shapes they care about (a totals row, a
formula-only progress sheet, a missing hours column) instead of depending on
one particular file.
"""

import io
import json
import uuid
import openpyxl
import pytest
from datetime import date, datetime, timedelta
from fastapi.testclient import TestClient

from app.main import app
from app.models.roadmap import RoadmapPhase, RoadmapTopic, RoadmapResource, TopicProgress
from tests.conftest import TestingSessionLocal
from tests.roadmap_helpers import delete_subject, demonstrate, set_progress, delete_roadmap

client = TestClient(app)

# Progress and schedules belong to an enrolment: a roadmap started in a
# preparation (Domains spec §4, M-3). These tests use one preparation of their own.
SCOPE: dict = {}
ENROLMENTS: dict = {}


@pytest.fixture(scope="module", autouse=True)
def preparation():
    made = client.post("/api/v1/subjects", json={"name": f"Roadmap tests {uuid.uuid4().hex[:8]}", "kind": "skill"})
    assert made.status_code == 201, made.text
    body = made.json()
    SCOPE["subject_id"] = body["id"]
    yield body
    assert delete_subject(client, body["id"], body["name"]).status_code == 200


@pytest.fixture
def roadmap_ids():
    """Deletes roadmaps created by a test, through the route (it removes every
    context's progress, demonstrations and reads first)."""
    created = []
    yield created
    for roadmap_id in created:
        delete_roadmap(client, roadmap_id)


def _detail(roadmap_id: int) -> dict:
    """The roadmap as the test preparation sees it."""
    res = client.get(f"/api/v1/roadmaps/{roadmap_id}", params=SCOPE)
    assert res.status_code == 200, res.text
    return res.json()


def _enrolment(roadmap_id: int) -> int:
    if roadmap_id not in ENROLMENTS:
        ENROLMENTS[roadmap_id] = _detail(roadmap_id)["enrolment_id"]
    return ENROLMENTS[roadmap_id]


def _progress(roadmap_id: int, topic_id: int, **body):
    return set_progress(client, roadmap_id, _enrolment(roadmap_id), topic_id, SCOPE["subject_id"], **body)


def _schedule(roadmap_id: int) -> dict:
    res = client.get(f"/api/v1/roadmaps/{roadmap_id}/enrolments/{_enrolment(roadmap_id)}/schedule", params=SCOPE)
    assert res.status_code == 200, res.text
    return res.json()


def _make_workbook(sheets: dict) -> bytes:
    """sheets: {sheet_name: [row, row, ...]} -- first row is the header."""
    workbook = openpyxl.Workbook()
    workbook.remove(workbook.active)
    for name, rows in sheets.items():
        worksheet = workbook.create_sheet(title=name)
        for row in rows:
            worksheet.append(row)
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


SYLLABUS_HEADER = ["Phase", "#", "Topic", "Learning Objective", "Success Criteria", "Est. Hours"]


def _syllabus_rows():
    return [
        SYLLABUS_HEADER,
        ["1. Foundations", 1, "Event Streaming Basics", "Understand pub/sub.", "Explain it.", 3],
        ["1. Foundations", 2, "Record Structure", "Key/value/headers.", "Trace a record.", 2],
        ["2. Delivery", 3, "Offset Commits", "Manual vs auto.", "Commit correctly.", 4],
    ]


def _import(content: bytes, filename: str, roadmap_ids, **overrides):
    """validate -> confirm, returning the created roadmap's detail payload."""
    res = client.post("/api/v1/roadmaps/import/validate",
                      files={"file": (filename, content, "application/octet-stream")})
    assert res.status_code == 200, res.text
    preview = res.json()

    body = {
        "title": preview["title"],
        "source_filename": preview["source_filename"],
        "topics": preview["topics"],
        "resources": preview["resources"],
        "subject_id": SCOPE["subject_id"],
        **overrides,
    }
    confirm = client.post("/api/v1/roadmaps/import/confirm", json=body)
    assert confirm.status_code == 201, confirm.text
    roadmap_id = confirm.json()["roadmap_id"]
    roadmap_ids.append(roadmap_id)
    return preview, _detail(roadmap_id)


# ============================================================ import: excel

def test_excel_import_builds_phases_topics_and_preserves_order(roadmap_ids):
    content = _make_workbook({"Syllabus": _syllabus_rows()})
    preview, detail = _import(content, "kafka_roadmap.xlsx", roadmap_ids)

    assert preview["phases"] == ["1. Foundations", "2. Delivery"]
    assert len(preview["topics"]) == 3

    assert [p["name"] for p in detail["phases"]] == ["1. Foundations", "2. Delivery"]
    assert [t["title"] for t in detail["phases"][0]["topics"]] == [
        "Event Streaming Basics", "Record Structure",
    ]
    assert detail["phases"][0]["topics"][0]["estimated_hours"] == 3
    assert detail["phases"][0]["topics"][0]["learning_objective"] == "Understand pub/sub."


def test_excel_import_ignores_a_trailing_totals_row(roadmap_ids):
    """
    A totals line imported as a topic becomes a phantom 9-hour item in a
    phantom phase, which then corrupts every hours-derived figure.
    """
    rows = _syllabus_rows() + [[None, None, "TOTAL ESTIMATED HOURS", None, None, 9]]
    preview, detail = _import(_make_workbook({"Syllabus": rows}), "roadmap.xlsx", roadmap_ids)

    titles = [t["title"] for t in preview["topics"]]
    assert "TOTAL ESTIMATED HOURS" not in titles
    assert len(titles) == 3
    assert detail["progress"]["total_estimated_hours"] == 9  # 3 + 2 + 4, not 18
    assert any("summary row" in w for w in preview["warnings"])


def test_a_topic_merely_starting_with_total_is_not_treated_as_a_summary_row(roadmap_ids):
    rows = [
        SYLLABUS_HEADER,
        ["3. Ordering", 1, "Total Order Guarantees", "Understand global ordering.", "Explain it.", 5],
    ]
    preview, _ = _import(_make_workbook({"Syllabus": rows}), "roadmap.xlsx", roadmap_ids)
    assert [t["title"] for t in preview["topics"]] == ["Total Order Guarantees"]


def test_sheets_are_classified_by_header_shape_not_by_sheet_name(roadmap_ids):
    """
    The reference workbook names its sheets "Kafka Master Syllabus" and
    "Journey Progress Tracker". Matching on names like those would silently
    make the importer work for exactly one roadmap.
    """
    content = _make_workbook({
        "Some Arbitrary Name": _syllabus_rows(),
        "Totally Unrelated Title": [
            ["#", "Topic", "Phase", "Status", "Progress %", "Start Date", "Completion Date", "Evidence"],
            [1, "Event Streaming Basics", "1. Foundations", "Completed", 100, None, None, "Wrote a demo"],
            [2, "Record Structure", "1. Foundations", "In Progress", 40, None, None, None],
        ],
    })
    preview, detail = _import(content, "roadmap.xlsx", roadmap_ids)

    by_title = {t["title"]: t for t in preview["topics"]}
    assert by_title["Event Streaming Basics"]["status"] == "completed"
    assert by_title["Event Streaming Basics"]["evidence_notes"] == "Wrote a demo"
    assert by_title["Record Structure"]["status"] == "in_progress"
    assert by_title["Record Structure"]["progress_percentage"] == 40
    # The syllabus columns still came through, so the tracker merged onto the
    # curriculum rather than replacing it.
    assert by_title["Event Streaming Basics"]["estimated_hours"] == 3
    assert detail["progress"]["completed_count"] == 1


def test_importing_a_completed_row_without_a_date_does_not_stamp_today(roadmap_ids):
    """
    The spreadsheet says "Completed" but records no date. Stamping today would
    assert you finished it on import day and would draw the Gantt's "actual"
    bar in the wrong place.
    """
    content = _make_workbook({
        "Syllabus": _syllabus_rows(),
        "Progress": [
            ["#", "Topic", "Status", "Progress %", "Start Date", "Completion Date"],
            [1, "Event Streaming Basics", "Completed", 100, None, None],
        ],
    })
    _, detail = _import(content, "roadmap.xlsx", roadmap_ids)

    topic = next(t for p in detail["phases"] for t in p["topics"] if t["title"] == "Event Streaming Basics")
    assert topic["status"] == "completed"
    assert topic["progress_percentage"] == 100
    assert topic["completed_at"] is None
    assert topic["started_at"] is None


def test_narrow_reference_sheets_are_preserved_as_resources(roadmap_ids):
    """Otherwise importing the reference workbook silently discards half of it."""
    content = _make_workbook({
        "Syllabus": _syllabus_rows(),
        "CLI Command Reference": [
            ["Category", "Linux", "Windows"],
            ["Create Topic", "kafka-topics.sh --create", "kafka-topics.bat --create"],
        ],
        "Mental Model": [
            ["Concept", "Mental Model"],
            ["Topic", "Database table for events"],
        ],
    })
    preview, detail = _import(content, "roadmap.xlsx", roadmap_ids)

    titles = {r["title"] for r in preview["resources"]}
    assert titles == {"CLI Command Reference", "Mental Model"}
    cli = next(r for r in detail["resources"] if r["title"] == "CLI Command Reference")
    assert cli["columns"] == ["Category", "Linux", "Windows"]
    assert cli["rows"] == [["Create Topic", "kafka-topics.sh --create", "kafka-topics.bat --create"]]


def test_reference_sheet_with_syllabus_tokens_in_note_row_is_preserved_as_resource(roadmap_ids):
    """
    A 4-column reference sheet (such as Portfolio Projects) whose body or note
    row contains words like 'hours', 'topics', and 'phases' must not be
    misclassified as a syllabus header and silently dropped. It should be
    imported as a resource (or reported in ignored_sheets with a warning).
    """
    content = _make_workbook({
        "Syllabus": _syllabus_rows(),
        "Portfolio Projects": [
            ["Project", "Description", "Tech Stack", "Deliverables"],
            [
                "Agentic RAG",
                "Build an agentic pipeline over 20 hours covering topics from phases 1 and 2",
                "LangChain, FastAPI",
                "Working demo and repository",
            ],
            ["Fine-Tuning", "LoRA fine-tuning for domain evaluation", "PyTorch, HuggingFace", "Model weights"],
        ],
    })
    preview, detail = _import(content, "roadmap.xlsx", roadmap_ids)

    resource_titles = {r["title"] for r in preview["resources"]}
    # Must either be imported as a resource or reported in ignored_sheets with a warning (never silently dropped).
    assert "Portfolio Projects" in resource_titles or (
        "Portfolio Projects" in preview["ignored_sheets"]
        and any("Portfolio Projects" in w for w in preview["warnings"])
    )
    assert "Portfolio Projects" in resource_titles
    assert "Portfolio Projects" not in preview["ignored_sheets"]

    proj = next(r for r in detail["resources"] if r["title"] == "Portfolio Projects")
    assert proj["columns"] == ["Project", "Description", "Tech Stack", "Deliverables"]
    assert len(proj["rows"]) == 2
    assert proj["rows"][0][0] == "Agentic RAG"


def test_sheet_classified_as_syllabus_yielding_no_rows_falls_back_to_resource_if_narrow(roadmap_ids):
    """
    A sheet with 2-4 header cells in row 1 scoring as syllabus but yielding no
    topic rows falls back to being imported as a resource.
    """
    content = _make_workbook({
        "Syllabus": _syllabus_rows(),
        "Skill Reference": [
            ["Phase", "Topic", "Hours"],  # 3 columns, scores 3 against SYLLABUS_TOKENS
            ["Foundations", None, 5],     # No topic title, so _read_syllabus returns []
        ],
    })
    preview, detail = _import(content, "roadmap.xlsx", roadmap_ids)

    titles = {r["title"] for r in preview["resources"]}
    assert "Skill Reference" in titles
    assert "Skill Reference" not in preview["ignored_sheets"]
    res = next(r for r in detail["resources"] if r["title"] == "Skill Reference")
    assert res["columns"] == ["Phase", "Topic", "Hours"]
    assert len(res["rows"]) == 1


def test_sheet_classified_as_syllabus_yielding_no_rows_warns_and_ignores_when_not_resource():
    """
    A sheet classified as syllabus that yields no topic rows and cannot fall
    back to a resource (e.g. >4 columns) must be reported in ignored_sheets
    with a warning rather than silently dropped.
    """
    content = _make_workbook({
        "Syllabus": _syllabus_rows(),
        "Empty Advanced Syllabus": [
            ["Phase", "Module", "Section", "Topic", "Hours"],  # 5 columns
            ["Phase 1", "Module 1", "Section 1", None, None],  # No topic title
        ],
    })
    res = client.post(
        "/api/v1/roadmaps/import/validate",
        files={"file": ("roadmap.xlsx", content, "application/octet-stream")},
    )
    assert res.status_code == 200
    preview = res.json()

    assert "Empty Advanced Syllabus" in preview["ignored_sheets"]
    assert any("Empty Advanced Syllabus" in w and "ignored" in w.lower() for w in preview["warnings"])



def test_progress_sheet_with_uncached_formulas_warns_instead_of_importing_blanks():
    """
    openpyxl writes formulas with no cached result, which is exactly what a
    programmatically-generated workbook looks like. Reading it with
    data_only=True yields None for every formula cell, so the merge must be
    skipped with an explanation rather than silently wiping progress.
    """
    workbook = openpyxl.Workbook()
    workbook.remove(workbook.active)

    syllabus = workbook.create_sheet("Syllabus")
    for row in _syllabus_rows():
        syllabus.append(row)

    tracker = workbook.create_sheet("Tracker")
    tracker.append(["#", "Topic", "Status", "Progress %", "Start Date", "Completion Date"])
    for index in range(2, 5):
        tracker.append([index - 1, f"=Syllabus!C{index}", "=Syllabus!A2", None, None, None])

    buffer = io.BytesIO()
    workbook.save(buffer)

    res = client.post("/api/v1/roadmaps/import/validate",
                      files={"file": ("roadmap.xlsx", buffer.getvalue(), "application/octet-stream")})
    assert res.status_code == 200
    preview = res.json()

    assert len(preview["topics"]) == 3
    assert all(t["status"] == "not_started" for t in preview["topics"])
    assert any("re-save" in w.lower() for w in preview["warnings"])


def test_unsupported_file_type_is_rejected():
    res = client.post("/api/v1/roadmaps/import/validate",
                      files={"file": ("roadmap.pdf", b"%PDF-1.4", "application/pdf")})
    assert res.status_code == 422


# ===================================================== import: other formats

def test_json_import_supports_nested_phases(roadmap_ids):
    payload = {
        "title": "Rust Mastery",
        "description": "From zero to async",
        "phases": [
            {"name": "Basics", "topics": [
                {"title": "Ownership", "hours": 4, "objective": "Understand moves."},
                {"title": "Borrowing", "hours": 3},
            ]},
            {"name": "Async", "topics": [{"title": "Futures", "hours": 6, "status": "in_progress", "progress": 25}]},
        ],
    }
    _, detail = _import(json.dumps(payload).encode(), "rust.json", roadmap_ids)

    assert detail["title"] == "Rust Mastery"
    assert [p["name"] for p in detail["phases"]] == ["Basics", "Async"]
    assert detail["progress"]["total_estimated_hours"] == 13
    futures = detail["phases"][1]["topics"][0]
    assert futures["status"] == "in_progress"
    assert futures["progress_percentage"] == 25


def test_markdown_import_reads_headings_checkboxes_and_hours(roadmap_ids):
    markdown = (
        "# Go Roadmap\n"
        "## Fundamentals\n"
        "- [x] Goroutines (3h)\n"
        "- [ ] Channels (2h)\n"
        "## Tooling\n"
        "### Modules\n"
    )
    _, detail = _import(markdown.encode(), "go.md", roadmap_ids)

    assert detail["title"] == "Go Roadmap"
    assert [p["name"] for p in detail["phases"]] == ["Fundamentals", "Tooling"]
    goroutines, channels = detail["phases"][0]["topics"]
    assert (goroutines["title"], goroutines["status"], goroutines["estimated_hours"]) == ("Goroutines", "completed", 3)
    assert (channels["title"], channels["status"], channels["estimated_hours"]) == ("Channels", "not_started", 2)


def test_csv_import_without_a_topic_column_is_rejected():
    res = client.post("/api/v1/roadmaps/import/validate",
                      files={"file": ("bad.csv", b"Alpha,Beta\n1,2\n", "text/csv")})
    assert res.status_code == 422


def test_importing_a_roadmap_with_no_topics_is_rejected():
    res = client.post("/api/v1/roadmaps/import/confirm",
                      json={"title": "Empty", "topics": [], "resources": []})
    assert res.status_code == 422


# ============================================================ progress math

def _new_roadmap(roadmap_ids, **kwargs) -> int:
    """A roadmap created in the test preparation, so it is started there."""
    res = client.post("/api/v1/roadmaps", json={"title": "Manual Roadmap", "subject_id": SCOPE["subject_id"], **kwargs})
    assert res.status_code == 201, res.text
    roadmap_id = res.json()["id"]
    roadmap_ids.append(roadmap_id)
    ENROLMENTS[roadmap_id] = res.json()["enrolment_id"]
    return roadmap_id


def _complete(roadmap_id: int, topic_id: int) -> dict:
    """Complete a topic the only way the product allows: a passing demonstration.

    PATCH can no longer set a topic to completed (plan section 11 -- completion is
    earned against the success criterion, not set). Tests that need a completed
    topic as a starting point get one here, by the real route.
    """
    res = demonstrate(
        client, roadmap_id, _enrolment(roadmap_id), topic_id, SCOPE["subject_id"],
        response_text="An explanation of the topic given unprompted, from memory.", self_grade="yes",
    )
    assert res.status_code == 201, res.text
    return res.json()["topic"]


def _add_topics(roadmap_id: int, hours_list):
    phase = client.post(f"/api/v1/roadmaps/{roadmap_id}/phases", json={"name": "Phase 1"})
    phase_id = phase.json()["id"]
    ids = []
    for index, hours in enumerate(hours_list):
        res = client.post(f"/api/v1/roadmaps/{roadmap_id}/topics",
                          json={"phase_id": phase_id, "title": f"Topic {index}", "estimated_hours": hours})
        assert res.status_code == 201
        ids.append(res.json()["id"])
    return phase_id, ids


def test_empty_roadmap_reports_null_progress_not_zero(roadmap_ids):
    """
    A roadmap with no topics is not "0% complete" -- that asserts progress it
    has no basis to measure, the same error as showing a fabricated score for
    an ungraded attempt.
    """
    roadmap_id = _new_roadmap(roadmap_ids)
    progress = _detail(roadmap_id)["progress"]

    assert progress["total_topics"] == 0
    assert progress["completion_percentage"] is None
    assert progress["hours_percentage"] is None
    assert progress["total_estimated_hours"] is None


def test_hours_percentage_is_null_unless_every_topic_has_an_estimate(roadmap_ids):
    """All-or-nothing: an hours figure from only the topics that happen to
    carry estimates is a confidently wrong number."""
    roadmap_id = _new_roadmap(roadmap_ids)
    _add_topics(roadmap_id, [3, None, 5])

    progress = _detail(roadmap_id)["progress"]
    assert progress["completion_percentage"] == 0.0   # countable, just none done
    assert progress["hours_percentage"] is None
    assert progress["total_estimated_hours"] is None


def test_skipped_topics_leave_the_denominator_entirely(roadmap_ids):
    roadmap_id = _new_roadmap(roadmap_ids)
    _, topic_ids = _add_topics(roadmap_id, [2, 2, 2, 2])

    _complete(roadmap_id, topic_ids[0])
    _progress(roadmap_id, topic_ids[1], **{"status": "skipped"})

    progress = _detail(roadmap_id)["progress"]
    # 1 of 3 countable, not 1 of 4 -- material you already know must not pin
    # the roadmap below 100% forever.
    assert progress["completion_percentage"] == pytest.approx(33.3)
    assert progress["skipped_count"] == 1
    assert progress["total_estimated_hours"] == 6
    assert progress["hours_percentage"] == pytest.approx(33.3)


def test_a_fully_skipped_roadmap_reports_null_rather_than_zero(roadmap_ids):
    roadmap_id = _new_roadmap(roadmap_ids)
    _, topic_ids = _add_topics(roadmap_id, [1, 1])
    for topic_id in topic_ids:
        _progress(roadmap_id, topic_id, **{"status": "skipped"})

    progress = _detail(roadmap_id)["progress"]
    assert progress["completion_percentage"] is None
    assert progress["hours_percentage"] is None


# ====================================================== status/progress rules

def test_completing_a_topic_forces_full_progress_and_stamps_dates(roadmap_ids):
    roadmap_id = _new_roadmap(roadmap_ids)
    _, topic_ids = _add_topics(roadmap_id, [3])

    body = _complete(roadmap_id, topic_ids[0])
    assert body["status"] == "completed"
    assert body["progress_percentage"] == 100
    assert body["completed_at"] is not None
    assert body["started_at"] is not None


def test_setting_progress_alone_infers_the_status(roadmap_ids):
    roadmap_id = _new_roadmap(roadmap_ids)
    _, topic_ids = _add_topics(roadmap_id, [3])
    topic_id = topic_ids[0]

    partial = _progress(roadmap_id, topic_id, **{"progress_percentage": 40}).json()
    assert partial["status"] == "in_progress"
    assert partial["started_at"] is not None
    assert partial["completed_at"] is None

    # 100% would imply completed, and completed is earned by demonstration, so
    # this route to it is refused -- and the topic is left exactly as it was.
    refused = _progress(roadmap_id, topic_id, **{"progress_percentage": 100})
    assert refused.status_code == 400, refused.text
    assert "demonstrat" in refused.json()["detail"].lower()

    after = next(
        tp for ph in _detail(roadmap_id)["phases"]
        for tp in ph["topics"] if tp["id"] == topic_id
    )
    assert after["status"] == "in_progress"
    assert after["progress_percentage"] == 40


def test_in_progress_at_100_percent_is_clamped_rather_than_silently_completed(roadmap_ids):
    """The caller asked for in_progress explicitly; honour that but refuse the
    contradictory number."""
    roadmap_id = _new_roadmap(roadmap_ids)
    _, topic_ids = _add_topics(roadmap_id, [3])

    body = _progress(roadmap_id, topic_ids[0], **{"status": "in_progress", "progress_percentage": 100}).json()
    assert body["status"] == "in_progress"
    assert body["progress_percentage"] == 99


def test_reverting_to_not_started_clears_progress_and_dates(roadmap_ids):
    roadmap_id = _new_roadmap(roadmap_ids)
    _, topic_ids = _add_topics(roadmap_id, [3])
    topic_id = topic_ids[0]

    # Genuinely completed first. The old setup PATCHed status=completed, which is
    # now refused -- left as it was, this test would have gone on passing while
    # testing a topic that was never completed at all.
    assert _complete(roadmap_id, topic_id)["status"] == "completed"
    body = _progress(roadmap_id, topic_id, **{"status": "not_started"}).json()

    assert body["progress_percentage"] == 0
    assert body["started_at"] is None
    assert body["completed_at"] is None


def test_patching_status_leaves_other_fields_untouched(roadmap_ids):
    """exclude_unset: omitting evidence_notes must not clear it."""
    roadmap_id = _new_roadmap(roadmap_ids)
    _, topic_ids = _add_topics(roadmap_id, [3])
    topic_id = topic_ids[0]

    _progress(roadmap_id, topic_id, **{"evidence_notes": "Built a demo cluster"})
    body = _progress(roadmap_id, topic_id, **{"status": "in_progress"}).json()

    assert body["evidence_notes"] == "Built a demo cluster"


# ================================================================= schedule

def test_schedule_reports_why_it_is_unavailable_rather_than_inventing_one(roadmap_ids):
    roadmap_id = _new_roadmap(roadmap_ids)

    assert _schedule(roadmap_id)["reason"] == "no_topics"

    _add_topics(roadmap_id, [4, 4])
    body = _schedule(roadmap_id)
    assert body["schedule_available"] is False
    assert body["reason"] == "no_start_date"

    client.put(f"/api/v1/roadmaps/{roadmap_id}/enrolments/{_enrolment(roadmap_id)}/plan-dates",
               params=SCOPE, json={"start_date": "2026-01-01"})
    body = _schedule(roadmap_id)
    assert body["schedule_available"] is False
    assert body["reason"] == "no_weekly_budget"


def test_schedule_without_any_hours_reports_no_time_estimates(roadmap_ids):
    roadmap_id = _new_roadmap(roadmap_ids, start_date="2026-01-01", weekly_hours_budget=10)
    _add_topics(roadmap_id, [None, None])

    body = _schedule(roadmap_id)
    assert body["schedule_available"] is False
    assert body["reason"] == "no_time_estimates"


def test_schedule_projects_sequential_bars_from_the_weekly_budget(roadmap_ids):
    roadmap_id = _new_roadmap(roadmap_ids, start_date="2026-01-01", weekly_hours_budget=7)
    _add_topics(roadmap_id, [7, 7])

    body = _schedule(roadmap_id)
    assert body["schedule_available"] is True

    first, second = body["items"]
    assert first["schedule_status"] == "projected"
    # 7h at 1h/day = 7 days, and the next bar starts the day after.
    assert (date.fromisoformat(first["end"]) - date.fromisoformat(first["start"])).days == 6
    assert date.fromisoformat(second["start"]) == date.fromisoformat(first["end"]) + timedelta(days=1)
    assert body["projected_end_date"] == second["end"]


def test_a_topic_without_hours_is_marked_unschedulable_not_given_a_default(roadmap_ids):
    """Defaulting a missing estimate to an hour would silently invent a
    delivery date."""
    roadmap_id = _new_roadmap(roadmap_ids, start_date="2026-01-01", weekly_hours_budget=7)
    _add_topics(roadmap_id, [7, None])

    body = _schedule(roadmap_id)
    assert body["schedule_available"] is True
    assert body["unschedulable_topic_count"] == 1

    unschedulable = body["items"][1]
    assert unschedulable["schedule_status"] == "unschedulable"
    assert unschedulable["start"] is None and unschedulable["end"] is None


def test_completed_topics_use_actual_dates_and_consume_no_future_budget(roadmap_ids):
    roadmap_id = _new_roadmap(roadmap_ids, start_date="2026-01-01", weekly_hours_budget=7)
    _, topic_ids = _add_topics(roadmap_id, [7, 7])
    _complete(roadmap_id, topic_ids[0])

    body = _schedule(roadmap_id)
    done, upcoming = body["items"]

    assert done["schedule_status"] == "actual"
    assert done["start"] is not None
    # The remaining topic starts from today's forecast, not queued behind the
    # finished one's original slot.
    assert upcoming["schedule_status"] == "projected"
    assert date.fromisoformat(upcoming["start"]) >= date.today()


# ---- the calendar the schedule is drawn against -------------------------
#
# A roadmap is a plan a person reads off a wall calendar: a start date they
# typed, a weekly budget in their own week, and a finish date they will hold
# themselves to. Every date in it is a local calendar date.
#
# The schedule was deriving those dates from naive-UTC instants -- the
# forecast anchor from datetime.now(UTC).date(), and the actual bars by
# calling .date() on stored timestamps. In any timezone ahead of UTC, both
# are the previous day for the first hours after local midnight. The visible
# symptoms were a Gantt bar dated a day early and a forecast that could start
# "yesterday", and it made
# test_completed_topics_use_actual_dates_and_consume_no_future_budget fail
# between 00:00 and 05:30 local in IST -- a test that had been green for
# months and broke on nothing but the clock.


def test_the_forecast_anchors_on_the_local_calendar_day(roadmap_ids, monkeypatch):
    """Remaining work is projected from *today* -- the learner's today.

    Deterministic on any machine: the local day is injected rather than read
    from the clock, so this asserts which notion of "today" the schedule
    consults rather than which timezone the test happens to run in. Against
    the old implementation the patch has no effect -- it read the UTC clock
    directly -- so the projection lands on the real UTC date and this fails.
    """
    from app.services import roadmap_service

    # Stated as an assertion rather than left to monkeypatch's AttributeError,
    # so the old implementation fails with the reason rather than a stack
    # trace: it was not consulting a local calendar at all.
    assert hasattr(roadmap_service, "local_today"), (
        "the schedule must derive its anchor from the local calendar day"
    )

    pinned = date(2026, 9, 6)
    monkeypatch.setattr(roadmap_service, "local_today", lambda: pinned)

    roadmap_id = _new_roadmap(roadmap_ids, start_date="2026-01-01", weekly_hours_budget=7)
    _add_topics(roadmap_id, [7])

    body = _schedule(roadmap_id)

    assert body["schedule_available"] is True
    assert body["items"][0]["start"] == pinned.isoformat()


def test_an_actual_bar_is_dated_by_the_local_day_it_happened_on(roadmap_ids):
    """A topic finished at 01:00 local was not finished yesterday.

    Timestamps are stored as naive UTC, which is the right storage choice and
    is not what changed. What changed is that turning one into a calendar date
    now goes through the local timezone instead of dropping the time.
    """
    from app.core.timeutils import to_local_date

    # An instant late enough in the UTC day that any positive offset carries it
    # into the next local day.
    stored_utc = datetime(2026, 9, 5, 23, 30)
    if to_local_date(stored_utc) == stored_utc.date():
        pytest.skip(
            "this machine runs at or behind UTC, so a UTC/local day split "
            "cannot be constructed here -- "
            "test_the_forecast_anchors_on_the_local_calendar_day covers the "
            "same defect without depending on the offset"
        )

    roadmap_id = _new_roadmap(roadmap_ids, start_date="2026-01-01", weekly_hours_budget=7)
    _, topic_ids = _add_topics(roadmap_id, [7])
    _complete(roadmap_id, topic_ids[0])

    db = TestingSessionLocal()
    try:
        progress = db.query(TopicProgress).filter(
            TopicProgress.enrolment_id == _enrolment(roadmap_id), TopicProgress.topic_id == topic_ids[0],
        ).one()
        progress.started_at = stored_utc
        progress.completed_at = stored_utc
        db.commit()
    finally:
        db.close()

    done = _schedule(roadmap_id)["items"][0]

    assert done["schedule_status"] == "actual"
    assert done["end"] == to_local_date(stored_utc).isoformat()
    # The bug, stated as the thing that must not happen.
    assert done["end"] != stored_utc.date().isoformat()


def test_skipped_topics_get_no_bar(roadmap_ids):
    roadmap_id = _new_roadmap(roadmap_ids, start_date="2026-01-01", weekly_hours_budget=7)
    _, topic_ids = _add_topics(roadmap_id, [7, 7])
    _progress(roadmap_id, topic_ids[0], **{"status": "skipped"})

    body = _schedule(roadmap_id)
    assert body["items"][0]["schedule_status"] == "skipped"
    assert body["items"][0]["start"] is None


# ==================================================================== CRUD

def test_list_reports_progress_per_roadmap_and_hides_archived(roadmap_ids):
    visible = _new_roadmap(roadmap_ids)
    archived = _new_roadmap(roadmap_ids)
    _add_topics(visible, [1, 1])
    # Archiving is per preparation now: its enrolment is deactivated.
    assert client.delete(f"/api/v1/roadmaps/{archived}/enrolments/{_enrolment(archived)}", params=SCOPE).status_code == 200

    listed = client.get("/api/v1/roadmaps", params=SCOPE).json()
    ids = [r["id"] for r in listed]
    assert visible in ids and archived not in ids
    assert next(r for r in listed if r["id"] == visible)["progress"]["total_topics"] == 2

    with_archived = client.get("/api/v1/roadmaps", params={**SCOPE, "include_archived": True}).json()
    assert next(r for r in with_archived if r["id"] == archived)["status_here"] == "archived"


def test_the_list_counts_each_roadmaps_phases_including_empty_ones(roadmap_ids):
    """The list card reads "N phases · N topics · Nh". A phase with no topics
    yet is still a phase of the plan, so the count comes from the phases."""
    with_topics = _new_roadmap(roadmap_ids)
    _add_topics(with_topics, [1, 2])
    client.post(f"/api/v1/roadmaps/{with_topics}/phases", json={"name": "Not filled in yet"})
    empty = _new_roadmap(roadmap_ids)

    by_id = {r["id"]: r for r in client.get("/api/v1/roadmaps", params=SCOPE).json()}
    detail_phases = len(_detail(with_topics)["phases"])
    assert by_id[with_topics]["phase_count"] == detail_phases
    assert by_id[with_topics]["phase_count"] >= 2
    assert by_id[empty]["phase_count"] == 0
    assert _detail(with_topics)["phase_count"] == detail_phases


def test_a_roadmap_says_which_preparations_it_is_associated_with(roadmap_ids):
    """A definition is associated with any number of preparations; each sees what
    it is to them (`status_here`), never another's progress (Domains spec §6.3)."""
    name = f"Roadmap Owner {uuid.uuid4().hex[:6]}"
    created_subject = client.post("/api/v1/subjects", json={"name": name, "kind": "skill"})
    assert created_subject.status_code == 201, created_subject.text
    subject_id = created_subject.json()["id"]
    try:
        created = client.post("/api/v1/roadmaps", json={"title": "Owned", "subject_id": subject_id})
        assert created.status_code == 201
        owned = created.json()["id"]
        roadmap_ids.append(owned)
        assert created.json()["associated_subject_ids"] == [subject_id]
        assert created.json()["status_here"] == "active"

        unlinked = client.post("/api/v1/roadmaps", json={"title": "Loose"}).json()["id"]
        roadmap_ids.append(unlinked)
        by_id = {r["id"]: r for r in client.get("/api/v1/roadmaps", params={"subject_id": subject_id}).json()}
        assert by_id[owned]["status_here"] == "active"
        assert by_id[unlinked]["status_here"] == "unassociated" and by_id[unlinked]["associated_subject_ids"] == []
        # Another preparation's own roadmap is not listed here...
        assert owned not in {r["id"] for r in client.get("/api/v1/roadmaps", params=SCOPE).json()}

        # ...and associating is visible in the list straight away, as available.
        assert client.post(f"/api/v1/roadmaps/{unlinked}/associations",
                           params={"subject_id": subject_id}).status_code == 201
        by_id = {r["id"]: r for r in client.get("/api/v1/roadmaps", params={"subject_id": subject_id}).json()}
        assert by_id[unlinked]["status_here"] == "available"
        assert by_id[unlinked]["associated_subject_ids"] == [subject_id]
    finally:
        delete_subject(client, subject_id, name)


def test_an_import_with_no_preparation_is_a_definition_and_refuses_progress(roadmap_ids):
    """With no preparation the workbook's progress would have nowhere to go, so it is
    refused rather than dropped; without progress, it imports as a definition."""
    rows = {"Syllabus": _syllabus_rows(), "Progress": [
        ["#", "Topic", "Phase", "Status", "Progress %", "Start Date", "Completion Date", "Evidence"],
        [1, "Event Streaming Basics", "1. Foundations", "In Progress", 30, None, None, None],
    ]}
    res = client.post("/api/v1/roadmaps/import/validate",
                      files={"file": ("roadmap.xlsx", _make_workbook(rows), "application/octet-stream")})
    preview = res.json()
    refused = client.post("/api/v1/roadmaps/import/confirm", json={
        "title": preview["title"], "topics": preview["topics"], "resources": preview["resources"],
    })
    assert refused.status_code == 422, refused.text
    assert "progress" in refused.json()["detail"]["message"]

    _, detail = _import(_make_workbook({"Syllabus": _syllabus_rows()}), "plain.xlsx", roadmap_ids, subject_id=None)
    assert detail["enrolment_id"] is None and detail["status_here"] == "unassociated"


def test_unknown_roadmap_returns_404():
    assert client.get("/api/v1/roadmaps/999999").status_code == 404
    assert client.get("/api/v1/roadmaps/999999/enrolments/1/schedule", params=SCOPE).status_code == 404


def test_a_topic_cannot_be_moved_under_another_roadmaps_phase(roadmap_ids):
    """Otherwise roadmap_id and phase_id would point at different roadmaps."""
    first = _new_roadmap(roadmap_ids)
    second = _new_roadmap(roadmap_ids)
    _, topic_ids = _add_topics(first, [1])
    foreign_phase = client.post(f"/api/v1/roadmaps/{second}/phases", json={"name": "Other"}).json()["id"]

    res = client.patch(f"/api/v1/roadmaps/{first}/topics/{topic_ids[0]}", json={"phase_id": foreign_phase, "revision": 1})
    assert res.status_code == 404


def test_deleting_a_roadmap_cascades_to_phases_topics_and_resources(roadmap_ids):
    content = _make_workbook({
        "Syllabus": _syllabus_rows(),
        "Reference": [["Concept", "Meaning"], ["Topic", "A log"]],
    })
    _, detail = _import(content, "roadmap.xlsx", roadmap_ids)
    roadmap_id = detail["id"]

    assert client.delete(f"/api/v1/roadmaps/{roadmap_id}").status_code == 204

    db = TestingSessionLocal()
    try:
        assert db.query(RoadmapPhase).filter(RoadmapPhase.roadmap_id == roadmap_id).count() == 0
        assert db.query(RoadmapTopic).filter(RoadmapTopic.roadmap_id == roadmap_id).count() == 0
        assert db.query(RoadmapResource).filter(RoadmapResource.roadmap_id == roadmap_id).count() == 0
    finally:
        db.close()
