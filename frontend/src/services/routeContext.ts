// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { matchRoutes } from 'react-router-dom';

/**
 * What every route does with no active preparation (navigation design, Phase 1). `PrepGate` reads
 * it before a page mounts; the sidebar and the header switcher read it too.
 *
 * - `preparation`: needs one. In a Domain with none open, "Which preparation?"; with no working
 *   context, the focus-area list.
 * - `unowned`: with no working context it shows work that belongs to no preparation (the shared
 *   library, the catalogue); inside a Domain that would be work that isn't the Domain's, so it asks
 *   which preparation, as `preparation` does.
 * - `domain`: works in a Domain with no preparation open (the Domain's own work) and has its own
 *   unassigned state.
 * - `owned`: a page about one record that belongs to a preparation (a mock review, a preparation's
 *   overview). The gate prompts for one elsewhere and says so for one that doesn't exist; otherwise
 *   the page shows its record only under that preparation (`RecordOwnerCheck`), never another's.
 * - `global`: reads no working context.
 */
export type RouteNeed = 'preparation' | 'unowned' | 'domain' | 'owned' | 'global';

/**
 * What the header switcher may keep when the context changes: `page` keeps the page, `pack` keeps
 * it only when the new context has the page's pack, null opens the new context's Home.
 */
export type RouteTransfer = 'page' | 'pack' | null;

export interface RouteContext {
  path: string;
  need: RouteNeed;
  transfer: RouteTransfer;
}

const group = (need: RouteNeed, transfer: RouteTransfer, paths: string[]): RouteContext[] =>
  paths.map((path) => ({ path, need, transfer }));

/** App.tsx's route patterns, exactly (`routeContext.test.ts` holds the two together). */
export const ROUTES: ReadonlyArray<RouteContext> = [
  ...group('preparation', 'page', ['/practice', '/practice/spaced', '/review', '/exam-setup', '/certification', '/interview']),
  ...group('preparation', null, ['/analytics/area']),
  ...group('unowned', 'page', [
    '/question-bank', '/analytics', '/interview-practice', '/interview-practice/setup', '/interview-practice/library',
  ]),
  ...group('unowned', null, [
    '/interview-practice/sessions/:sessionId/report', '/interview-practice/recordings/:recordingId/results',
    '/recordings/:recordingId',
    // Focus layout: a round can't start without its preparation.
    '/interview-practice/:questionId/record', '/interview-practice/sessions/:sessionId',
  ]),
  ...group('domain', 'page', ['/learn', '/roadmaps', '/workspace', '/evidence', '/scenarios']),
  ...group('domain', 'pack', [
    '/learn/guides/:packId', '/learn/guides/:packId/:chapterId',
    '/learn/guides/:packId/:chapterId/figures/:sceneId',
    '/scenarios/:packId/:scenarioId',
    '/lab/adf', '/lab/adf/:slug', '/lab/kafka', '/lab/kafka/:slug', '/lab/kafka/hands-on/:labId',
    '/lab/databricks', '/lab/databricks/:slug',
  ]),
  ...group('domain', null, [
    '/', '/say-it', '/roadmaps/:roadmapId', '/roadmaps/:roadmapId/edit', '/roadmaps/:roadmapId/topics/:topicId',
    '/roadmaps/:roadmapId/topics/:topicId/demonstrate', '/roadmaps/:roadmapId/topics/:topicId/guide',
  ]),
  ...group('global', 'page', [
    '/preparations', '/domains', '/settings', '/settings/ai', '/settings/appearance', '/settings/practice',
    '/settings/shortcuts', '/settings/notifications', '/settings/data', '/settings/about', '/settings/states',
    '/notifications', '/search', '/recordings', '/system-design', '/design-reviews', '/chart-sandbox',
    '/databricks-sandbox', '/lab', '/profile', '/onboarding',
  ]),
  ...group('owned', null, ['/subjects/:subjectId', '/exam-review/:sessionId']),
  ...group('global', null, [
    '/preparations/new', '/preparations/:subjectId/edit', '/preparations/roles/new',
    '/preparations/roles/:roleId', '/preparations/roles/:roleId/diagnostic', '/system-design/attempts/:attemptId',
    '/design-reviews/:reviewId', '*',
    // Focus layout.
    '/exam/:sessionId', '/system-design/:promptId/answer',
  ]),
];

const MATCHABLE = ROUTES.map((route) => ({ path: route.path, route }));

/**
 * The route a path is, by react-router's own ranking (the most specific pattern wins, as in
 * `<Routes>`), with its parameters. Null only for a path nothing matches, which `*` makes rare.
 */
export function routeFor(pathname: string): { need: RouteNeed; transfer: RouteTransfer; params: Record<string, string> } | null {
  const match = matchRoutes(MATCHABLE, pathname)?.[0];
  if (!match) return null;
  const { need, transfer } = match.route.route;
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(match.params)) {
    if (key !== '*' && value !== undefined) params[key] = value;
  }
  return { need, transfer, params };
}
