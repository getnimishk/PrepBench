# PrepBench - Copyright (c) 2026 Nimish Kanungo
# Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# Commercial use requires a separate licence from the copyright holder.

"""Small request helpers the roadmap and preparation tests share (Domains, phase B).

Progress, schedules, demonstrations and reads belong to an enrolment (a roadmap
started in one preparation), and deleting a preparation confirms the counts it
was shown. These keep each test about what it checks, not about that plumbing.
"""
from typing import Optional


def enrolment_of(client, roadmap_id: int, subject_id: int) -> Optional[int]:
    """The preparation's enrolment on the roadmap, or None if it has none here."""
    r = client.get(f"/api/v1/roadmaps/{roadmap_id}", params={"subject_id": subject_id})
    assert r.status_code == 200, r.text
    return r.json()["enrolment_id"]


def start_here(client, roadmap_id: int, subject_id: int) -> int:
    """Associate the roadmap with the preparation (if it isn't) and start it there."""
    scope = {"subject_id": subject_id}
    associated = client.post(f"/api/v1/roadmaps/{roadmap_id}/associations", params=scope)
    assert associated.status_code == 201, associated.text
    started = client.post(f"/api/v1/roadmaps/{roadmap_id}/enrolments", params=scope)
    assert started.status_code == 200, started.text
    return started.json()["id"]


def set_progress(client, roadmap_id: int, enrolment_id: int, topic_id: int, subject_id: Optional[int], **body):
    """PATCH one enrolment's progress on a topic; returns the response."""
    params = {"subject_id": subject_id} if subject_id is not None else {}
    return client.patch(
        f"/api/v1/roadmaps/{roadmap_id}/enrolments/{enrolment_id}/topics/{topic_id}", params=params, json=body,
    )


def demonstrate(client, roadmap_id: int, enrolment_id: int, topic_id: int, subject_id: Optional[int], **body):
    """Record a demonstration in an enrolment; returns the response."""
    params = {"subject_id": subject_id} if subject_id is not None else {}
    return client.post(
        f"/api/v1/roadmaps/{roadmap_id}/enrolments/{enrolment_id}/topics/{topic_id}/demonstrations",
        params=params, json=body,
    )


def delete_subject(client, subject_id: int, name: str):
    """Delete a preparation the way the screen does: read the preview, then confirm
    with its token and the typed name. Returns the delete's response."""
    preview = client.get(f"/api/v1/subjects/{subject_id}/delete-preview")
    if preview.status_code != 200:
        return preview
    return client.request(
        "DELETE", f"/api/v1/subjects/{subject_id}",
        json={"confirm_name": name, "preview_token": preview.json()["preview_token"]},
    )


def delete_roadmap(client, roadmap_id: int):
    """Delete a roadmap whatever work it holds, the way a learner confirms it: read
    the preview, then type its name (§6.6). For cleanup; returns the response."""
    preview = client.get(f"/api/v1/roadmaps/{roadmap_id}/delete-preview")
    if preview.status_code != 200:
        return preview
    return client.delete(f"/api/v1/roadmaps/{roadmap_id}", params={"confirm_name": preview.json()["name"]})
