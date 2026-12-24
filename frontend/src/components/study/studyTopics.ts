// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

// What the Study Library's sections share: which topic to carry on with, and who is reading.

import type { RoadmapDetail, RoadmapPhase, RoadmapTopic } from '../../types/roadmap';
import type { SubjectContentPack } from '../../types/subject';
import { nextRoadmapTopic } from '../../services/roadmapNext';

/** The first `max` characters, cut at a word, with an ellipsis only when cut. */
export function excerpt(text: string, max = 120): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 60 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

export const byOrder = <T extends { order_index: number; id: number }>(a: T, b: T) =>
  a.order_index - b.order_index || a.id - b.id;

/** The roadmap's next topic, in plan order, by the rule every screen shares (services/roadmapNext). */
export function topicToContinue(detail: RoadmapDetail): { topic: RoadmapTopic; phase: RoadmapPhase } | null {
  return nextRoadmapTopic([...detail.phases].sort(byOrder)
    .map((phase) => ({ ...phase, topics: [...phase.topics].sort(byOrder) })));
}

/** True when the roadmap has at least one topic: nothing to do is not the same as all done. */
export const hasTopics = (detail: RoadmapDetail | null) => !!detail && detail.phases.some((ph) => ph.topics.length > 0);

/** What reads guides: a Track or a Domain, named by a key that tells the two apart. */
export interface GuideReader {
  key: string;
  name: string;
  kind: 'domain' | 'skill' | 'certification';
  content_packs: SubjectContentPack[];
  learning_domain_id?: number | null;
}
