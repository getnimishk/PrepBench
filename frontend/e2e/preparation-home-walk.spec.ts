// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { type APIRequestContext, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { completedMockWithMisses, createCertification, createDomain, createQuestion, createSkillWithPack, openIn, tag, waitForApiIdle } from './helpers';

/**
 * Navigation design, Phase 2 (Task 5, item C): from a Preparation Home, every link and every button
 * that only navigates keeps the preparation -- inside a Domain each lands with `prep=<it>`, never on
 * "Which preparation?"; standalone, none gains `prep`; nowhere does `subject` appear.
 */
test.use({ freshDatabase: 'test' });

type World = { id: number; name: string; domain: string | null };

/** A certification with questions, a finished mock and a started roadmap. */
async function certification(request: APIRequestContext, inDomain: boolean): Promise<World> {
  const t = await createCertification(request, 'Walk Cert');
  for (let i = 0; i < 3; i += 1) await createQuestion(request, t, `Walk question ${i} ${tag()}`);
  await completedMockWithMisses(request, t, 3);
  const roadmap = await (await request.post('/api/v1/roadmaps', { data: { title: `Walk plan ${tag()}`, subject_id: t.id } })).json();
  const phase = await (await request.post(`/api/v1/roadmaps/${roadmap.id}/phases`, { data: { name: 'Basics' } })).json();
  await request.post(`/api/v1/roadmaps/${roadmap.id}/topics`, { data: { phase_id: phase.id, title: 'Walk topic', success_criteria: 'Explain it.' } });
  const d = inDomain ? await createDomain(request, 'Walk D', [t.id], 'adf') : null;
  return { id: t.id, name: t.name, domain: d?.name ?? null };
}

/** The navigating buttons Home can show, by name; each is clicked if present, then Back. */
const BUTTONS = [/^Pick it up$/, /^Continue review$/, /^Start review$/, /^Practise /, /^Mock exam$/, /^Import questions$/, /^Review them$/];

async function walk(page: Page, w: World) {
  const home = w.domain ? `/?prep=${w.id}` : '/';
  await page.goto('/');
  await openIn(page, w.domain ?? w.name, home);
  const hrefs = [...new Set((await page.locator('main a[href]').evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? '')))
    .filter((h) => h.startsWith('/') && !h.startsWith('/api/')))];
  const landed: string[] = [...hrefs];
  for (const name of BUTTONS) {
    const button = page.getByRole('main').getByRole('button', { name });
    if (await button.count() === 0) continue;
    await button.first().click();
    await waitForApiIdle(page);
    landed.push(new URL(page.url()).pathname + new URL(page.url()).search);
    await page.goto(home);
    await waitForApiIdle(page);
  }
  return { hrefs, landed };
}

for (const kind of ['certification', 'skill'] as const) {
  test(`in a Domain, every link and button on a ${kind}'s Preparation Home keeps it`, async ({ page, request }) => {
    test.setTimeout(240_000);
    const w = kind === 'certification'
      ? await certification(request, true)
      : await (async () => { const s = await createSkillWithPack(request, 'Walk Skill', 'adf'); const d = await createDomain(request, 'Walk D', [s.id], 'adf'); return { id: s.id, name: s.name, domain: d.name }; })();
    const { hrefs, landed } = await walk(page, w);
    expect(landed.length).toBeGreaterThan(5);
    const lost = landed.filter((h) => {
      const url = new URL(h, 'http://x');
      return url.pathname !== '/' && url.searchParams.get('prep') !== String(w.id);
    });
    expect(lost, 'landings that lose the preparation').toEqual([]);
    expect(landed.filter((h) => h.includes('subject='))).toEqual([]);
    // Followed, none asks which preparation.
    for (const href of hrefs.filter((h) => new URL(h, 'http://x').pathname !== '/')) {
      await page.goto(href);
      await expect(page.locator('main h1').first(), href).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Which preparation?' }), href).toHaveCount(0);
    }
  });
}

test("standalone, no link or button on Preparation Home gains prep or subject", async ({ page, request }) => {
  test.setTimeout(240_000);
  const w = await certification(request, false);
  const { landed } = await walk(page, w);
  expect(landed.length).toBeGreaterThan(5);
  expect(landed.filter((h) => h.includes('prep=') || h.includes('subject='))).toEqual([]);
});
