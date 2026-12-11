// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import AxeBuilder from '@axe-core/playwright';
import { type APIRequestContext, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { createCertification, createDomain, createQuestion, escapeRegExp, pickPreparation, tag } from './helpers';

/**
 * The navigation spike (docs/superpowers/specs/2026-12-11-domain-navigation-and-home-design.md,
 * Phase 0): the header is where the learner works, the address is the page and `?prep=<id>`,
 * and the two are resolved together. Two routes only: Preparation Home (`/?prep=`) and the
 * Question Bank (`/question-bank?prep=`). Each test checks the address and what is on screen.
 */

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

interface World {
  a: { id: number; name: string };
  p: { id: number; name: string };
  skill: { id: number; name: string };
  s: { id: number; name: string };
  d: { id: number; name: string };
  onlyA: string;
  onlyP: string;
  onlyS: string;
}

/** Certifications A and P and a skill in Domain D, each certification with its own question; S stands alone. */
async function world(request: APIRequestContext): Promise<World> {
  const t = tag();
  const a = await createCertification(request, 'Nav Associate');
  const p = await createCertification(request, 'Nav Professional');
  const s = await createCertification(request, 'Nav Standalone');
  const onlyA = `Only in A ${t}`;
  const onlyP = `Only in P ${t}`;
  const onlyS = `Only in S ${t}`;
  await createQuestion(request, a, onlyA);
  await createQuestion(request, p, onlyP);
  await createQuestion(request, s, onlyS);
  const skillName = `Nav Platform ${t}`;
  const made = await request.post('/api/v1/subjects', { data: { name: skillName, kind: 'skill' } });
  expect(made.status(), await made.text()).toBe(201);
  const skill = { id: (await made.json()).id as number, name: skillName };
  const d = await createDomain(request, 'Nav Domain', [a.id, p.id, skill.id]);
  return { a, p, skill, s, d, onlyA, onlyP, onlyS };
}

const picker = (page: Page, name: string) =>
  page.getByRole('button', { name: `Working in: ${name}. Change where you work` });
const breadcrumb = (page: Page) => page.getByRole('navigation', { name: 'Where you are' });
const switcher = (page: Page, current: string) =>
  page.getByRole('button', { name: `Switch preparation, current: ${current}` });
const prepUrl = (path: string, id: number) => new RegExp(`${escapeRegExp(path)}\\?prep=${id}$`);

test('1: Domain Home → preparation → question bank, with refresh, Back and Forward', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await pickPreparation(page, w.d.name);
  await expect(page.getByRole('heading', { name: w.d.name, level: 1 })).toBeVisible();

  await page.getByRole('button', { name: `Open ${w.a.name}` }).click();
  await expect(page).toHaveURL(prepUrl('/', w.a.id));
  await expect(breadcrumb(page).getByRole('link', { name: w.d.name })).toBeVisible();
  await expect(switcher(page, w.a.name)).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();

  await page.getByRole('link', { name: 'Open Bank' }).click();
  await expect(page).toHaveURL(prepUrl('/question-bank', w.a.id));
  await expect(page.getByText(w.onlyA)).toBeVisible();
  await expect(page.getByText(w.onlyP)).toHaveCount(0);

  await page.reload();
  await expect(page).toHaveURL(prepUrl('/question-bank', w.a.id));
  await expect(page.getByText(w.onlyA)).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(prepUrl('/', w.a.id));
  await expect(switcher(page, w.a.name)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: w.d.name, level: 1 })).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();

  await page.goForward();
  await page.goForward();
  await expect(page).toHaveURL(prepUrl('/question-bank', w.a.id));
  await expect(page.getByText(w.onlyA)).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();
});

test('2: the switcher changes the preparation and the page together, never the header', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await pickPreparation(page, w.d.name);
  await page.goto(`/question-bank?prep=${w.a.id}`);
  await expect(page.getByText(w.onlyA)).toBeVisible();

  await switcher(page, w.a.name).click();
  await page.getByRole('menuitem', { name: w.p.name }).click();
  await expect(page).toHaveURL(prepUrl('/question-bank', w.p.id));
  await expect(page.getByText(w.onlyP)).toBeVisible();
  await expect(page.getByText(w.onlyA)).toHaveCount(0);
  await expect(picker(page, w.d.name)).toBeVisible();

  // The skill has no question bank: its Home instead.
  await switcher(page, w.p.name).click();
  await page.getByRole('menuitem', { name: w.skill.name }).click();
  await expect(page).toHaveURL(prepUrl('/', w.skill.id));
  await expect(switcher(page, w.skill.name)).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();
});

test('3: a copied link opens the same page in a new tab and on a fresh profile', async ({ page, context, browser, baseURL, request }) => {
  const w = await world(request);
  await page.goto('/');
  await pickPreparation(page, w.d.name);

  const tab = await context.newPage();
  await tab.goto(`/question-bank?prep=${w.p.id}`);
  await expect(tab.getByText(w.onlyP)).toBeVisible();
  await expect(picker(tab, w.d.name)).toBeVisible();
  await tab.close();

  const fresh = await browser.newContext({ baseURL });
  try {
    const other = await fresh.newPage();
    await other.goto(`/question-bank?prep=${w.p.id}`);
    await expect(other.getByText(w.onlyP)).toBeVisible();
    await expect(picker(other, w.d.name)).toBeVisible();
    expect(await other.evaluate(() => localStorage.getItem('prepbench.selectedContext'))).toBe(`d:${w.d.id}`);
  } finally {
    await fresh.close();
  }
});

test('4: a link to a preparation elsewhere asks, and only the click changes the header', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await pickPreparation(page, w.s.name);

  await page.goto(`/question-bank?prep=${w.a.id}`);
  await expect(page.getByText(`This page is for ${w.a.name}, in ${w.d.name}.`)).toBeVisible();
  await expect(page.getByText(w.onlyA)).toHaveCount(0);
  await expect(picker(page, w.s.name)).toBeVisible();

  await page.getByRole('button', { name: `Open it in ${w.d.name}` }).click();
  await expect(page).toHaveURL(prepUrl('/question-bank', w.a.id));
  await expect(page.getByText(w.onlyA)).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();

  await page.goto(`/?prep=${w.s.id}`);
  await expect(page.getByText(`This page is for ${w.s.name}, which you work on on its own.`)).toBeVisible();
  await expect(page.getByRole('button', { name: `Open ${w.s.name}` })).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();
});

test('5: standalone preparations keep their addresses', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await pickPreparation(page, w.s.name);
  await expect(page).toHaveURL(/\/$/);
  await expect(breadcrumb(page)).toHaveCount(0);

  await page.getByRole('link', { name: 'Question Bank', exact: true }).click();
  await expect(page).toHaveURL(/\/question-bank$/);
  await expect(page.getByText(w.onlyS)).toBeVisible();
  await expect(breadcrumb(page).getByText(w.s.name)).toBeVisible();
  await expect(breadcrumb(page).getByText('Question Bank')).toBeVisible();
  await expect(breadcrumb(page).getByRole('button')).toHaveCount(0);
});

test('6: an unknown preparation is said, nothing is picked', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await pickPreparation(page, w.d.name);
  await page.goto('/question-bank?prep=99999999');
  await expect(page.getByText('This preparation no longer exists.')).toBeVisible();
  await expect(page.getByRole('link', { name: `Go to ${w.d.name} Home` })).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();
});

test('7: in a Domain with no preparation open, the question bank asks which', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await pickPreparation(page, w.d.name);
  await page.goto('/question-bank');
  await expect(page.getByRole('heading', { name: 'Which preparation?' })).toBeVisible();
  await expect(page.getByRole('link', { name: w.a.name })).toHaveAttribute('href', `/question-bank?prep=${w.a.id}`);
  await expect(page.getByRole('link', { name: w.p.name })).toHaveAttribute('href', `/question-bank?prep=${w.p.id}`);
  await expect(page.getByRole('link', { name: w.skill.name })).toHaveCount(0);
  await expect(page.getByText(w.onlyA)).toHaveCount(0);
});

test('8: a legacy ?subject= link is rewritten in place', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await pickPreparation(page, w.d.name);
  await page.goto(`/question-bank?subject=${w.a.id}`);
  await expect(page).toHaveURL(prepUrl('/question-bank', w.a.id));
  await expect(page.getByText(w.onlyA)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test('9: the bar passes axe and fits a phone', async ({ page, request }) => {
  test.setTimeout(180_000);
  const w = await world(request);
  await page.goto('/');
  await pickPreparation(page, w.d.name);
  try {
    for (const theme of ['light', 'dark'] as const) {
      expect((await request.put('/api/v1/settings', { data: { theme } })).status()).toBe(200);
      for (const path of [`/?prep=${w.a.id}`, `/question-bank?prep=${w.a.id}`]) {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto(path);
        await expect(switcher(page, w.a.name)).toBeVisible();
        await page.waitForLoadState('networkidle');
        const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(results.violations, `${theme} ${path}`).toEqual([]);

        await page.setViewportSize({ width: 390, height: 844 });
        await expect(switcher(page, w.a.name)).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${theme} ${path} at 390px`).toBe(0);
      }
    }
  } finally {
    await request.put('/api/v1/settings', { data: { theme: 'light' } });
  }
});
