// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/**
 * Preparations and Domains for tests of the navigation design (§5): Databricks (id 2) holds a
 * skill with no questions and two certifications, Apache Kafka (id 3) holds one, and one skill
 * stands alone. Shaped as `getSubjects` / `getLearningDomains` return them.
 */

const track = (id: number, name: string, kind: 'certification' | 'skill', domainId: number | null) => ({
  id, name, slug: `prep-${id}`, kind, is_archived: false, question_count: kind === 'certification' ? 5 : 0,
  learning_domain_id: domainId, content_packs: [], readiness: { recent_scores: [], mock_count: 0 },
});

export const PLATFORM = track(2, 'Data Platform', 'skill', 2);
export const ASSOCIATE = track(7, 'Associate', 'certification', 2);
export const PROFESSIONAL = track(8, 'Professional', 'certification', 2);
export const CCDAK = track(4, 'CCDAK', 'certification', 3);
export const AGENTIC = track(5, 'Agentic AI', 'skill', null);
export const NAV_PREPARATIONS = [PLATFORM, ASSOCIATE, PROFESSIONAL, CCDAK, AGENTIC];

const domain = (id: number, name: string, members: { id: number; name: string; kind: string }[]) => ({
  id, name, display_order: 100, created_at: '2026-12-01T00:00:00', deleted_at: null,
  tracks: members.map((m) => ({ id: m.id, name: m.name, kind: m.kind, is_archived: false })),
  pack_count: 0, roadmap_count: 0, content_packs: [], saved_answer_count: 0,
});

export const DATABRICKS = domain(2, 'Databricks', [PLATFORM, ASSOCIATE, PROFESSIONAL]);
export const KAFKA = domain(3, 'Apache Kafka', [CCDAK]);
export const NAV_DOMAINS = [DATABRICKS, KAFKA];

export const CONTEXT_KEY = 'prepbench.selectedContext';
