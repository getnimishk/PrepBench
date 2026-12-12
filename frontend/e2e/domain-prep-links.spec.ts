// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { type APIRequestContext, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { createDomain, createSkillWithPack, escapeRegExp, openIn, pickContext, tag, trackApi, waitForApiIdle } from './helpers';

// Every test here makes a world of its own.
test.use({ freshDatabase: 'test' });

/**
 * Review finding C1 (Domain navigation, Phase 1): inside a Domain, a link from a preparation's
 * pages into a roadmap, topic, guide, scenario or lab must keep the preparation in the address
 * (`?prep=<id>`). Those pages also work for the Domain itself, so a link that drops it doesn't
 * ask: it opens the page as the Domain's, and what is done there is recorded under the Domain.
 *
 * Set up as the worst case: the Domain has started the same roadmap and pins the same guide, so
 * it could record everything the preparation can. Every destination is reached by clicking from
 * Domain Home, and the owner of each record is read back from the API, not from the page.
 */

type Scope = Record<string, number>;
interface World { a: { id: number; name: string }; d: { id: number; name: string }; rid: number; tid: number }

async function adfRoadmap(request: APIRequestContext, scope: Scope): Promise<{ rid: number; tid: number }> {
  const made = await request.post('/api/v1/roadmaps/import/confirm', {
    data: {
      title: `Links Roadmap ${tag()}`, source_filename: 'ADF_Master_Roadmap.xlsx', ...scope,
      topics: [
        { title: 'Watermark Patterns', phase_name: '4. Incremental loads', success_criteria: 'Explain a watermark unprompted.' },
        { title: 'A topic no chapter covers', phase_name: '4. Incremental loads', success_criteria: 'Say why.' },
      ],
    },
  });
  expect(made.status(), await made.text()).toBe(201);
  const rid = (await made.json()).roadmap_id as number;
  const detail = await (await request.get(`/api/v1/roadmaps/${rid}`)).json();
  return { rid, tid: detail.phases[0].topics.find((t: { title: string }) => t.title === 'Watermark Patterns').id };
}

/** Preparation A (the ADF guide attached) in Domain D; both have started one roadmap, both have the guide. */
async function world(request: APIRequestContext): Promise<World> {
  const a = await createSkillWithPack(request, 'Links ADF', 'adf');
  const d = await createDomain(request, 'Links Azure', [a.id], 'adf');
  const { rid, tid } = await adfRoadmap(request, { subject_id: a.id });
  const params = { learning_domain_id: d.id };
  expect((await request.post(`/api/v1/roadmaps/${rid}/associations`, { params })).status()).toBe(201);
  expect((await request.post(`/api/v1/roadmaps/${rid}/enrolments`, { params })).status()).toBe(200);
  return { a, d, rid, tid };
}

/** Everything recorded for one owner, from the API. */
async function recordsOf(request: APIRequestContext, scope: Scope, w: { rid: number; tid: number }) {
  const json = async (path: string, params: Record<string, string | number> = {}) => {
    const r = await request.get(`/api/v1${path}`, { params: { ...scope, ...params } });
    expect(r.status(), await r.text()).toBe(200);
    return r.json();
  };
  const detail = await json(`/roadmaps/${w.rid}`);
  const demos = await json(`/roadmaps/${w.rid}/enrolments/${detail.enrolment_id}/topics/${w.tid}/demonstrations`);
  const pack = await (await request.get('/api/v1/content-packs/adf')).json();
  const chapters = await json('/chapter-reads', { pack_id: 'adf', pack_version: pack.version });
  const attempts = (await json('/learning/attempts')) as { attempt_uid: string; challenge_id: string }[];
  return {
    demonstrations: demos.length as number,
    chapters: (chapters as { chapter_id: string }[]).map((c) => c.chapter_id),
    scenarios: attempts.filter((x) => x.challenge_id.startsWith('adf/')).map((x) => x.attempt_uid.split(':')[0]),
    labs: attempts.filter((x) => x.challenge_id.startsWith('adf.lab.')).map((x) => x.attempt_uid.split(':').slice(0, 2).join(':')),
  };
}

/** Who holds the work: the preparation's records beside its Domain's. */
const owners = async (request: APIRequestContext, w: World) => ({
  preparation: await recordsOf(request, { subject_id: w.a.id }, w),
  domain: await recordsOf(request, { learning_domain_id: w.d.id }, w),
});

const NOTHING = { demonstrations: 0, chapters: [], scenarios: [], labs: [] };
/** Soft, so a dropped preparation also shows where the work then goes. */
const keeps = (page: Page, path: string, id: number) =>
  expect.soft(page).toHaveURL((url) => url.pathname === path && url.searchParams.get('prep') === String(id));

/** Domain Home → A's Home, by clicking. */
async function openA(page: Page, w: World) {
  await page.goto('/');
  await pickContext(page, w.d.name);
  await page.getByRole('button', { name: `Open ${w.a.name}` }).click();
  await keeps(page, '/', w.a.id);
}

/** A's Home → its next topic, by clicking. */
async function openTopic(page: Page, w: World) {
  await openA(page, w);
  await page.getByRole('link', { name: /^(Start next topic|Resume learning)$/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Watermark Patterns', level: 1 })).toBeVisible();
  await keeps(page, `/roadmaps/${w.rid}/topics/${w.tid}`, w.a.id);
}

/** The topic → the first chapter that teaches it. */
async function openChapter(page: Page, w: World): Promise<string> {
  await openTopic(page, w);
  await page.getByRole('link', { name: 'Start learning' }).click();
  await expect(page).toHaveURL(/\/learn\/guides\/adf\//);
  const { pathname } = new URL(page.url());
  await keeps(page, pathname, w.a.id);
  return pathname.split('/').pop()!;
}

test('a demonstration reached from the preparation is the preparation\'s, not the Domain\'s', async ({ page, request }) => {
  const w = await world(request);
  await openTopic(page, w);
  await page.getByRole('button', { name: /^Demonstrate( mastery)?$/ }).first().click();
  await keeps(page, `/roadmaps/${w.rid}/topics/${w.tid}/demonstrate`, w.a.id);
  await page.getByLabel('Explain it in your own words').fill('A watermark marks what has been loaded, so a run takes only what is new.');
  await page.getByRole('button', { name: /reveal the standard/ }).click();
  await page.getByRole('button', { name: /Yes, unprompted/ }).click();
  await expect(page).toHaveURL(new RegExp(`/roadmaps/${w.rid}/topics/${w.tid}(\\?|$)`));
  await keeps(page, `/roadmaps/${w.rid}/topics/${w.tid}`, w.a.id);

  expect(await owners(request, w)).toEqual({ preparation: { ...NOTHING, demonstrations: 1 }, domain: NOTHING });
});

test('a chapter marked read from the preparation\'s topic is the preparation\'s', async ({ page, request }) => {
  const w = await world(request);
  const chapter = await openChapter(page, w);
  await page.getByRole('button', { name: 'Mark read here' }).click();
  await expect(page.getByText('Read here', { exact: true })).toBeVisible();

  expect(await owners(request, w)).toEqual({ preparation: { ...NOTHING, chapters: [chapter] }, domain: NOTHING });
});

test('a scenario check answered from the preparation\'s chapter is the preparation\'s', async ({ page, request }) => {
  const w = await world(request);
  await openChapter(page, w);
  await page.getByRole('link', { name: 'Practise this' }).click();
  await expect(page).toHaveURL(/\/scenarios\/adf\//);
  await keeps(page, new URL(page.url()).pathname, w.a.id);
  const first = page.getByRole('radiogroup').first().getByRole('radio').first();
  await first.check();
  await expect(first).toBeDisabled();

  await expect.poll(() => owners(request, w)).toEqual({ preparation: { ...NOTHING, scenarios: [`s${w.a.id}`] }, domain: NOTHING });
});

test('a lab run started from the preparation\'s Home is the preparation\'s', async ({ page, request }) => {
  const w = await world(request);
  await openA(page, w);
  await page.getByRole('link', { name: 'Open Behaviour Lab' }).first().click();
  await keeps(page, '/lab/adf', w.a.id);
  // The rows move up when the progress line above them goes: a click in that instant hits nothing.
  await expect(page.getByRole('list', { name: 'Experiments' }).getByText('Not started').first()).toBeVisible();
  await page.getByRole('link', { name: 'Open Watermark & Transient Failure' }).click();
  await keeps(page, '/lab/adf/watermark', w.a.id);
  await page.getByRole('button', { name: 'Continue to Predict' }).click();
  await page.getByRole('radio', { name: 'Some rows never arrive', exact: true }).check();
  await page.getByRole('button', { name: 'Commit prediction' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Manipulate' })).toBeVisible();

  expect(await owners(request, w)).toEqual({ preparation: { ...NOTHING, labs: [`ab:${w.a.id}`] }, domain: NOTHING });
});

const DESTINATION = /^\/(roadmaps|learn|scenarios|lab|databricks-sandbox)(\/|$)/;
/** One page of each kind is enough; the ids in it are data. */
const kindOf = (path: string) => path
  .replace(/^\/roadmaps\/\d+/, '/roadmaps/:id').replace(/\/topics\/\d+/, '/topics/:id')
  .replace(/^(\/learn\/guides\/[^/]+)\/[^/]+$/, '$1/:chapter').replace(/^(\/scenarios\/[^/]+)\/[^/]+$/, '$1/:id')
  .replace(/^(\/lab\/adf)\/[^/]+$/, '$1/:slug');

/** Follows every in-page link into those pages from `start`, one page of each kind, and returns the links seen. */
async function walk(page: Page, start: string): Promise<{ from: string; href: string }[]> {
  const queue = [start];
  const kinds = new Set<string>();
  const seen: { from: string; href: string }[] = [];
  while (queue.length > 0) {
    const path = queue.shift()!;
    await page.goto(path);
    await expect(page.locator('main h1').first(), path).toBeVisible();
    await waitForApiIdle(page);
    const hrefs = await page.locator('main a[href]').evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? ''));
    for (const href of hrefs) {
      if (!href.startsWith('/')) continue;
      const { pathname } = new URL(href, 'http://x');
      if (!DESTINATION.test(pathname)) continue;
      seen.push({ from: path, href });
      const kind = kindOf(pathname);
      if (!kinds.has(kind)) { kinds.add(kind); queue.push(href); }
    }
  }
  return seen;
}

const KINDS = ['/roadmaps', '/roadmaps/:id', '/roadmaps/:id/topics/:id', '/learn', '/learn/guides/adf',
  '/learn/guides/adf/:chapter', '/scenarios', '/scenarios/adf/:id', '/lab/adf', '/lab/adf/:slug'];
const visited = (links: { href: string }[]) => new Set(links.map((l) => kindOf(new URL(l.href, 'http://x').pathname)));

test('the links on one page of each kind, opened from the preparation, all keep it', async ({ page, request }) => {
  test.setTimeout(240_000);
  await trackApi(page);
  const w = await world(request);
  await page.goto('/');
  await openIn(page, w.d.name, `/?prep=${w.a.id}`);
  const links = await walk(page, `/?prep=${w.a.id}`);
  const dropped = links.filter((l) => new URL(l.href, 'http://x').searchParams.get('prep') !== String(w.a.id));
  expect(dropped, 'links that lose the preparation').toEqual([]);
  for (const kind of KINDS) expect(visited(links), `the walk reached ${kind}`).toContain(kind);
});

test('a standalone preparation\'s links into those pages never gain prep', async ({ page, request }) => {
  test.setTimeout(240_000);
  await trackApi(page);
  const s = await createSkillWithPack(request, 'Links Standalone', 'adf');
  const { rid, tid } = await adfRoadmap(request, { subject_id: s.id });
  await page.goto('/');
  await pickContext(page, s.name);
  const links = await walk(page, '/');
  expect(links.filter((l) => new URL(l.href, 'http://x').searchParams.has('prep'))).toEqual([]);
  for (const kind of KINDS) expect(visited(links), `the walk reached ${kind}`).toContain(kind);

  // The button-driven path too, and the record is its own.
  await page.goto(`/roadmaps/${rid}/topics/${tid}`);
  await page.getByRole('button', { name: /^Demonstrate( mastery)?$/ }).first().click();
  await expect(page).toHaveURL(new RegExp(`${escapeRegExp(`/roadmaps/${rid}/topics/${tid}/demonstrate`)}$`));
  await page.getByLabel('Explain it in your own words').fill('A watermark marks what has been loaded.');
  await page.getByRole('button', { name: /reveal the standard/ }).click();
  await page.getByRole('button', { name: /Yes, unprompted/ }).click();
  await expect(page).toHaveURL(new RegExp(`${escapeRegExp(`/roadmaps/${rid}/topics/${tid}`)}$`));
  expect((await recordsOf(request, { subject_id: s.id }, { rid, tid })).demonstrations).toBe(1);
});
