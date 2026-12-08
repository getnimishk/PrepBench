// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { RoadmapStatusHere, RoadmapSummary } from '../../types/roadmap';

/**
 * How a roadmap reads to the preparation a test is in (Domains, phase B). Tests used to
 * say whose a roadmap was with `subject_id`; a roadmap now has associations, and the
 * asking preparation's enrolment and `status_here`. These spell the common cases:
 *
 *   startedIn(7)        associated with 7 and started there (status active, enrolment 7000+id)
 *   stoppedIn(7)        associated with 7, its enrolment archived
 *   ownedByOther(9)     associated with 9 only (not listed for 7; detail status null)
 *   unassociated()      associated with none (status 'available' to a preparation)
 */
type Here = Pick<RoadmapSummary, 'associated_subject_ids' | 'status_here' | 'enrolment_id'>;

export const startedIn = (subjectId: number, enrolmentId = 7000 + subjectId): Here => ({
  associated_subject_ids: [subjectId], status_here: 'active', enrolment_id: enrolmentId,
});

export const stoppedIn = (subjectId: number, enrolmentId = 7000 + subjectId): Here => ({
  associated_subject_ids: [subjectId], status_here: 'archived', enrolment_id: enrolmentId,
});

export const ownedByOther = (subjectId: number): Here => ({
  associated_subject_ids: [subjectId], status_here: null, enrolment_id: null,
});

export const unassociated = (status: RoadmapStatusHere = 'available'): Here => ({
  associated_subject_ids: [], status_here: status, enrolment_id: null,
});
