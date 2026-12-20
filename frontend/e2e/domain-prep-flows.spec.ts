// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { type APIRequestContext, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { completedMockWithMisses, createCertification, createDomain, createQuestion, createSkillWithPack, openIn, pickContext, tag, waitForApiIdle } from './helpers';

// Every test here makes a world of its own.
test.use({ freshDatabase: 'test' });

/**
 * Review finding N2 (Domain navigation, Phase 1): three ways a preparation inside a Domain was lost
 * one step before the links of `domain-prep-links.spec.ts` -- through a mock or drill and its
 * review page, through the header's Search, and through Home's "See the evidence". The next page
 * opened was then the Domain's, and work done there was recorded under it. The same for pages that
 * need no preparation at all (Settings, System Design, Recordings...), whose sidebar comes next, and
 * for a notification that names a mock.
 *
 * Each flow runs twice: for a preparation in a Domain, whose address must keep `?prep=<id>` all
 * the way, and for a standalone one, whose addresses must stay as they always were.
 */

type Prep = { id: number; name: string };
type Where = { prep: Prep; domain: Prep | null };

/** The address is `path`, naming the preparation inside a Domain and nothing standalone. Soft, so a
 *  lost preparation also shows where the flow then leads. */
const at = async (page: Page, path: string | RegExp, w: Where) => {
  await expect.soft(page).toHaveURL((url) => {
    const here = typeof path === 'string' ? url.pathname === path : path.test(url.pathname);
    return here && url.searchParams.get('prep') === (w.domain ? String(w.prep.id) : null);
  });
  // Settled, so the next click goes where it is aimed (see pickContext).
  await waitForApiIdle(page);
};

/** Opens `path` in the preparation, as `openIn` does. */
async function start(page: Page, w: Where, path: string) {
  await page.goto('/');
  await openIn(page, (w.domain ?? w.prep).name, w.domain ? `${path}${path.includes('?') ? '&' : '?'}prep=${w.prep.id}` : path);
}

/** A roadmap with one topic, started by the preparation, and by its Domain when it has one. */
async function startedRoadmap(request: APIRequestContext, w: Where, title: string) {
  const roadmap = await (await request.post('/api/v1/roadmaps', { data: { title: `Flows ${title}`, subject_id: w.prep.id } })).json();
  const phase = await (await request.post(`/api/v1/roadmaps/${roadmap.id}/phases`, { data: { name: 'Basics' } })).json();
  const topic = await (await request.post(`/api/v1/roadmaps/${roadmap.id}/topics`, {
    data: { phase_id: phase.id, title, success_criteria: 'Explain it.' },
  })).json();
  if (w.domain) {
    const params = { learning_domain_id: w.domain.id };
    expect((await request.post(`/api/v1/roadmaps/${roadmap.id}/associations`, { params })).status()).toBe(201);
    expect((await request.post(`/api/v1/roadmaps/${roadmap.id}/enrolments`, { params })).status()).toBe(200);
  }
  return { rid: roadmap.id as number, tid: topic.id as number };
}

/** Answers every question of the sitting on screen and submits it; ends on its review page. */
async function sitAndSubmit(page: Page, questions: number, kind: 'mock' | 'drill') {
  for (let i = 1; i <= questions; i += 1) {
    await expect(page.getByText(new RegExp(`Question ${i} of ${questions}`))).toBeVisible();
    await page.getByRole('radio', { name: i === 1 ? 'Wrong' : 'Right' }).check();
    if (kind === 'drill') await page.getByRole('button', { name: 'Check answer' }).click();
    await page.getByRole('button', { name: i < questions ? 'Next' : 'Finish', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Yes, submit' }).click();
  await expect(page.getByText(`${questions - 1} of ${questions} correct`)).toBeVisible();
}

const sidebar = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });

for (const inside of [true, false]) {
  const where = inside ? 'in a Domain' : 'standalone';

  async function certification(request: APIRequestContext): Promise<Where> {
    const prep = await createCertification(request, 'Flow Cert');
    for (let i = 0; i < 3; i += 1) await createQuestion(request, prep, `Flow question ${i} ${tag()}`);
    return { prep, domain: inside ? await createDomain(request, 'Flow Domain', [prep.id], 'adf') : null };
  }

  test(`${where}: a mock's review page and the sidebar from it stay with its preparation`, async ({ page, request }) => {
    test.setTimeout(120_000);
    const w = await certification(request);
    const { rid } = await startedRoadmap(request, w, 'Scrum events');
    await start(page, w, '/exam-setup');
    await page.getByRole('button', { name: 'Start mock' }).click();
    await at(page, /^\/exam\/\d+$/, w);
    await sitAndSubmit(page, 3, 'mock');
    await at(page, /^\/exam-review\/\d+$/, w);
    const review = page.url();

    // The review page is the preparation's again after a reload.
    await page.reload();
    await expect(page.getByText('2 of 3 correct')).toBeVisible();
    await at(page, /^\/exam-review\/\d+$/, w);

    await sidebar(page, 'Roadmaps').click();
    await at(page, '/roadmaps', w);
    await page.goto(review);
    await sidebar(page, 'Study Library').click();
    await at(page, '/learn', w);
    await expect.soft(page.getByRole('main').getByText(w.prep.name, { exact: false }).first()).toBeVisible();

    // What is done next is the preparation's: a topic moved to "In progress" from here.
    await page.goto(review);
    await sidebar(page, 'Roadmaps').click();
    await page.getByRole('link', { name: 'Flows Scrum events', exact: true }).first().click();
    await page.getByRole('link', { name: 'Scrum events', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Scrum events', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'In progress', exact: true }).click();
    await expect(page.getByRole('button', { name: 'In progress', exact: true })).toBeDisabled();
    const status = async (params: Record<string, number>) => {
      const detail = await (await request.get(`/api/v1/roadmaps/${rid}`, { params })).json();
      return detail.phases[0].topics[0].status as string;
    };
    const owners = async () => ({ preparation: await status({ subject_id: w.prep.id }), domain: w.domain ? await status({ learning_domain_id: w.domain.id }) : null });
    await expect.poll(owners).toEqual({ preparation: 'in_progress', domain: w.domain ? 'not_started' : null });
  });

  test(`${where}: a drill keeps its preparation, and so does reopening a mock from the setup page`, async ({ page, request }) => {
    test.setTimeout(120_000);
    const w = await certification(request);
    await start(page, w, '/practice?tab=custom');
    await page.getByRole('button', { name: 'Start set' }).click();
    await at(page, /^\/exam\/\d+$/, w);
    await sitAndSubmit(page, 3, 'drill');
    await at(page, /^\/exam-review\/\d+$/, w);
    await sidebar(page, 'Study Library').click();
    await at(page, '/learn', w);

    // An open mock is resumed, and a finished one reopened, as the same preparation's.
    const made = await request.post('/api/v1/exams', { data: { subject_id: w.prep.id, session_kind: 'mock', exam_mode: 'timed', total_questions: 3, time_allowed_minutes: 30 } });
    expect(made.status(), await made.text()).toBeLessThan(300);
    await start(page, w, '/exam-setup');
    await page.getByRole('button', { name: /^Resume/ }).click();
    await at(page, /^\/exam\/\d+$/, w);
    await sitAndSubmit(page, 3, 'mock');
    await start(page, w, '/exam-setup');
    await page.getByRole('table', { name: 'Previous mocks' }).getByRole('link').first().click();
    await at(page, /^\/exam-review\/\d+$/, w);
  });

  test(`${where}: Search, and the topic and guide it finds, stay with the preparation`, async ({ page, request }) => {
    const prep = await createSkillWithPack(request, 'Flow Skill', 'adf');
    const w: Where = { prep, domain: inside ? await createDomain(request, 'Flow Search', [prep.id], 'adf') : null };
    const token = `flow${tag()}`;
    const { rid, tid } = await startedRoadmap(request, w, `Topic on ${token}`);
    const section = await request.post(`/api/v1/roadmaps/${rid}/topics/${tid}/guide/sections`, { data: { title: 'Why it matters', body: `About ${token}.` } });
    expect(section.status(), await section.text()).toBe(201);

    await start(page, w, '/');
    await page.getByRole('banner').getByRole('link', { name: 'Search', exact: true }).click();
    await at(page, '/search', w);
    await page.getByRole('searchbox', { name: 'Search' }).fill(token);
    await page.getByRole('link', { name: `Open topic Topic on ${token}` }).click();
    await at(page, `/roadmaps/${rid}/topics/${tid}`, w);
    await page.goBack();
    await page.getByRole('link', { name: `Open the study guide for Topic on ${token}` }).click();
    await at(page, `/roadmaps/${rid}/topics/${tid}/guide`, w);

    // The "/" shortcut is the same way in -- from the guide, not from Search, where it is off.
    await expect(page.getByRole('heading', { name: `Topic on ${token}`, level: 1 })).toBeVisible();
    await page.keyboard.press('/');
    await at(page, '/search', w);
  });

  test(`${where}: "See the evidence" opens the preparation's own evidence`, async ({ page, request }) => {
    const prep = await createSkillWithPack(request, 'Flow Evidence', 'adf');
    const w: Where = { prep, domain: inside ? await createDomain(request, 'Flow Proof', [prep.id], 'adf') : null };
    const uid = `ab:${prep.id}:watermark:r1:predict`;
    expect((await request.post('/api/v1/learning/attempts', { data: {
      attempt_uid: uid, challenge_id: 'adf.lab.watermark.predict', concept_id: 'adf.lab.watermark',
      scenario_fingerprint: 'adf-lab=watermark;run=1;model=semiconductor-v1', mode: 'guided', hint_count: 0, subject_id: prep.id,
    } })).status()).toBe(201);
    for (const data of [{ prediction: 'missing' }, { manipulation: { retries: { from: 0, to: 1 } }, observed: { source: 'simulation' }, completed: true, correct: true }]) {
      expect((await request.patch(`/api/v1/learning/attempts/${encodeURIComponent(uid)}`, { params: { subject_id: prep.id }, data })).status()).toBe(200);
    }

    await start(page, w, '/');
    await page.getByRole('link', { name: 'See the evidence' }).click();
    await at(page, '/evidence', w);
    await expect(page.getByRole('region', { name: prep.name }).getByRole('heading', { level: 3, name: 'Watermark & Transient Failure · Predict · run 1' })).toBeVisible();
  });

  // The learner's audit rule (2026-12-12): these pages write nothing of the preparation's, but they
  // open without asking and show the sidebar, so the next page follows whatever address they have.
  // Phase 2, Task 4: the overview page, Evidence and Workspace keep the preparation, and what is
  // done after them is the preparation's, read back through the API.
  test(`${where}: the overview, Evidence and Workspace keep the preparation, and the work after them is its own`, async ({ page, request }) => {
    test.setTimeout(150_000);
    const w = await certification(request);
    const { rid } = await startedRoadmap(request, w, 'Overview topic');
    await start(page, w, '/');
    await page.getByRole('link', { name: 'Open preparation' }).first().click();
    await at(page, `/subjects/${w.prep.id}`, w);
    await expect(page.getByRole('heading', { name: w.prep.name, level: 1 })).toBeVisible();
    await sidebar(page, 'Roadmaps').click();
    await at(page, '/roadmaps', w);
    await page.getByRole('link', { name: 'Flows Overview topic', exact: true }).first().click();
    await page.getByRole('link', { name: 'Overview topic', exact: true }).first().click();
    await page.getByRole('button', { name: 'In progress', exact: true }).click();
    const status = async (params: Record<string, number>) =>
      (await (await request.get(`/api/v1/roadmaps/${rid}`, { params })).json()).phases[0].topics[0].status as string;
    await expect.poll(async () => ({
      preparation: await status({ subject_id: w.prep.id }),
      domain: w.domain ? await status({ learning_domain_id: w.domain.id }) : null,
    })).toEqual({ preparation: 'in_progress', domain: w.domain ? 'not_started' : null });

    // A lab attempt of the preparation's own, then Workspace ↔ Evidence.
    const uid = `ab:${w.prep.id}:watermark:r1:predict`;
    expect((await request.post('/api/v1/learning/attempts', { data: {
      attempt_uid: uid, challenge_id: 'adf.lab.watermark.predict', concept_id: 'adf.lab.watermark',
      scenario_fingerprint: 'adf-lab=watermark;run=1;model=semiconductor-v1', mode: 'guided', hint_count: 0, subject_id: w.prep.id,
    } })).status()).toBe(201);
    for (const data of [{ prediction: 'missing' }, { manipulation: { retries: { from: 0, to: 1 } }, observed: { source: 'simulation' }, completed: true, correct: true }]) {
      expect((await request.patch(`/api/v1/learning/attempts/${encodeURIComponent(uid)}`, { params: { subject_id: w.prep.id }, data })).status()).toBe(200);
    }
    const run = 'Watermark & Transient Failure · Predict · run 1';
    await start(page, w, '/workspace');
    await page.getByRole('link', { name: 'See your evidence' }).click();
    await at(page, '/evidence', w);
    await expect(page.getByRole('region', { name: w.prep.name }).getByRole('heading', { level: 3, name: run })).toBeVisible();
    await page.getByRole('link', { name: 'Open your workspace' }).click();
    await at(page, '/workspace', w);
    await expect(page.getByRole('region', { name: w.prep.name }).getByRole('heading', { level: 3, name: 'Watermark & Transient Failure', exact: true })).toBeVisible();
  });

  test(`${where}: pages that need no preparation keep it, and so does the sidebar after them`, async ({ page, request }) => {
    test.setTimeout(180_000);
    const w = await certification(request);
    const { rid } = await startedRoadmap(request, w, 'Scrum events');
    const header = (name: string | RegExp) => page.getByRole('banner').getByRole('link', { name });
    const main = (name: string | RegExp) => page.getByRole('main').getByRole('link', { name });
    const stops: { from: string; steps: [() => ReturnType<typeof header>, string | RegExp][] }[] = [
      { from: '/practice', steps: [[() => header('Settings'), '/settings'], [() => main('Open AI providers'), '/settings/ai'], [() => main('← Back to Settings'), '/settings']] },
      { from: '/practice', steps: [[() => header(/^Profile/), '/profile']] },
      { from: '/practice', steps: [[() => header(/^Alerts/), '/notifications']] },
      { from: '/practice', steps: [[() => main('Start System Design'), '/system-design']] },
      { from: '/practice', steps: [[() => main('Start Design Review'), '/design-reviews']] },
      { from: '/practice', steps: [[() => main('Explore Chart Sandbox'), '/chart-sandbox']] },
      { from: '/interview-practice', steps: [[() => main('Recordings'), '/recordings']] },
    ];
    for (const { from, steps } of stops) {
      await start(page, w, from);
      for (const [link, path] of steps) {
        await link().first().click();
        await at(page, path, w);
      }
      await sidebar(page, 'Roadmaps').click();
      await at(page, '/roadmaps', w);
    }

    // From Settings to a topic: the work is the preparation's.
    await start(page, w, '/practice');
    await header('Settings').click();
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await sidebar(page, 'Roadmaps').click();
    await page.getByRole('link', { name: 'Flows Scrum events', exact: true }).first().click();
    await page.getByRole('link', { name: 'Scrum events', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Scrum events', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'In progress', exact: true }).click();
    const status = async (params: Record<string, number>) =>
      (await (await request.get(`/api/v1/roadmaps/${rid}`, { params })).json()).phases[0].topics[0].status as string;
    await expect.poll(async () => ({
      preparation: await status({ subject_id: w.prep.id }),
      domain: w.domain ? await status({ learning_domain_id: w.domain.id }) : null,
    })).toEqual({ preparation: 'in_progress', domain: w.domain ? 'not_started' : null });
  });

  test(`${where}: a notification's "Review the mock" opens the review in its own preparation`, async ({ page, request }) => {
    const prep = await createCertification(request, 'Flow Alert');
    await completedMockWithMisses(request, prep, 3);
    const w: Where = { prep, domain: inside ? await createDomain(request, 'Flow Alerts', [prep.id], 'adf') : null };
    // From the Domain with nothing open: the notification names the preparation itself.
    await page.goto('/');
    await pickContext(page, (w.domain ?? w.prep).name);
    await page.getByRole('banner').getByRole('link', { name: /^Alerts/ }).click();
    const alert = page.getByRole('region', { name: 'Notifications' }).getByRole('listitem').filter({ hasText: prep.name });
    await alert.getByRole('link', { name: 'Review the mock' }).click();
    await at(page, /^\/exam-review\/\d+$/, w);
    await sidebar(page, 'Study Library').click();
    await at(page, '/learn', w);
  });
}

test('with only the Domain chosen, Search stays the Domain\'s and adds no preparation', async ({ page, request }) => {
  const prep = await createSkillWithPack(request, 'Flow Member', 'adf');
  const domain = await createDomain(request, 'Flow Plain', [prep.id], 'adf');
  await page.goto('/');
  await pickContext(page, domain.name);
  await page.getByRole('banner').getByRole('link', { name: 'Search', exact: true }).click();
  await expect(page).toHaveURL(/\/search$/);
});

// Phase 2, Task 2: a page about one record is shown only under its own preparation, whatever the
// address says; and the work after it is that preparation's, read back through the API.
test.describe('a mock review or overview reached by a stale or foreign address', () => {
  /** T (a certification with a finished mock) and A in Domain D; C in Domain E; a roadmap T and D started. */
  async function world(request: APIRequestContext) {
    const t = await createCertification(request, 'Owned T');
    await completedMockWithMisses(request, t, 3);
    const a = await createCertification(request, 'Owned A');
    const d = await createDomain(request, 'Owned D', [t.id, a.id], 'adf');
    const history = await (await request.get(`/api/v1/subjects/${t.id}/mocks`)).json() as { session_id: number }[];
    const { rid } = await startedRoadmap(request, { prep: t, domain: d }, 'Owned topic');
    return { t, a, d, sid: history[0].session_id, rid };
  }
  const header = (page: Page) => page.getByRole('button', { name: /^Working in:/ });
  const score = (page: Page) => page.getByText('0 of 3 correct');

  /** From where the test stands, Roadmaps → the topic → In progress; then whose status moved. */
  async function workAfter(page: Page, request: APIRequestContext, w: { t: Prep; d: Prep; rid: number }) {
    await sidebar(page, 'Roadmaps').click();
    await page.getByRole('link', { name: 'Flows Owned topic', exact: true }).first().click();
    await page.getByRole('link', { name: 'Owned topic', exact: true }).first().click();
    await page.getByRole('button', { name: 'In progress', exact: true }).click();
    const status = async (params: Record<string, number>) =>
      (await (await request.get(`/api/v1/roadmaps/${w.rid}`, { params })).json()).phases[0].topics[0].status as string;
    await expect.poll(async () => ({ t: await status({ subject_id: w.t.id }), d: await status({ learning_domain_id: w.d.id }) }))
      .toEqual({ t: 'in_progress', d: 'not_started' });
  }

  test('with a prep that exists nowhere, the review says so and shows none of it', async ({ page, request }) => {
    const w = await world(request);
    await page.goto('/');
    await pickContext(page, w.d.name);
    await page.goto(`/exam-review/${w.sid}?prep=999999`);
    await expect(page.getByText(/no longer exists/).first()).toBeVisible();
    await expect(score(page)).toHaveCount(0);
  });

  test('with a valid but mismatched prep, the review names its owner, then opens there', async ({ page, request }) => {
    const w = await world(request);
    await page.goto('/');
    await pickContext(page, w.d.name);
    await page.goto(`/exam-review/${w.sid}?prep=${w.a.id}`);
    await expect(page.getByText(`This mock review belongs to ${w.t.name}.`)).toBeVisible();
    await expect(score(page)).toHaveCount(0);
    // A review not shown records nothing: all three misses are still unread (checkpoint 1).
    const unreviewed = async () => (await (await request.get(`/api/v1/exams/${w.sid}/unreviewed`)).json()).count as number;
    await waitForApiIdle(page);
    expect(await unreviewed()).toBe(3);
    await page.getByRole('button', { name: 'Open it there' }).click();
    await expect(page).toHaveURL(new RegExp(`/exam-review/${w.sid}\\?prep=${w.t.id}$`));
    await expect(score(page)).toBeVisible();
    // Read under its own preparation, the first miss on screen is.
    await expect.poll(unreviewed).toBe(2);
    await expect(header(page)).toHaveAccessibleName(new RegExp(`Working in: ${w.d.name}`));
    await expect(sidebar(page, 'Study Library')).toHaveAttribute('href', `/learn?prep=${w.t.id}`);
    await workAfter(page, request, w);
  });

  test("a review of another Domain's preparation prompts, and opens there only on the click", async ({ page, request }) => {
    const w = await world(request);
    const c = await createCertification(request, 'Owned Other');
    const e = await createDomain(request, 'Owned E', [c.id], 'adf');
    await page.goto('/');
    await pickContext(page, e.name);
    await page.goto('/practice?prep=' + c.id);
    await page.goto(`/exam-review/${w.sid}?prep=${w.t.id}`);
    await expect(page.getByText(`This page is for ${w.t.name}, in ${w.d.name}.`)).toBeVisible();
    await expect(score(page)).toHaveCount(0);
    await expect(header(page)).toHaveAccessibleName(new RegExp(`Working in: ${e.name}`));
    await page.getByRole('button', { name: `Open it in ${w.d.name}` }).click();
    await expect(header(page)).toHaveAccessibleName(new RegExp(`Working in: ${w.d.name}`));
    await expect(score(page)).toBeVisible();
    await expect(sidebar(page, 'Study Library')).toHaveAttribute('href', `/learn?prep=${w.t.id}`);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/practice\\?prep=${c.id}$`));
    await expect(header(page)).toHaveAccessibleName(new RegExp(`Working in: ${w.d.name}`));
  });

  test('an overview addressed without prep names its preparation, then opens there', async ({ page, request }) => {
    const w = await world(request);
    await page.goto('/');
    await pickContext(page, w.d.name);
    await page.goto(`/subjects/${w.t.id}`);
    await expect(page.getByText(`This overview belongs to ${w.t.name}.`)).toBeVisible();
    await page.getByRole('button', { name: 'Open it there' }).click();
    await expect(page).toHaveURL(new RegExp(`/subjects/${w.t.id}\\?prep=${w.t.id}$`));
    await expect(sidebar(page, 'Roadmaps')).toHaveAttribute('href', `/roadmaps?prep=${w.t.id}`);
    await workAfter(page, request, w);
  });
});

// Phase 2, Task 3 (F2): "Edit plan" from a notification edits the preparation's plan, never its Domain's.
test("a notification's Edit plan saves the preparation's plan, not the Domain's", async ({ page, request }) => {
  const t = await createCertification(request, 'Slipping T');
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  expect((await request.put(`/api/v1/subjects/${t.id}`, { data: { target_exam_date: tomorrow } })).status()).toBe(200);
  const d = await createDomain(request, 'Slipping D', [t.id], 'adf');
  const roadmap = await (await request.post('/api/v1/roadmaps', { data: { title: `Slipping plan ${tag()}`, subject_id: t.id } })).json();
  const phase = await (await request.post(`/api/v1/roadmaps/${roadmap.id}/phases`, { data: { name: 'Basics' } })).json();
  await request.post(`/api/v1/roadmaps/${roadmap.id}/topics`, { data: { phase_id: phase.id, title: 'Long topic', estimated_hours: 100 } });
  const dates = async (enrolment: number, params: Record<string, number>, weekly: number) => {
    const r = await request.put(`/api/v1/roadmaps/${roadmap.id}/enrolments/${enrolment}/plan-dates`, {
      params, data: { start_date: today, weekly_hours_budget: weekly },
    });
    expect(r.status(), await r.text()).toBe(200);
  };
  await dates(roadmap.enrolment_id, { subject_id: t.id }, 1);
  const domainParams = { learning_domain_id: d.id };
  expect((await request.post(`/api/v1/roadmaps/${roadmap.id}/associations`, { params: domainParams })).status()).toBe(201);
  const enrolled = await request.post(`/api/v1/roadmaps/${roadmap.id}/enrolments`, { params: domainParams });
  expect(enrolled.status(), await enrolled.text()).toBe(200);
  await dates((await enrolled.json()).id, domainParams, 3);
  const budget = async (params: Record<string, number>) =>
    (await (await request.get(`/api/v1/roadmaps/${roadmap.id}`, { params })).json()).weekly_hours_budget as number;

  await page.goto('/');
  await pickContext(page, d.name);
  await page.getByRole('banner').getByRole('link', { name: /^Alerts/ }).click();
  const alert = page.getByRole('region', { name: 'Notifications' }).getByRole('listitem').filter({ hasText: t.name });
  await alert.filter({ hasText: 'Roadmap finishes after the exam' }).getByRole('link', { name: 'Edit plan' }).click();
  await expect(page).toHaveURL(new RegExp(`/roadmaps/${roadmap.id}/edit\\?prep=${t.id}$`));
  await expect(page.getByLabel('Weekly hours budget')).toHaveValue('1');
  await page.getByLabel('Weekly hours budget').fill('7');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByText('Plan saved.')).toBeVisible();
  await expect.poll(async () => ({ t: await budget({ subject_id: t.id }), d: await budget(domainParams) })).toEqual({ t: 7, d: 3 });
});

// Phase 2, Task 6 (D8): a Search result names its own preparation; the header never changes silently.
test('a Search result opens in its own preparation, and one elsewhere asks first', async ({ page, request }) => {
  test.setTimeout(150_000);
  const a = await createCertification(request, 'Search A');
  const b = await createCertification(request, 'Search B');
  const c = await createCertification(request, 'Search C');
  const d = await createDomain(request, 'Search D', [a.id, b.id], 'adf');
  const e = await createDomain(request, 'Search E', [c.id], 'adf');
  const token = `owned${tag()}`;
  await createQuestion(request, a, `A asks about ${token}`);
  await createQuestion(request, b, `B asks about ${token}`);
  await createQuestion(request, c, `C asks about ${token}`);
  const ownerOf = async (text: string) => {
    const found = await (await request.get('/api/v1/questions', { params: { keyword: text } })).json();
    return found.items[0] as { id: number; subject_id: number };
  };
  const header = () => page.getByRole('button', { name: /^Working in:/ });
  // Checkpoint 2, Important 2: where the question opened, not only the address. The review is a
  // modal (the page behind it is hidden from the accessibility tree), so the bar is read after it closes.
  const opensUnder = async (text: string, owner: { name: string }) => {
    const review = page.getByRole('dialog', { name: 'Question review' });
    await expect(review).toContainText(text);
    await review.getByRole('button', { name: /close/i }).first().click();
    await expect(review).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Where you are' })).toContainText(owner.name);
  };

  await page.goto('/');
  await pickContext(page, d.name);
  await page.getByRole('banner').getByRole('link', { name: 'Search', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search' }).fill(token);
  const qb = await ownerOf(`B asks about ${token}`);
  expect(qb.subject_id).toBe(b.id);
  await page.getByRole('link', { name: `Open question ${qb.id}` }).click();
  await expect(page).toHaveURL(new RegExp(`/question-bank\\?question=${qb.id}&prep=${b.id}$`));
  await opensUnder(`B asks about ${token}`, b);
  await expect(page.getByRole('button', { name: `Switch preparation, current: ${b.name}` })).toBeVisible();
  await expect(header()).toHaveAccessibleName(new RegExp(`Working in: ${d.name}`));

  // A stale link to B's question under A: B is named, nothing opens, and "Open it there" leads to B.
  await page.goto(`/question-bank?question=${qb.id}&prep=${a.id}`);
  await expect(page.getByText(`This question belongs to ${b.name}.`)).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Question review' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Switch preparation, current: ${a.name}` })).toBeVisible();
  await page.getByRole('button', { name: 'Open it there' }).click();
  await expect(page).toHaveURL(new RegExp(`/question-bank\\?question=${qb.id}&prep=${b.id}$`));
  await opensUnder(`B asks about ${token}`, b);
  await expect(header()).toHaveAccessibleName(new RegExp(`Working in: ${d.name}`));
  await page.goto(`/search?q=${token}`);

  // A result of C, in another Domain: the prompt, and the header stays until the click.
  const qc = await ownerOf(`C asks about ${token}`);
  await page.getByRole('link', { name: `Open question ${qc.id}` }).click();
  await expect(page.getByText(`This page is for ${c.name}, in ${e.name}.`)).toBeVisible();
  await expect(header()).toHaveAccessibleName(new RegExp(`Working in: ${d.name}`));
  await page.getByRole('button', { name: `Open it in ${e.name}` }).click();
  // C's review opens as a modal, which hides the header: read it once the review is closed.
  await opensUnder(`C asks about ${token}`, c);
  await expect(header()).toHaveAccessibleName(new RegExp(`Working in: ${e.name}`));
  await page.goBack();
  await expect(page).toHaveURL(/\/search\?q=/);
  await expect(header()).toHaveAccessibleName(new RegExp(`Working in: ${e.name}`));
});

test('standalone, Search results keep plain addresses', async ({ page, request }) => {
  const s = await createCertification(request, 'Search Alone');
  const token = `alone${tag()}`;
  await createQuestion(request, s, `S asks about ${token}`);
  await page.goto('/');
  await pickContext(page, s.name);
  await page.getByRole('banner').getByRole('link', { name: 'Search', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search' }).fill(token);
  const link = page.getByRole('link', { name: /^Open question \d+$/ }).first();
  await expect(link).toHaveAttribute('href', /^\/question-bank\?question=\d+$/);
});
