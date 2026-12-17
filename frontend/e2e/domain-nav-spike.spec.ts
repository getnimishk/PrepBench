// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import AxeBuilder from '@axe-core/playwright';
import { type APIRequestContext, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { type CreatedPreparation, createCertification, createDomain, createQuestion, escapeRegExp, openIn, pickContext, tag, trackApi, waitForApiIdle } from './helpers';

// Every test here makes a world of its own.
test.use({ freshDatabase: 'test' });

/**
 * Domain navigation (docs/superpowers/specs/2026-12-11-domain-navigation-and-home-design.md):
 * the header is where the learner works, the address is the page and `?prep=<id>`, and the two
 * are resolved together. Tests 1-9 are Phase 0's, on Preparation Home and the Question Bank;
 * tests 10-17 are Phase 1's, across the app. Each test checks the address and what is on screen.
 */

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

interface World {
  a: CreatedPreparation;
  p: { id: number; name: string };
  skill: { id: number; name: string };
  s: { id: number; name: string };
  d: { id: number; name: string };
  c: { id: number; name: string };
  e: { id: number; name: string };
  qA: number;
  onlyC: string;
  onlyA: string;
  onlyP: string;
  onlyS: string;
}

/** Certifications A and P and a skill in Domain D, each certification with its own question; S stands alone.
 *  Phase 1 adds Domain E holding certification C, with its own question. */
async function world(request: APIRequestContext): Promise<World> {
  const t = tag();
  const a = await createCertification(request, 'Nav Associate');
  const p = await createCertification(request, 'Nav Professional');
  const s = await createCertification(request, 'Nav Standalone');
  const onlyA = `Only in A ${t}`;
  const onlyP = `Only in P ${t}`;
  const onlyS = `Only in S ${t}`;
  const qA = await createQuestion(request, a, onlyA);
  await createQuestion(request, p, onlyP);
  await createQuestion(request, s, onlyS);
  const skillName = `Nav Platform ${t}`;
  const made = await request.post('/api/v1/subjects', { data: { name: skillName, kind: 'skill' } });
  expect(made.status(), await made.text()).toBe(201);
  const skill = { id: (await made.json()).id as number, name: skillName };
  const d = await createDomain(request, 'Nav Domain', [a.id, p.id, skill.id]);
  const c = await createCertification(request, 'Nav Kafka');
  const onlyC = `Only in C ${t}`;
  await createQuestion(request, c, onlyC);
  const e = await createDomain(request, 'Nav Other', [c.id]);
  return { a, p, skill, s, d, c, e, qA, onlyA, onlyP, onlyS, onlyC };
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
  await pickContext(page, w.d.name);
  await expect(page.getByRole('heading', { name: w.d.name, level: 1 })).toBeVisible();

  // Domain Home's actions are links since Phase 3; the claim is unchanged.
  await page.getByRole('link', { name: `Open ${w.a.name}` }).click();
  await expect(page).toHaveURL(prepUrl('/', w.a.id));
  await expect(breadcrumb(page).getByRole('link', { name: w.d.name })).toBeVisible();
  await expect(switcher(page, w.a.name)).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();

  await waitForApiIdle(page);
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
  await openIn(page, w.d.name, `/question-bank?prep=${w.a.id}`);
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
  await pickContext(page, w.d.name);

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
  await pickContext(page, w.s.name);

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
  await pickContext(page, w.s.name);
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
  await openIn(page, w.d.name, '/question-bank?prep=99999999');
  await expect(page.getByText('This preparation no longer exists.')).toBeVisible();
  await expect(page.getByRole('link', { name: `Go to ${w.d.name} Home` })).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();
});

test('7: in a Domain with no preparation open, the question bank asks which', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await openIn(page, w.d.name, '/question-bank');
  await expect(page.getByRole('heading', { name: 'Which preparation?' })).toBeVisible();
  await expect(page.getByRole('link', { name: w.a.name })).toHaveAttribute('href', `/question-bank?prep=${w.a.id}`);
  await expect(page.getByRole('link', { name: w.p.name })).toHaveAttribute('href', `/question-bank?prep=${w.p.id}`);
  await expect(page.getByRole('link', { name: w.skill.name })).toHaveCount(0);
  await expect(page.getByText(w.onlyA)).toHaveCount(0);
});

test('8: a legacy ?subject= link is rewritten in place', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await openIn(page, w.d.name, `/question-bank?subject=${w.a.id}`);
  await expect(page).toHaveURL(prepUrl('/question-bank', w.a.id));
  await expect(page.getByText(w.onlyA)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test('9: the bar passes axe and fits a phone', async ({ page, request }) => {
  test.setTimeout(180_000);
  await trackApi(page);
  const w = await world(request);
  await page.goto('/');
  await pickContext(page, w.d.name);
  try {
    for (const theme of ['light', 'dark'] as const) {
      expect((await request.put('/api/v1/settings', { data: { theme } })).status()).toBe(200);
      for (const path of [`/?prep=${w.a.id}`, `/question-bank?prep=${w.a.id}`]) {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto(path);
        await expect(switcher(page, w.a.name)).toBeVisible();
        // The page itself, with its data: not the loading line the gate and Home show first.
        await expect(page.locator('main h1').first()).toBeVisible();
        await waitForApiIdle(page);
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

// ---------------------------------------------------------------------------------------------
// Phase 1: every route classified, one gate, the sidebar and the header across the app.
// ---------------------------------------------------------------------------------------------

const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const domainHome = (page: Page, name: string) => page.getByRole('heading', { name, level: 1 });

test('10: the header lists Domains and standalone preparations, and a pick opens its Home', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await pickContext(page, w.d.name);
  await page.getByRole('button', { name: /^Working in:/ }).click();
  const menu = page.getByRole('menu');
  for (const listed of [w.d.name, w.e.name, w.s.name]) await expect(menu.getByRole('menuitem', { name: new RegExp(escapeRegExp(listed)) })).toBeVisible();
  for (const member of [w.a.name, w.p.name, w.skill.name, w.c.name]) await expect(menu.getByRole('menuitem', { name: new RegExp(escapeRegExp(member)) })).toHaveCount(0);
  await page.keyboard.press('Escape');

  const page_ = `/question-bank?prep=${w.a.id}&question=${w.qA}`;
  await page.goto(page_);
  await expect(page.getByText(w.onlyA).first()).toBeVisible();
  // The linked question opens in a dialog; a person closes it (which takes `question` out of the
  // address) before reaching the header.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const before = `/question-bank?prep=${w.a.id}`;
  await expect(page).toHaveURL(new RegExp(`${escapeRegExp(before)}$`));
  await pickContext(page, w.e.name);
  await expect(domainHome(page, w.e.name)).toBeVisible();

  // Back: the address is the Question Bank for A again, but the header stays E -- so the page asks.
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${escapeRegExp(before)}$`));
  await expect(picker(page, w.e.name)).toBeVisible();
  await expect(page.getByText(`This page is for ${w.a.name}, in ${w.d.name}.`)).toBeVisible();
  await expect(page.getByText(w.onlyA)).toHaveCount(0);

  await page.getByRole('button', { name: `Open it in ${w.d.name}` }).click();
  await expect(picker(page, w.d.name)).toBeVisible();
  await expect(page.getByText(w.onlyA).first()).toBeVisible();
});

test('11: the sidebar opens the only preparation that has a page, and asks when several do', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await pickContext(page, w.e.name);
  await mainNav(page).getByRole('link', { name: 'Question Bank', exact: true }).click();
  await expect(page).toHaveURL(prepUrl('/question-bank', w.c.id));
  await expect(page.getByText(w.onlyC)).toBeVisible();

  await pickContext(page, w.d.name);
  await mainNav(page).getByRole('link', { name: 'Question Bank', exact: true }).click();
  await expect(page).toHaveURL(/\/question-bank$/);
  await expect(page.getByRole('heading', { name: 'Which preparation?' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: w.a.name })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: w.p.name })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: w.skill.name })).toHaveCount(0);
});

test("12: every sidebar link from A's page keeps A", async ({ page, request }) => {
  test.setTimeout(240_000);
  const w = await world(request);
  const start = `/question-bank?prep=${w.a.id}`;
  await page.goto('/');
  await openIn(page, w.d.name, start);
  await expect(page.getByText(w.onlyA)).toBeVisible();

  const links = mainNav(page).getByRole('link');
  const names = (await links.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? el.textContent ?? '')))
    .filter((name) => name !== 'Home');
  expect(names.length).toBeGreaterThan(3);
  for (const name of names) {
    await page.goto(start);
    await mainNav(page).getByRole('link', { name, exact: true }).click();
    await expect(page, `${name} keeps A`).toHaveURL(new RegExp(`[?&]prep=${w.a.id}(&|#|$)`));
    await expect(picker(page, w.d.name)).toBeVisible();
  }
});

test('13: a mock started from Domain Home is recorded under its preparation', async ({ page, request }) => {
  const w = await world(request);
  // A's paper is 3 questions: give it two more.
  for (let i = 0; i < 2; i += 1) await createQuestion(request, w.a, `Mock for A ${i} ${tag()}`);
  await page.goto('/');
  await pickContext(page, w.d.name);
  await page.getByRole('link', { name: `Mock exam, opens ${w.a.name}` }).click();
  await expect(page).toHaveURL(prepUrl('/exam-setup', w.a.id));
  await waitForApiIdle(page);
  await page.getByRole('button', { name: 'Start mock' }).click();
  await expect(page).toHaveURL(new RegExp(`/exam/\\d+\\?prep=${w.a.id}$`));
  const sessionId = Number(new URL(page.url()).pathname.split('/').pop());
  const session = await (await request.get(`/api/v1/exams/${sessionId}`)).json();
  expect(session.subject_id).toBe(w.a.id);
});

test('14: after "Open it in E", focus is on the page heading', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await openIn(page, w.d.name, `/question-bank?prep=${w.c.id}`);
  await expect(page.getByText(`This page is for ${w.c.name}, in ${w.e.name}.`)).toBeVisible();
  await page.getByRole('button', { name: `Open it in ${w.e.name}` }).click();
  await expect(page.getByText(w.onlyC)).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('H1');
});

test('15: a stored preparation that joined a Domain is followed there', async ({ page, request }) => {
  const w = await world(request);
  await page.goto('/');
  await pickContext(page, w.s.name);
  const joined = await request.put(`/api/v1/subjects/${w.s.id}/learning-domain`, { data: { learning_domain_id: w.d.id } });
  expect(joined.status(), await joined.text()).toBe(200);

  await page.reload();
  await expect(page).toHaveURL(/\/$/);
  await expect(domainHome(page, w.d.name)).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();

  await page.goto(`/?prep=${w.s.id}`);
  await expect(switcher(page, w.s.name)).toBeVisible();
  await expect(breadcrumb(page).getByRole('link', { name: w.d.name })).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();
});

test('16: a link to a deleted preparation with nothing chosen offers the focus areas', async ({ page, request }) => {
  const w = await world(request);
  const gone = await createCertification(request, 'Nav Gone');
  const preview = await (await request.get(`/api/v1/subjects/${gone.id}/delete-preview`)).json();
  const deleted = await request.delete(`/api/v1/subjects/${gone.id}`, { data: { preview_token: preview.preview_token, confirm_name: gone.name } });
  expect(deleted.status(), await deleted.text()).toBeLessThan(300);

  // A fresh browser context: nothing chosen.
  await page.goto(`/review?prep=${gone.id}`);
  await expect(page.getByText('This preparation no longer exists. Choose where you work.')).toBeVisible();
  await page.getByRole('list', { name: 'Where you can work' }).getByRole('button', { name: new RegExp(`^${escapeRegExp(w.d.name)}`) }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(domainHome(page, w.d.name)).toBeVisible();
  await expect(picker(page, w.d.name)).toBeVisible();
});

test("17: an interview round opened from A in a Domain stays A's", async ({ page, request }) => {
  const w = await world(request);
  const text = `Walk me through A's pipeline ${tag()}`;
  const saved = await request.put('/api/v1/interview-questions/by-source', {
    data: { source_ref: `e2e/nav/${tag()}`, subject_id: w.a.id, round_type: 'technical', question_text: text },
  });
  expect(saved.status(), await saved.text()).toBeLessThan(300);

  await page.goto('/');
  await openIn(page, w.d.name, `/interview-practice?prep=${w.a.id}`);
  await waitForApiIdle(page);
  await page.getByRole('button', { name: `Record a take: ${text}` }).click();
  await expect(page).toHaveURL(new RegExp(`/interview-practice/\\d+/record\\?prep=${w.a.id}$`));
  await expect(page.getByText(text).first()).toBeVisible();
});

// Phase 2, Task 7 (D3): a sitting says where you are, and offers nothing to leave by.
test('15: the exam runner names the Domain, the preparation and the page, with nothing to click', async ({ page, request }) => {
  const w = await world(request);
  const drill = await request.post('/api/v1/exams', { data: { subject_id: w.a.id, session_kind: 'drill', total_questions: 1 } });
  expect(drill.status(), await drill.text()).toBe(201);
  const route = `/exam/${(await drill.json()).id}?prep=${w.a.id}`;
  await page.goto('/');
  await openIn(page, w.d.name, route);
  const bar = breadcrumb(page);
  await expect(bar).toContainText(w.d.name);
  await expect(bar).toContainText(w.a.name);
  await expect(bar).toContainText('Mock Exam');
  await expect(bar.getByRole('link')).toHaveCount(0);
  await expect(bar.getByRole('button')).toHaveCount(0);
  await expect(mainNav(page)).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(bar).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'no sideways scroll at 390px').toBeLessThanOrEqual(0);
});
