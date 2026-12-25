// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { type APIRequestContext, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { completedMockWithMisses, createCertification, createRole, createSheetRoadmap, pickContext, tag, trackApi, waitForApiIdle } from './helpers';

/**
 * The release gate's "no console errors" and "no dead navigation", checked the
 * only way they can be: every screen opened with real data behind it, every
 * link on it followed, and the browser console read throughout.
 *
 * A link is dead if it lands on "Nothing at this address" or on a page with no
 * heading. The exam runner and the interview recorder are left out of the crawl:
 * they are focus screens entered on purpose, and each has its own journey.
 */

const NOT_FOUND = 'Nothing at this address';

function watchConsole(page: Page, where: () => string, errors: string[]): void {
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${where()}: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`${where()}: ${error.message}`));
}

// Screens opened in one tab before the crawl moves to a fresh one. Every screen
// here comes from the dev server as several hundred separate modules, and one tab
// taking sixty of those in a row grew by gigabytes; on a machine with a few GB of
// memory to spare, Chrome then failed to allocate for a module mid-crawl
// (net::ERR_INSUFFICIENT_RESOURCES), the app never mounted, and a screen that
// works was reported headless. A fresh tab in the same context keeps the chosen
// preparation (localStorage), and closing the old one frees its memory.
// Ten to a tab was still too many (measured 2026-12-23, the crawl running alone on a
// 16 GB machine): the memory Windows had left to give fell to 37 MB by a tab's tenth
// screen and was 5.4 GB again once the next tab had replaced it.
const SCREENS_PER_TAB = 3;

// The crawl is in parts, each a test with its own ten minutes: as one test it took six
// with the machine to itself, and passed ten beside two other workers. They run one after
// another on one worker, so there is still one dev server. Every third screen goes to a
// part; the last test proves the parts between them open every screen.
const PARTS = 3;
const part = <T>(items: T[], index: number) => items.filter((_, i) => i % PARTS === index);

interface Ids {
  prepId: number; mockId: number; area: string; roadmapId: number; topicId: number; roleId: number; reviewId: number; promptId: number;
  sheets: { roadmapId: number; referenceId: number; planId: number };
}

const ROUTES = (ids: Ids) => [
  '/', '/preparations', '/domains', '/preparations/new', `/preparations/${ids.prepId}/edit`, `/subjects/${ids.prepId}`,
  '/practice', '/practice?tab=weak', '/practice?tab=spaced', '/practice?tab=custom', '/practice?tab=mock', '/practice/spaced',
  '/certification', '/interview', '/lab/adf', '/lab/adf/watermark', '/lab/adf/triggers', '/lab/adf/concurrency', '/lab/adf/copy-perf',
  '/lab/adf/fault-tolerance', '/lab/adf/fault-tolerance?mode=bad-rows', '/lab/kafka', '/lab/kafka/log', '/lab/kafka/failures?mode=retries', '/lab/databricks', '/lab/databricks/retention', '/lab/databricks/governance?mode=drop',
  '/learn', '/learn/guides/adf', '/learn/guides/adf/pitfalls', '/learn/guides/kafka/kafka-introduction',
  '/learn/guides/kafka/kafka-introduction/figures/what-is-kafka', '/learn/guides/kafka/kafka-architecture-overview/figures/kafka-cluster',
  '/learn/guides/kafka', '/lab/kafka/hands-on/predict-the-lag', '/review', '/exam-setup', '/exam-setup?kind=drill', `/exam-review/${ids.mockId}`,
  '/question-bank', '/analytics', '/workspace', '/evidence', '/say-it', `/analytics/area?subject=${ids.prepId}&domain=${encodeURIComponent(ids.area)}`,
  '/roadmaps', `/roadmaps/${ids.roadmapId}`,
  `/roadmaps/${ids.sheets.roadmapId}`, `/roadmaps/${ids.sheets.roadmapId}?resource=${ids.sheets.referenceId}`,
  `/roadmaps/${ids.sheets.roadmapId}?resource=${ids.sheets.planId}`, `/roadmaps/${ids.roadmapId}/edit`, `/roadmaps/${ids.roadmapId}/topics/${ids.topicId}`,
  `/roadmaps/${ids.roadmapId}/topics/${ids.topicId}/guide`, `/roadmaps/${ids.roadmapId}/topics/${ids.topicId}/demonstrate`,
  '/lab', '/chart-sandbox', '/databricks-sandbox', '/databricks-sandbox?station=d', '/databricks-sandbox?station=i', '/databricks-sandbox?pack=jd-po-005-v1', '/scenarios', '/scenarios/adf/1',
  '/preparations/roles/new', `/preparations/roles/${ids.roleId}`, `/preparations/roles/${ids.roleId}/diagnostic`, '/design-reviews', `/design-reviews/${ids.reviewId}`, '/system-design', `/system-design/${ids.promptId}/answer`,
  '/interview-practice', '/interview-practice/setup', '/interview-practice/library', '/recordings',
  '/search', '/search?q=Navigation', '/profile', '/notifications', '/onboarding', '/settings', '/settings/ai', '/settings/appearance', '/settings/practice',
  '/settings/shortcuts', '/settings/notifications', '/settings/data', '/settings/about', '/settings/states',
];

async function landed(page: Page, route: string) {
  // 15s, not the 5s default. This spec alone runs against Vite's dev server (the
  // chromium-dev project in playwright.config.ts), so React's development warnings
  // reach the console check below. The dev server compiles a route on its first
  // visit, and a page never hit before in this run can occasionally take longer
  // than 5s to serve -- not a broken screen, just an uncompiled one. This crawl
  // visits every screen once each, so the first visit is the common case here.
  await expect(page.locator('main h1').first(), `${route} has a heading`).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: NOT_FOUND }), `${route} is a real page`).toHaveCount(0);
  await waitForApiIdle(page);
}

async function seed(request: APIRequestContext): Promise<{ ids: Ids; prepName: string }> {
  const t = tag();
  const prep = await createCertification(request, 'Navigation');
  const area = `Navigation area ${t}`;
  await completedMockWithMisses(request, prep, 3, area);
  const mock = (await (await request.get(`/api/v1/review/queue?subject_id=${prep.id}`)).json()).items[0].session_id;
  const roadmap = await (await request.post('/api/v1/roadmaps', { data: { title: `Navigation roadmap ${t}`, subject_id: prep.id } })).json();
  const phase = await (await request.post(`/api/v1/roadmaps/${roadmap.id}/phases`, { data: { name: 'Phase' } })).json();
  const topic = await (await request.post(`/api/v1/roadmaps/${roadmap.id}/topics`, {
    data: { phase_id: phase.id, title: 'Navigation topic', success_criteria: 'Explain it.' },
  })).json();
  const sheets = await createSheetRoadmap(request, prep.id, 'Navigation');
  const review = (await (await request.get('/api/v1/design-reviews?limit=1')).json()).items[0].id;
  const prompt = (await (await request.get('/api/v1/system-design/prompts?limit=1')).json()).items[0].id;
  const role = await createRole(request, 'Navigation Role');
  return {
    prepName: prep.name,
    ids: {
      prepId: prep.id, mockId: mock, area, roadmapId: roadmap.id, topicId: topic.id, roleId: role.id, reviewId: review, promptId: prompt, sheets,
    },
  };
}

async function crawl(page: Page, request: APIRequestContext, index: number): Promise<void> {
  await trackApi(page);
  page.setDefaultTimeout(20_000);
  const { ids, prepName } = await seed(request);
  const every = ROUTES(ids);
  const routes = part(every, index);

  let where = '(start)';
  const errors: string[] = [];
  watchConsole(page, () => where, errors);

  let tab = page;
  let opened = 0;
  const open = async (href: string) => {
    if (opened > 0 && opened % SCREENS_PER_TAB === 0) {
      const next = await page.context().newPage();
      next.setDefaultTimeout(20_000);
      await trackApi(next);
      watchConsole(next, () => where, errors);
      await tab.close();
      tab = next;
    }
    opened += 1;
    await tab.goto(href);
  };

  await page.goto('/');
  await pickContext(page, prepName);

  // Every screen of this part, and the links each one offers.
  const links = new Set<string>();
  for (const route of routes) {
    where = route;
    await open(route);
    await landed(tab, route);
    const hrefs = await tab.locator('main a[href^="/"], nav a[href^="/"]').evaluateAll(
      (anchors) => anchors.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''),
    );
    hrefs.forEach((href) => links.add(href));
  }

  // Every link, followed.
  const focusScreens = /^\/(exam\/\d+|interview-practice\/(\d+|general)\/record|interview-practice\/sessions\/\d+$)/;
  // A link into the API is a download (the backup): it has to answer, not render.
  const downloads = [...links].filter((href) => href.startsWith('/api/'));
  for (const href of downloads) {
    const response = await request.get(href);
    expect(response.status(), `${href} answers`).toBe(200);
  }
  const unvisited = [...links].filter((href) => !href.startsWith('/api/') && !every.includes(href) && !focusScreens.test(href));
  // One link of each shape is enough to show that its address leads somewhere:
  // /preparations/7/edit and /preparations/12/edit are the same screen. Following
  // every one made this test grow with everything the earlier tests had left in
  // the database -- ten minutes by the end of a full run, and a timeout.
  const shapeOf = (href: string) => href.replace(/\/\d+(?=\/|\?|$)/g, '/:id').replace(/=\d+/g, '=:n');
  const seenShapes = new Set(every.map(shapeOf));
  const toFollow = unvisited.filter((href) => {
    const shape = shapeOf(href);
    if (seenShapes.has(shape)) return false;
    seenShapes.add(shape);
    return true;
  });
  for (const href of toFollow) {
    where = `link ${href}`;
    await open(href);
    await landed(tab, href);
  }

  expect(errors, `console errors:\n${errors.join('\n')}`).toEqual([]);
  expect(links.size).toBeGreaterThan(20);
}

test.describe('every screen opens with no console errors, and no link on any of them leads nowhere', () => {
  for (let index = 0; index < PARTS; index += 1) {
    test(`part ${index + 1} of ${PARTS}`, async ({ page, request }) => {
      test.setTimeout(600_000);
      await crawl(page, request, index);
    });
  }

  test('the parts open every screen exactly once', () => {
    const every = ROUTES({
      prepId: 11, mockId: 12, area: 'Area', roadmapId: 13, topicId: 14, roleId: 15, reviewId: 16, promptId: 17,
      sheets: { roadmapId: 18, referenceId: 19, planId: 20 },
    });
    const parts = Array.from({ length: PARTS }, (_, index) => part(every, index));
    expect(parts.flat().sort()).toEqual([...every].sort());
    expect(new Set(parts.flat()).size).toBe(every.length);
    for (const p of parts) expect(p.length, 'no part is empty').toBeGreaterThan(0);
  });
});

test('an address nothing answers to says so, with a way on', async ({ page, request }) => {
  const errors: string[] = [];
  watchConsole(page, () => '/no-such-page', errors);
  const prep = await createCertification(request, 'Navigation');
  await page.goto('/');
  await pickContext(page, prep.name);
  await page.goto(`/no-such-page-${tag()}`);
  await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('link', { name: 'Go to Home' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(errors, `console errors:\n${errors.join('\n')}`).toEqual([]);
});
