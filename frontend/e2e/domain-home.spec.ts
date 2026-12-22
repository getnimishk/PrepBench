// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  certificationWithBank, createDomain, createQuestion, createSheetRoadmap, createSkillWithPack, demonstratedLabRow,
  firstTopic, pickContext, startTopic, tag, waitForApiIdle,
  type CreatedPreparation,
} from './helpers';

/**
 * Domain navigation Phase 3: Domain Home in the browser, against the real backend. Every
 * Domain is built through the API with synthetic names, and every record a click makes is
 * checked through the API under its owner: a preparation's work under that preparation, the
 * Domain's own under the Domain, and a paper that names no preparation under none.
 */
test.use({ freshDatabase: 'test' });

const CONTEXT_KEY = 'prepbench.selectedContext';
const path = (page: Page) => page.getByRole('region', { name: 'Your path' });
const step = (page: Page, name: string) => path(page).getByRole('article', { name });
const pickUp = (page: Page) => page.getByRole('region', { name: 'Pick up here' });
const study = (page: Page) => page.getByRole('region', { name: 'Study' });
const order = (page: Page) => path(page).getByRole('article')
  .evaluateAll((els) => els.map((e) => e.querySelector('h3')?.textContent?.trim() ?? ''));
const prepOf = (href: string | null) => new URL(href ?? '', 'http://x').searchParams.get('prep');
const stored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), CONTEXT_KEY);

async function skill(request: APIRequestContext, stem: string): Promise<{ id: number; name: string }> {
  const name = `${stem} ${tag()}`;
  const created = await request.post('/api/v1/subjects', { data: { name, kind: 'skill' } });
  expect(created.status(), await created.text()).toBe(201);
  return { id: (await created.json()).id, name };
}

async function openDomain(page: Page, name: string): Promise<void> {
  await page.goto('/');
  await pickContext(page, name);
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  // Your path is there from the first paint: the steps, or the set-up checklist in their place.
  await expect(path(page)).toBeVisible();
  await waitForApiIdle(page);
}

/** Lab attempts' uids under one scope. */
async function attemptUids(request: APIRequestContext, params: Record<string, number>): Promise<string[]> {
  const rows = await (await request.get('/api/v1/learning/attempts', { params })).json();
  return (rows as { attempt_uid: string }[]).map((r) => r.attempt_uid);
}

/** A topic's status as one scope reads its roadmap; null when that scope can't read it. */
async function topicStatus(request: APIRequestContext, roadmapId: number, topicId: number, params: Record<string, number>): Promise<string | null> {
  const res = await request.get(`/api/v1/roadmaps/${roadmapId}`, { params });
  if (res.status() !== 200) return null;
  const detail = await res.json();
  if (detail.status_here !== undefined && detail.status_here !== 'active') return null;
  const topic = detail.phases.flatMap((p: { topics: { id: number; status: string }[] }) => p.topics)
    .find((t: { id: number }) => t.id === topicId);
  return topic?.status ?? null;
}

test("the path is in the learner's order, and Change order persists across a reload", async ({ page, request }) => {
  const platform = await skill(request, 'Platform');
  const associate = await certificationWithBank(request, 'Associate');
  const professional = await certificationWithBank(request, 'Professional');
  const d = await createDomain(request, 'Databricks', [platform.id, associate.id, professional.id]);
  await openDomain(page, d.name);
  expect(await order(page)).toEqual([platform.name, associate.name, professional.name]);

  await page.getByRole('button', { name: 'Change order' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: `Move ${professional.name} up` }).click();
  await dialog.getByRole('button', { name: 'Save order' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => order(page)).toEqual([platform.name, professional.name, associate.name]);

  await page.reload();
  await expect(path(page)).toBeVisible();
  await expect.poll(() => order(page)).toEqual([platform.name, professional.name, associate.name]);
  const saved = await (await request.get(`/api/v1/learning-domains/${d.id}`)).json();
  expect((saved.tracks as { id: number }[]).map((t) => t.id)).toEqual([platform.id, professional.id, associate.id]);
});

test("a certification's diagnostic mock opened from Domain Home is recorded under it", async ({ page, request }) => {
  const associate = await certificationWithBank(request, 'Associate');
  const professional = await certificationWithBank(request, 'Professional');
  const d = await createDomain(request, 'Databricks', [associate.id, professional.id]);
  await openDomain(page, d.name);

  const action = step(page, associate.name).getByRole('link', { name: 'Take a diagnostic mock' });
  expect(prepOf(await action.getAttribute('href'))).toBe(String(associate.id));
  await action.click();
  await expect(page).toHaveURL((url) => url.pathname === '/exam-setup' && url.searchParams.get('prep') === String(associate.id));
  await waitForApiIdle(page);
  await page.getByRole('button', { name: 'Start mock' }).click();
  await expect(page).toHaveURL(/\/exam\/\d+/);
  const sessionId = Number(new URL(page.url()).pathname.split('/').pop());
  const session = await (await request.get(`/api/v1/exams/${sessionId}`)).json();
  expect(session.subject_id).toBe(associate.id);
  expect(await stored(page)).toBe(`d:${d.id}`);
});

test('the in-progress topic of a certification is under Pick up here, and Resume topic opens it under that certification', async ({ page, request }) => {
  const ccdak = await certificationWithBank(request, 'CCDAK');
  const d = await createDomain(request, 'Kafka', [ccdak.id], 'kafka');
  const { roadmapId } = await createSheetRoadmap(request, ccdak.id, 'Kafka');
  const topic = await firstTopic(request, ccdak.id, roadmapId);
  await startTopic(request, ccdak.id, roadmapId, topic.id);
  await openDomain(page, d.name);

  const item = pickUp(page).getByRole('listitem').filter({ has: page.getByRole('heading', { name: topic.title }) });
  await expect(item).toContainText(ccdak.name);
  // The certification's ladder leads its step, so the topic is never its action there.
  await expect(step(page, ccdak.name).getByRole('link', { name: /Resume/ })).toHaveCount(0);
  await item.getByRole('link', { name: 'Resume topic' }).click();
  await expect(page).toHaveURL((url) => url.pathname === `/roadmaps/${roadmapId}/topics/${topic.id}`
    && url.searchParams.get('prep') === String(ccdak.id));
  await expect(page.getByRole('heading', { name: topic.title, level: 1 })).toBeVisible();

  expect(await topicStatus(request, roadmapId, topic.id, { subject_id: ccdak.id })).toBe('in_progress');
  expect(await topicStatus(request, roadmapId, topic.id, { learning_domain_id: d.id })).not.toBe('in_progress');
});

test("a preparation's lab run started from Domain Home is recorded under that preparation", async ({ page, request }) => {
  const adf = await createSkillWithPack(request, 'ADF', 'adf');
  const d = await createDomain(request, 'Azure', [adf.id]);
  await openDomain(page, d.name);

  await study(page).getByRole('link', { name: `Behaviour Lab, opens ${adf.name}` }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/lab/adf' && url.searchParams.get('prep') === String(adf.id));
  await page.getByRole('link', { name: 'Open Watermark & Transient Failure' }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/lab/adf/watermark' && url.searchParams.get('prep') === String(adf.id));
  await page.getByRole('button', { name: 'Continue to Predict' }).click();
  await page.getByRole('radio', { name: 'Some rows never arrive', exact: true }).check();
  await page.getByRole('button', { name: 'Commit prediction' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Manipulate' })).toBeVisible();

  expect((await attemptUids(request, { subject_id: adf.id })).filter((u) => u.startsWith(`ab:${adf.id}:`))).not.toHaveLength(0);
  expect((await attemptUids(request, { learning_domain_id: d.id })).filter((u) => u.startsWith('ab:'))).toEqual([]);
});

test("the Domain's own lab run started from Domain Home is recorded under the Domain", async ({ page, request }) => {
  const ccdak = await certificationWithBank(request, 'CCDAK');
  const d = await createDomain(request, 'Kafka', [ccdak.id], 'kafka');
  await openDomain(page, d.name);

  const lab = study(page).getByRole('link', { name: 'Kafka Lab', exact: true });
  expect(prepOf(await lab.getAttribute('href'))).toBeNull();
  await lab.click();
  await expect(page).toHaveURL((url) => url.pathname === '/lab/kafka' && !url.searchParams.has('prep'));
  await page.getByRole('link', { name: 'Open The log, not a queue' }).click();
  await page.getByRole('button', { name: 'Continue to Predict' }).click();
  await page.getByRole('radio').first().check();
  await page.getByRole('button', { name: 'Commit prediction' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Manipulate' })).toBeVisible();

  expect((await attemptUids(request, { learning_domain_id: d.id })).filter((u) => u.startsWith(`kb:d${d.id}:`))).not.toHaveLength(0);
  expect((await attemptUids(request, { subject_id: ccdak.id })).filter((u) => u.startsWith('kb:'))).toEqual([]);
});

test("a single-preparation Domain offers that preparation's next action on Domain Home", async ({ page, request }) => {
  const adf = await createSkillWithPack(request, 'ADF', 'adf');
  const d = await createDomain(request, 'Azure', [adf.id]);
  const { roadmapId } = await createSheetRoadmap(request, adf.id, 'Azure');
  const topic = await firstTopic(request, adf.id, roadmapId);
  await openDomain(page, d.name);

  const action = step(page, adf.name).getByRole('link', { name: `Start: ${topic.title}` });
  await expect(action).toBeVisible();
  await action.click();
  await expect(page).toHaveURL((url) => url.pathname === `/roadmaps/${roadmapId}/topics/${topic.id}`
    && url.searchParams.get('prep') === String(adf.id));
  await expect(page.getByRole('heading', { name: topic.title, level: 1 })).toBeVisible();
});

/** A roadmap imported in one context, started there, with these topic statuses (an import may carry progress). */
async function importRoadmap(
  request: APIRequestContext, scope: { subject_id: number } | { learning_domain_id: number }, stem: string, statuses: string[],
): Promise<number> {
  const res = await request.post('/api/v1/roadmaps/import/confirm', {
    data: { title: `${stem} ${tag()}`, ...scope, topics: statuses.map((status, i) => ({ title: `${stem} topic ${i + 1}`, phase_name: 'Phase 1', status })) },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).roadmap_id;
}

/** A roadmap created with no topics; with a scope it is started there, without one it is linked to no context. */
async function emptyRoadmap(request: APIRequestContext, stem: string, scope: { subject_id: number } | Record<string, never> = {}): Promise<number> {
  const res = await request.post('/api/v1/roadmaps', { data: { title: `${stem} ${tag()}`, ...scope } });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).id;
}

test("a roadmap linked to no context is never the Domain's own; each step shows its own roadmap's progress", async ({ page, request }) => {
  const platform = await skill(request, 'Platform');
  const kafka = await skill(request, 'Kafka');
  const d = await createDomain(request, 'Streaming', [platform.id, kafka.id]);
  await importRoadmap(request, { subject_id: platform.id }, 'Platform', ['completed', 'in_progress', 'not_started']);
  await importRoadmap(request, { subject_id: kafka.id }, 'Kafka', ['completed', 'completed', 'not_started', 'not_started']);
  await emptyRoadmap(request, 'Loose definition');
  await openDomain(page, d.name);

  // The loose roadmap is listed for every scope, but it is no one's: no Domain step.
  await expect(path(page).getByRole('article')).toHaveCount(2);
  await expect(path(page).getByText("The Domain's own roadmap")).toHaveCount(0);
  await expect(step(page, d.name)).toHaveCount(0);
  // Each skill shows its own roadmap's count, worded "completed"; never a total across them.
  await expect(step(page, platform.name).getByText('1 of 3 topics completed', { exact: true })).toBeVisible();
  await expect(step(page, kafka.name).getByText('2 of 4 topics completed', { exact: true })).toBeVisible();
  await expect(path(page).getByText(/topics demonstrated|3 of 7/)).toHaveCount(0);

  // A roadmap made in the Domain is its own step, with its own count.
  await importRoadmap(request, { learning_domain_id: d.id }, 'Domain path', ['completed', 'not_started']);
  await page.reload();
  await expect(step(page, d.name)).toBeVisible();
  await expect(step(page, d.name).getByText("The Domain's own roadmap")).toBeVisible();
  await expect(step(page, d.name).getByText('1 of 2 topics completed', { exact: true })).toBeVisible();
  await expect(step(page, platform.name).getByText('1 of 3 topics completed', { exact: true })).toBeVisible();
  await expect(step(page, kafka.name).getByText('2 of 4 topics completed', { exact: true })).toBeVisible();
  // Still no total once the Domain has a roadmap of its own (I1/I2 review M5): 1+1+2 of 2+3+4, nowhere.
  await expect(path(page).getByText(/topics demonstrated|3 of 7|4 of 9/)).toHaveCount(0);
  await expect(page.getByRole('main').getByText(/\d+%/)).toHaveCount(0);
});

test('a started roadmap with no topics reads "No topics yet"; a roadmap whose detail fails to load never shows zero or "No topics yet"', async ({ page, request }) => {
  const empty = await skill(request, 'Empty');
  const unread = await skill(request, 'Unread');
  const unreadEmpty = await skill(request, 'Unread empty');
  const d = await createDomain(request, 'Edge cases', [empty.id, unread.id, unreadEmpty.id]);
  await emptyRoadmap(request, 'Empty', { subject_id: empty.id });
  const unreadId = await importRoadmap(request, { subject_id: unread.id }, 'Unread', ['completed', 'not_started']);
  const unreadEmptyId = await emptyRoadmap(request, 'Unread empty', { subject_id: unreadEmpty.id });
  // Only these two roadmaps' detail reads fail; their summaries (the list) still load.
  const failing = new Set([`/api/v1/roadmaps/${unreadId}`, `/api/v1/roadmaps/${unreadEmptyId}`]);
  await page.route((url) => failing.has(url.pathname), (route) => route.fulfill({ status: 500, body: 'test failure' }));
  await openDomain(page, d.name);
  const couldNot = "Couldn't read its roadmap, so its next step isn't shown.";

  await expect(step(page, empty.name).getByText('No topics yet', { exact: true })).toBeVisible();
  await expect(step(page, empty.name).getByText(/topics completed|Every topic/)).toHaveCount(0);

  await expect(step(page, unread.name).getByText(couldNot)).toBeVisible();
  await expect(step(page, unread.name).getByText('1 of 2 topics completed', { exact: true })).toBeVisible();
  await expect(step(page, unread.name).getByText('No topics yet')).toHaveCount(0);

  await expect(step(page, unreadEmpty.name).getByText(couldNot)).toBeVisible();
  await expect(step(page, unreadEmpty.name).getByText(/No topics yet|topics completed/)).toHaveCount(0);
});

test("Domain settings opens the Domains screen scrolled to and focused on this Domain's panel", async ({ page, request }) => {
  await createDomain(request, 'First');
  await createDomain(request, 'Second');
  const third = await createDomain(request, 'Third', [(await skill(request, 'Third skill')).id]);
  await openDomain(page, third.name);
  await page.getByRole('link', { name: 'Domain settings' }).click();
  await expect(page).toHaveURL(new RegExp(`/domains#domain-${third.id}$`));
  const panel = page.locator(`#domain-${third.id}`);
  await expect(panel).toBeFocused();
  await expect(panel).toBeInViewport();
});

test('recording a pass moves You are here to the next certification; correcting it puts the marker back', async ({ page, request }) => {
  const associate = await certificationWithBank(request, 'Associate');
  const professional = await certificationWithBank(request, 'Professional');
  const d = await createDomain(request, 'Databricks', [associate.id, professional.id]);
  await openDomain(page, d.name);
  const here = (name: string) => step(page, name).getByText('You are here', { exact: true });
  await expect(here(associate.name)).toBeVisible();
  await expect(here(professional.name)).toHaveCount(0);

  await step(page, associate.name).getByRole('button', { name: 'Record a sitting' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Date sat').fill('2026-01-15');
  await dialog.getByRole('radio', { name: 'Passed', exact: true }).check();
  await dialog.getByRole('button', { name: 'Save sitting' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(here(professional.name)).toBeVisible();
  await expect(here(associate.name)).toHaveCount(0);
  let sittings = await (await request.get(`/api/v1/subjects/${associate.id}/sittings`)).json();
  expect(sittings.map((s: { result: string; effective: boolean }) => [s.result, s.effective])).toEqual([['passed', true]]);

  await step(page, associate.name).getByRole('button', { name: /^Correct this entry/ }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Not passed', exact: true }).check();
  await dialog.getByRole('button', { name: 'Save sitting' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(here(associate.name)).toBeVisible();
  await expect(here(professional.name)).toHaveCount(0);
  sittings = await (await request.get(`/api/v1/subjects/${associate.id}/sittings`)).json();
  const flags = sittings.map((s: { result: string; effective: boolean }) => [s.result, s.effective]);
  expect(flags.sort()).toEqual([['failed', true], ['passed', false]]);
});

test('Back and Forward walk Domain Home → step action → back, and refresh keeps Domain Home', async ({ page, request }) => {
  const adf = await createSkillWithPack(request, 'ADF', 'adf');
  const ccdak = await certificationWithBank(request, 'CCDAK');
  const d = await createDomain(request, 'Mixed', [adf.id, ccdak.id]);
  const { roadmapId } = await createSheetRoadmap(request, adf.id, 'Mixed');
  const topic = await firstTopic(request, adf.id, roadmapId);
  await openDomain(page, d.name);
  const domainHome = page.getByRole('heading', { name: d.name, level: 1 });
  const topicPage = (url: URL) => url.pathname === `/roadmaps/${roadmapId}/topics/${topic.id}` && url.searchParams.get('prep') === String(adf.id);

  await step(page, adf.name).getByRole('link', { name: `Start: ${topic.title}` }).click();
  await expect(page).toHaveURL(topicPage);
  await expect(page.getByRole('heading', { name: topic.title, level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.search === '');
  await expect(domainHome).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(topicPage);
  await expect(page.getByRole('heading', { name: topic.title, level: 1 })).toBeVisible();
  await page.goBack();
  await expect(domainHome).toBeVisible();
  await page.reload();
  await expect(domainHome).toBeVisible();
  await expect(path(page)).toBeVisible();
  expect(await stored(page)).toBe(`d:${d.id}`);
});

test('an empty Domain shows the set-up checklist', async ({ page, request }) => {
  const d = await createDomain(request, 'Agile');
  await openDomain(page, d.name);
  await expect(path(page).getByText('No preparation here is active yet. To start:')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Put a preparation in this Domain' })).toHaveAttribute('href', `/domains#domain-${d.id}`);
  await expect(page.getByRole('link', { name: 'Create a preparation' })).toBeVisible();
  // The checklist stands in place of the path: no step.
  await expect(path(page).getByRole('article')).toHaveCount(0);
});

/** A certification whose exam format is one minute long (the shortest the API accepts), with three questions. */
async function oneMinuteCertification(request: APIRequestContext, stem: string): Promise<CreatedPreparation> {
  const t = tag();
  const name = `${stem} ${t}`;
  const certification = `${stem} Certification ${t}`;
  const created = await request.post('/api/v1/subjects', {
    data: { name, kind: 'certification', certification, pass_mark: 85, exam_question_count: 3, exam_minutes: 1 },
  });
  expect(created.status(), await created.text()).toBe(201);
  const prep = { id: (await created.json()).id as number, name, certification };
  for (let i = 0; i < 3; i += 1) await createQuestion(request, prep, `${stem} timed question ${i} ${t}`);
  return prep;
}

/** A one-minute mock started through the API, with one answer saved on the server. */
async function startTimedMock(request: APIRequestContext, prep: CreatedPreparation): Promise<number> {
  const created = await request.post('/api/v1/exams', {
    data: {
      subject_id: prep.id, session_kind: 'mock', exam_mode: 'timed', total_questions: 3, time_allowed_minutes: 1,
      passing_percentage: 85, randomize_questions: false,
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const id = (await created.json()).id as number;
  const detail = await (await request.get(`/api/v1/exams/${id}`)).json();
  const q = detail.questions[0] as { id: number; options: { id: number; option_text: string }[] };
  const saved = await request.post(`/api/v1/exams/${id}/answer`, {
    data: { question_id: q.id, selected_option_ids: [q.options.find((o) => o.option_text === 'Right')!.id] },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  return id;
}

const examStatus = async (request: APIRequestContext, id: number) => (await (await request.get(`/api/v1/exams/${id}`)).json()).status as string;
const runnerPanel = (page: Page) => page.getByRole('heading', { name: 'Time ran out on this paper', level: 1 });
const SAVED_LINE = 'Time ran out. Opening it asks before it submits the 1 answer already saved on the server, and it counts as a mock.';

test.describe('time running out (D20, D22)', () => {
  test('a mock that runs out while Domain Home is open asks before it is submitted', async ({ page, request }) => {
    const prep = await oneMinuteCertification(request, 'Timed');
    const d = await createDomain(request, 'Timed Domain', [prep.id]);
    const sid = await startTimedMock(request, prep);
    await page.clock.install();
    await openDomain(page, d.name);
    const card = step(page, prep.name);
    await expect(card.getByRole('link', { name: 'Finish your mock' })).toBeVisible();

    await page.clock.fastForward('02:00');
    const submit = card.getByRole('link', { name: 'Submit your timed-out mock' });
    await expect(submit).toBeVisible();
    await expect(card.getByText(SAVED_LINE)).toBeVisible();
    await submit.click();
    await expect(runnerPanel(page)).toBeVisible();
    expect(await examStatus(request, sid)).toBe('in_progress');
    await page.getByRole('button', { name: 'Submit saved answers' }).click();
    await expect(page.getByRole('dialog', { name: 'Time is up' })).toBeVisible();
    expect(await examStatus(request, sid)).toBe('completed');
  });

  test("a paper whose time runs out between the click and the runner's load is not submitted without asking", async ({ page, request }) => {
    const prep = await oneMinuteCertification(request, 'Between');
    const d = await createDomain(request, 'Between Domain', [prep.id]);
    const sid = await startTimedMock(request, prep);
    await page.clock.install();
    await openDomain(page, d.name);

    // The first read is the click's own check of the time left; the second is the runner's load, held.
    let reads = 0;
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`**/api/v1/exams/${sid}`, async (route) => {
      if (route.request().method() === 'GET') {
        reads += 1;
        if (reads === 2) await held;
      }
      await route.continue();
    });
    await step(page, prep.name).getByRole('link', { name: 'Finish your mock' }).click();
    await expect.poll(() => reads).toBe(2);
    await page.clock.fastForward('02:00');
    release();
    await expect(runnerPanel(page)).toBeVisible();
    await page.getByRole('link', { name: 'Not now' }).click();
    await expect(page.getByRole('heading', { name: d.name, level: 1 })).toBeVisible();
    await expect(step(page, prep.name).getByRole('link', { name: 'Submit your timed-out mock' })).toBeVisible();
    expect(await examStatus(request, sid)).toBe('in_progress');
  });

  test("a paper the server has called time on asks first even when the browser's clock shows time left", async ({ page, request }) => {
    test.slow();
    const prep = await oneMinuteCertification(request, 'Server');
    const d = await createDomain(request, 'Server Domain', [prep.id]);
    await page.clock.install({ time: new Date(Date.now() - 10 * 60_000) });
    const sid = await startTimedMock(request, prep);
    await expect.poll(async () => {
      const listed = await (await request.get(`/api/v1/subjects/${prep.id}/sessions/unfinished`)).json();
      return (listed as { session_id: number; time_up: boolean }[]).find((s) => s.session_id === sid)?.time_up;
    }, { timeout: 120_000, intervals: [5_000] }).toBe(true);

    await openDomain(page, d.name);
    const submit = step(page, prep.name).getByRole('link', { name: 'Submit your timed-out mock' });
    await expect(submit).toBeVisible();
    await submit.click();
    await expect(runnerPanel(page)).toBeVisible();
    await expect(page.getByRole('radio')).toHaveCount(0);
    expect(await examStatus(request, sid)).toBe('in_progress');
    await page.getByRole('button', { name: 'Submit saved answers' }).click();
    await expect(page.getByRole('dialog', { name: 'Time is up' })).toBeVisible();
    expect(await examStatus(request, sid)).toBe('completed');
  });
});

test('a paper that names no preparation opens as no one\'s and stays no one\'s', async ({ page, request }) => {
  const name = `General cert ${tag()}`;
  const created = await request.post('/api/v1/subjects', {
    data: { name, kind: 'certification', certification: 'General', pass_mark: 85, exam_question_count: 3, exam_minutes: 30 },
  });
  expect(created.status(), await created.text()).toBe(201);
  const general = { id: (await created.json()).id as number, name, certification: 'General' };
  await createQuestion(request, general, `General question ${tag()}`);
  const d = await createDomain(request, 'General Domain', [general.id]);
  // A certification-only start, as older callers made: the paper names no preparation.
  const drill = await request.post('/api/v1/exams', {
    data: { certification: 'General', exam_mode: 'practice', session_kind: 'drill', total_questions: 1, passing_percentage: 70, randomize_questions: false },
  });
  expect(drill.status(), await drill.text()).toBe(201);
  const sid = (await drill.json()).id as number;
  expect((await (await request.get(`/api/v1/exams/${sid}`)).json()).subject_id).toBeNull();

  await openDomain(page, d.name);
  expect(await stored(page)).toBe(`d:${d.id}`);
  await expect(pickUp(page).getByText(/^Ownership unclear · since /)).toHaveCount(1);
  await expect(pickUp(page)).toContainText(`This paper names no preparation. It may be ${general.name}'s.`);
  await pickUp(page).getByRole('button', { name: 'Open…' }).click();
  await page.getByRole('dialog', { name: 'Whose paper is this?' }).getByRole('button', { name: 'Open it' }).click();
  await expect(page).toHaveURL((url) => url.pathname === `/exam/${sid}` && !url.searchParams.has('prep'));

  await expect(page.getByRole('radio', { name: 'Right' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Which preparation?' })).toHaveCount(0);
  await expect(page.getByText(/^This page is for /)).toHaveCount(0);
  await expect(page.getByText(general.name)).toHaveCount(0);
  expect(await stored(page)).toBe(`d:${d.id}`);
  await page.getByRole('radio', { name: 'Right' }).check();
  await waitForApiIdle(page);
  await expect(page.getByText(/^That answer was not saved/)).toHaveCount(0);
  // A practice paper: the answer is checked first, then the last question offers Finish.
  await page.getByRole('button', { name: 'Check answer' }).click();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, submit' }).click();

  await expect(page).toHaveURL((url) => url.pathname === `/exam-review/${sid}` && !url.searchParams.has('prep'));
  await expect(page.getByText('This practice review belongs to no preparation.')).toBeVisible();
  const after = await (await request.get(`/api/v1/exams/${sid}`)).json();
  expect(after.subject_id).toBeNull();
  expect(after.answered_questions).toBe(1);
  expect(await stored(page)).toBe(`d:${d.id}`);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: d.name, level: 1 })).toBeVisible();
  expect(await stored(page)).toBe(`d:${d.id}`);
});

test("Proven names each item's owner, and its link opens under that owner", async ({ page, request }) => {
  const adf = await skill(request, 'ADF');
  const d = await createDomain(request, 'Azure', [adf.id], 'adf');
  await demonstratedLabRow(request, adf.id);
  await demonstratedLabRow(request, d.id, { domain: true });
  await openDomain(page, d.name);

  const proven = page.getByRole('region', { name: 'Proven' });
  const itemOf = (owner: string): Locator => proven.getByRole('listitem')
    .filter({ hasText: new RegExp(`demonstrated\\s*${owner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} ·`) });
  await expect(itemOf(adf.name)).toHaveCount(1);
  await expect(itemOf(d.name)).toHaveCount(1);
  const mine = itemOf(adf.name).getByRole('link');
  const domains = itemOf(d.name).getByRole('link');
  expect(prepOf(await mine.getAttribute('href'))).toBe(String(adf.id));
  expect(prepOf(await domains.getAttribute('href'))).toBeNull();

  await mine.click();
  await expect(page).toHaveURL((url) => url.searchParams.get('prep') === String(adf.id));
  await expect(page.getByRole('button', { name: `Working in: ${d.name}. Change where you work` })).toBeVisible();
});
