// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import AxeBuilder from '@axe-core/playwright';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { createCertification, createQuestion, pickContext, tag, trackApi, waitForApiIdle } from './helpers';

/**
 * What happens when the server stops answering, simulated by refusing every API
 * request from the browser: the app says so, work being written is kept on the
 * device and never called saved, and it is sent once the server is back.
 */

const cutOff = (page: Page) => page.route('**/api/v1/**', (route) => route.abort('connectionrefused'));
const restore = (page: Page) => page.unroute('**/api/v1/**');
/**
 * The screen's own reads fail while the preparations and Domains still answer. With the server
 * gone the navigation gate reports the preparations it could not read before any screen mounts
 * (Domain navigation phase 1), so this is how a screen's own failure is reached.
 */
const cutOffAllButPreparations = (page: Page) => page.route('**/api/v1/**', (route) => {
  const path = new URL(route.request().url()).pathname;
  return /\/api\/v1\/(subjects|learning-domains)\/?$/.test(path) ? route.continue() : route.abort('connectionrefused');
});

test('an answer written while the server is unreachable is kept on the device, then saved when it is back', async ({ page, request }) => {
  const prompts = await (await request.get('/api/v1/system-design/prompts?limit=1')).json();
  const promptId = prompts.items[0].id;
  const words = `Queue writes behind a durable log ${tag()}`;

  await page.goto(`/system-design/${promptId}/answer`);
  const architecture = page.getByLabel(/High-level architecture/i);
  await expect(architecture).toBeVisible();

  await cutOff(page);
  await architecture.fill(words);

  // Not called saved: kept on this device, and the app says the server is gone.
  await expect(page.getByText('Saved on this device · not on the server yet')).toBeVisible();
  await expect(page.getByText(/Can't reach PrepBench's server, so nothing you do now is being saved/)).toBeVisible();
  const kept = await page.evaluate((key) => localStorage.getItem(key), `prepbench.draft.systemDesign:${promptId}`);
  expect(kept).toContain(words);

  await restore(page);
  await page.getByRole('button', { name: 'Try again' }).click();

  await expect(page.getByText('Connected to the server again.')).toBeVisible();
  await expect(page.getByText(/^Saved · at /)).toBeVisible();
  const draft = await (await request.get(`/api/v1/system-design/prompts/${promptId}/draft`)).json();
  expect(draft.sections.architecture).toBe(words);
  expect(await page.evaluate((key) => localStorage.getItem(key), `prepbench.draft.systemDesign:${promptId}`)).toBeNull();

  await page.reload();
  await expect(page.getByLabel(/High-level architecture/i)).toHaveValue(words);
});

test('edits kept on the device survive closing the tab before the server comes back', async ({ page, request }) => {
  const prompts = await (await request.get('/api/v1/system-design/prompts?limit=2')).json();
  const promptId = prompts.items[prompts.items.length - 1].id;
  const words = `Shard by region, replicate within it ${tag()}`;

  await page.goto(`/system-design/${promptId}/answer`);
  await expect(page.getByLabel(/Trade-offs/i)).toBeVisible();

  await cutOff(page);
  await page.getByLabel(/Trade-offs/i).fill(words);
  await expect(page.getByText('Saved on this device · not on the server yet')).toBeVisible();

  // The server is back, but this page is gone; the next visit restores and sends the kept edits.
  await restore(page);
  await page.goto('/');
  await page.goto(`/system-design/${promptId}/answer`);

  await expect(page.getByLabel(/Trade-offs/i)).toHaveValue(words);
  await expect(page.getByText(/Restored edits that were kept on this device/)).toBeVisible();
  await expect.poll(async () => (await (await request.get(`/api/v1/system-design/prompts/${promptId}/draft`)).json()).sections?.trade_offs).toBe(words);
});

test('with the server gone, a screen says the preparations could not be read and nothing changed, and loads on retry', async ({ page }) => {
  await cutOff(page);
  await page.goto('/roadmaps');

  const failure = page.getByText(/Could not load your preparations\. Could not reach the PrepBench server\..*Nothing was changed\./);
  await expect(failure).toBeVisible();

  await restore(page);
  await page.getByRole('button', { name: 'Retry' }).first().click();
  await expect(failure).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Roadmaps', level: 1 })).toBeVisible();
});

test('a screen that cannot load says why and that nothing changed, and loads on retry', async ({ page }) => {
  await cutOffAllButPreparations(page);
  await page.goto('/roadmaps');

  const failure = page.getByText(/Could not load your roadmaps\. Could not reach the PrepBench server\..*Nothing was changed\./);
  await expect(failure).toBeVisible();

  await restore(page);
  await page.getByRole('button', { name: 'Retry' }).first().click();
  await expect(failure).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Roadmaps', level: 1 })).toBeVisible();
});

/**
 * Screens that used to answer a failed read with a claim about the learner's
 * data: an empty list, a zero, a step still to do. Each is opened with its own
 * reads failing (the preparations still answer), and must say what failed and
 * claim none of those.
 */
const SCREENS: { route: string; failure: RegExp; true?: RegExp[] }[] = [
  { route: '/interview-practice', failure: /Could not load the interview rounds/ },
  { route: '/interview-practice/library', failure: /Could not load the question library/ },
  { route: '/settings/ai', failure: /Could not load your AI providers/ },
  { route: '/settings', failure: /Could not be read/ },
  // The preparations answer here, so the steps it counts as to do really are; the unread ones say "Not checked".
  { route: '/onboarding', failure: /could not be checked/, true: [/steps to go/] },
];

const CLAIMS = [
  /No preparations yet/, /No questions in this round yet/, /No questions here yet/, /No AI provider set up yet/,
  /All · 0/, /\b0 active/, /steps to go/, /Nothing to review/, /None configured/,
];

// With the server gone, every screen -- these and the ones that need a preparation -- says the
// preparations could not be read (the gate), and claims nothing.
const ALL_SCREENS = ['/preparations', '/exam-setup', '/practice', '/review', ...SCREENS.map((s) => s.route)];

test('with the server gone, no screen calls data it could not read empty', async ({ page }) => {
  await trackApi(page);
  test.setTimeout(120_000);
  await cutOff(page);
  for (const route of ALL_SCREENS) {
    await page.goto(route);
    const main = page.locator('main');
    await expect(main.getByText(/Could not load your preparations/).first(), route).toBeVisible();
    await waitForApiIdle(page);
    for (const claim of CLAIMS) {
      await expect(main, `${route} claims ${claim}`).not.toContainText(claim);
    }
  }
});

test('no screen calls data it could not read empty', async ({ page }) => {
  await trackApi(page);
  test.setTimeout(120_000);
  await cutOffAllButPreparations(page);
  for (const { route, failure, true: holds = [] } of SCREENS) {
    await page.goto(route);
    const main = page.locator('main');
    await expect(main.getByText(failure).first(), route).toBeVisible();
    await waitForApiIdle(page);
    for (const claim of CLAIMS.filter((c) => !holds.some((h) => h.source === c.source))) {
      await expect(main, `${route} claims ${claim}`).not.toContainText(claim);
    }
  }
});

test('the preparation picker recovers by itself once the server answers', async ({ page }) => {
  await cutOff(page);
  await page.goto('/review');
  const picker = page.getByRole('button', { name: /^Working in: / });
  await expect(picker).toHaveAccessibleName(/Preparations unavailable/);

  await restore(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Connected to the server again.')).toBeVisible();
  // No reload: the list is asked for again when the server answers.
  await expect(picker).not.toHaveAccessibleName(/Preparations unavailable|Loading/);
});

test('mock answers picked while the server is unreachable are kept, sent when it is back, and counted', async ({ page, request }) => {
  const prep = await createCertification(request, 'Offline Mock');
  for (let i = 0; i < 3; i += 1) await createQuestion(request, prep, `Offline mock question ${i} ${tag()}`);
  const created = await request.post('/api/v1/exams', {
    data: { subject_id: prep.id, session_kind: 'mock', exam_mode: 'timed', total_questions: 3, time_allowed_minutes: 30 },
  });
  expect(created.status(), await created.text()).toBe(201);
  const sessionId = (await created.json()).id;
  const answered = async () => {
    const detail = await (await request.get(`/api/v1/exams/${sessionId}`)).json();
    return (detail.answers as { selected_option_ids: number[] }[]).filter((a) => a.selected_option_ids.length > 0).length;
  };

  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(`/exam/${sessionId}`);
  await expect(page.getByText(/Question 1 of 3/)).toBeVisible();

  // Picked with the server gone: kept on the device, still answered on screen, not called saved.
  await cutOff(page);
  await page.getByRole('radio', { name: 'Right' }).check();
  await expect(page.getByText('Saved on this device · 1 answer not on the server yet')).toBeVisible();
  await page.getByRole('button', { name: 'Questions' }).click();
  await expect(page.getByRole('button', { name: /^Question 1, answered/ })).toBeVisible();
  expect(await answered()).toBe(0);

  // Sent as soon as the server answers, without leaving the paper.
  await restore(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Saved · every answer is on the server')).toBeVisible();
  expect(await answered()).toBe(1);

  // Kept across a closed tab: picked with the server gone, restored and sent on the next visit.
  await page.getByRole('button', { name: /^Question 2,/ }).click();
  await expect(page.getByText(/Question 2 of 3/)).toBeVisible();
  await cutOff(page);
  await page.getByRole('radio', { name: 'Wrong' }).check();
  await expect(page.getByText('Saved on this device · 1 answer not on the server yet')).toBeVisible();
  await restore(page);
  await page.reload();

  await expect(page.getByText(/Question 2 of 3/)).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Wrong' })).toBeChecked();
  await expect(page.getByText('Saved · every answer is on the server')).toBeVisible();
  await expect.poll(answered).toBe(2);
});

test('study guide with diagrams still renders when the API is cut off after load', async ({ page, request }) => {
  const roadmap = await (await request.post('/api/v1/roadmaps', { data: { title: `Offline Guide ${tag()}` } })).json();
  const phase = await (await request.post(`/api/v1/roadmaps/${roadmap.id}/phases`, { data: { name: 'Phase 1' } })).json();
  const topic = await (await request.post(`/api/v1/roadmaps/${roadmap.id}/topics`, {
    data: { phase_id: phase.id, title: 'Offline Topic', learning_objective: 'Obj', success_criteria: 'Crit' },
  })).json();

  await request.post(`/api/v1/roadmaps/${roadmap.id}/topics/${topic.id}/guide/sections`, {
    data: {
      title: 'Offline Diagram Section',
      body: `
### Offline Architecture Flow
\`\`\`mermaid
flowchart TD
  accTitle: Offline Flow
  A[Node 1] --> B[Node 2]
\`\`\`

### Offline SVG
\`\`\`svg
<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <title>Offline SVG Diagram</title>
  <circle cx="50" cy="50" r="40" fill="#3157d5" />
</svg>
\`\`\`

![Offline Asset](guide:ch01-fig1-ai-ml-genai-llm.svg)
      `.trim(),
    },
  });

  await page.goto(`/roadmaps/${roadmap.id}/topics/${topic.id}/guide`);
  await expect(page.locator('img[alt*="Offline Flow"]')).toBeVisible();

  // Cut off API requests
  await cutOff(page);

  // Diagrams and content still render client-side offline
  await expect(page.locator('img[alt*="Offline Flow"]')).toBeVisible();
  await expect(page.locator('img[alt*="Offline SVG Diagram"]')).toBeVisible();
  await expect(page.locator('img[alt="Offline Asset"]')).toBeVisible();
  await expect(page.getByText('Diagram source')).toBeVisible();
});


/** The server stopped but its proxy still up, as in everyday use: Vite answers for it with a bare 502. */
const stopServer = (page: Page) => page.route('**/api/v1/**', (route) => route.fulfill({ status: 502, contentType: 'text/plain', body: '' }));

test('a mock whose time runs out while the server is stopped keeps its answer, and submits with it once it is back', async ({ page, request }) => {
  const prep = await createCertification(request, 'Late Answer');
  for (let i = 0; i < 3; i += 1) await createQuestion(request, prep, `Late question ${i} ${tag()}`);
  const created = await request.post('/api/v1/exams', {
    data: { subject_id: prep.id, session_kind: 'mock', exam_mode: 'timed', total_questions: 3, time_allowed_minutes: 5 },
  });
  expect(created.status(), await created.text()).toBe(201);
  const sessionId = (await created.json()).id;
  const detail = async () => (await request.get(`/api/v1/exams/${sessionId}`)).json();

  await page.clock.install();
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(`/exam/${sessionId}`);
  await expect(page.getByText(/Question 1 of 3/)).toBeVisible();
  await waitForApiIdle(page);

  await stopServer(page);
  await page.getByRole('radio', { name: 'Right' }).check();
  await page.clock.runFor(1_000);
  await expect(page.getByText('Saved on this device · 1 answer not on the server yet')).toBeVisible();

  // Time runs out on the page: nothing is submitted without the answer, and the page says so.
  await page.clock.fastForward('06:00');
  await expect(page.getByText(/^Time is up, but 1 answer is still only on this device/)).toBeVisible();
  expect((await detail()).status).toBe('in_progress');

  // Back, and by the server's own clock still in time: the answer goes in, then the paper.
  await restore(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('dialog', { name: 'Time is up' })).toBeVisible();
  const submitted = await detail();
  expect(submitted.status).toBe('completed');
  expect(submitted.correct_count).toBe(1);
  await expect(page.getByRole('dialog', { name: 'Time is up' })).not.toContainText("isn't in the score");
});

test('with the server really stopped and started again, the last pick is the one it ends up with', async ({ page, request, workerApp }) => {
  test.setTimeout(180_000);
  const prep = await createCertification(request, 'Real Stop');
  for (let i = 0; i < 3; i += 1) await createQuestion(request, prep, `Real stop question ${i} ${tag()}`);
  const created = await request.post('/api/v1/exams', {
    data: { subject_id: prep.id, session_kind: 'mock', exam_mode: 'timed', total_questions: 3, time_allowed_minutes: 30 },
  });
  expect(created.status(), await created.text()).toBe(201);
  const sessionId = (await created.json()).id;
  /** The first question's answer on the server, in words. */
  const first = async () => {
    const paper = await (await request.get(`/api/v1/exams/${sessionId}`)).json();
    const question = paper.questions[0];
    const ids: number[] = paper.answers.find((a: { question_id: number }) => a.question_id === question.id)?.selected_option_ids ?? [];
    return ids.map((id) => question.options.find((o: { id: number }) => o.id === id).option_text).join();
  };

  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(`/exam/${sessionId}`);
  await expect(page.getByText(/Question 1 of 3/)).toBeVisible();
  await waitForApiIdle(page);
  await page.getByRole('radio', { name: 'Wrong' }).check();
  await expect.poll(first).toBe('Wrong');

  try {
    await workerApp.stopBackend();
    // Changed with the server gone, and the page reloaded before it is back.
    await page.getByRole('radio', { name: 'Right' }).check();
    await expect(page.getByText('Saved on this device · 1 answer not on the server yet')).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Question 1 of 3/)).toHaveCount(0);
  } finally {
    await workerApp.startBackendAgain();
  }
  expect(await first()).toBe('Wrong');
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Right' })).toBeChecked();
  await expect.poll(first).toBe('Right');

  // Stopped once more, and back while the page stays open: what is sent is the newest pick, and only then submitted.
  try {
    await workerApp.stopBackend();
    await page.getByRole('radio', { name: 'Wrong' }).check();
    await expect(page.getByText('Saved on this device · 1 answer not on the server yet')).toBeVisible();
    await page.getByRole('radio', { name: 'Right' }).check();
    await page.getByRole('button', { name: 'Finish' }).click();
    await page.getByRole('button', { name: 'Yes, submit' }).click();
    await expect(page.getByText(/kept on this device but not on the server yet, so the paper was not submitted/)).toBeVisible();
  } finally {
    await workerApp.startBackendAgain();
  }
  await expect(page.getByText('Saved · every answer is on the server')).toBeVisible({ timeout: 20_000 });
  expect(await first()).toBe('Right');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Yes, submit' }).click();
  await expect(page).toHaveURL(new RegExp(`/exam-review/${sessionId}`));
  expect(await first()).toBe('Right');
  await expect(page.getByRole('region', { name: 'Answers not in the score' })).toHaveCount(0);
});

test('an answer that can no longer be sent is listed with the results until it is removed', async ({ page, request }) => {
  const prep = await createCertification(request, 'Unrecorded');
  for (let i = 0; i < 3; i += 1) await createQuestion(request, prep, `Unrecorded question ${i} ${tag()}`);
  const created = await request.post('/api/v1/exams', {
    data: { subject_id: prep.id, session_kind: 'mock', exam_mode: 'timed', total_questions: 3, time_allowed_minutes: 5 },
  });
  expect(created.status(), await created.text()).toBe(201);
  const paper = await created.json();
  const question = (await (await request.get(`/api/v1/exams/${paper.id}`)).json()).questions[0];
  const right = question.options.find((o: { is_correct: boolean }) => o.is_correct).id;
  // Submitted elsewhere while this browser still held an answer.
  expect((await request.post(`/api/v1/exams/${paper.id}/finish`)).ok()).toBe(true);
  await page.addInitScript(([id, q, o]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(`prepbench.draft.exam:${id}`, JSON.stringify({
      savedAt: new Date().toISOString(),
      value: [{
        question_id: q, selected_option_ids: [o], time_spent_seconds: 1, confidence_level: 'not_set',
        is_flagged: false, is_bookmarked: false, current_question_index: 0,
      }],
    }));
  }, [paper.id, question.id, right] as const);

  await page.goto('/');
  await pickContext(page, prep.name);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/exam/${paper.id}`);
  const list = page.getByRole('region', { name: 'Answers not in the score' });
  await expect(list).toContainText('Question 1: Right');
  await page.getByRole('link', { name: 'See the results' }).click();
  await expect(page).toHaveURL(new RegExp(`/exam-review/${paper.id}`));
  await expect(list).toContainText("1 answer picked on this device isn't in the score");
  await waitForApiIdle(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  for (const colorScheme of ['light', 'dark'] as const) {
    await request.put('/api/v1/settings', { data: { theme: colorScheme } });
    await page.reload();
    await expect(list).toBeVisible();
    await waitForApiIdle(page);
    const axe = await new AxeBuilder({ page }).include('section[aria-label="Answers not in the score"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
    expect(axe.violations.map((v) => v.id), colorScheme).toEqual([]);
  }
  // It asks first: this may be the only copy.
  await list.getByRole('button', { name: 'Remove from this device' }).click();
  const ask = page.getByRole('dialog', { name: 'Remove 1 answer from this device?' });
  await expect(ask).toBeVisible();
  const axe = await new AxeBuilder({ page }).include('[role="dialog"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await ask.getByRole('button', { name: 'Keep it' }).click();
  await expect(ask).toHaveCount(0);
  await expect(list).toContainText('Question 1: Right');
  await list.getByRole('button', { name: 'Remove from this device' }).click();
  await ask.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(list.getByText('Removed from this device.')).toBeFocused();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Question review' })).toBeVisible();
  await expect(list).toHaveCount(0);
});
