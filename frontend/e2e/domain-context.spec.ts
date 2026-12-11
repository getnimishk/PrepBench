// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { type APIRequestContext } from '@playwright/test';
import { expect, test } from './fixtures';
import { createDomain, pickPreparation, tag } from './helpers';

/**
 * A Domain as a learning context of its own (Domains spec §6.9, §7, phase D part 2),
 * in a real browser, with the database checked after each step rather than the page's
 * word taken for it. The release-blocking tests 2, 5 and 14 (§10.1), walked through the
 * screens: a Domain ("Azure") and a preparation in it ("ADF") share one roadmap, and each
 * keeps its own progress.
 */

const ANSWER = 'A trigger starts a pipeline run on a schedule, a tumbling window or a storage event.';

/** ADF (a skill) in an Azure Domain, and a roadmap made in the Domain, so started there. */
async function azureWithAdf(request: APIRequestContext) {
  const adfName = `ADF ${tag()}`;
  const adf = await (await request.post('/api/v1/subjects', { data: { name: adfName, kind: 'skill' } })).json();
  const azure = await createDomain(request, 'Azure', [adf.id]);
  const title = `Pipelines ${tag()}`;
  const made = await request.post('/api/v1/roadmaps', { data: { title, learning_domain_id: azure.id } });
  expect(made.status(), await made.text()).toBe(201);
  const roadmap = await made.json();
  const phase = await (await request.post(`/api/v1/roadmaps/${roadmap.id}/phases`, { data: { name: 'Basics' } })).json();
  const topic = await (await request.post(`/api/v1/roadmaps/${roadmap.id}/topics`, {
    data: {
      phase_id: phase.id, title: 'Triggers', estimated_hours: 2,
      learning_objective: 'Know what starts a pipeline run.', success_criteria: 'Explain the three trigger types.',
    },
  })).json();
  return {
    azure, adf: { id: adf.id as number, name: adfName },
    roadmapId: roadmap.id as number, title, domainEnrolment: roadmap.enrolment_id as number, topicId: topic.id as number,
  };
}

async function linkAndStart(request: APIRequestContext, roadmapId: number, params: Record<string, number>) {
  expect((await request.post(`/api/v1/roadmaps/${roadmapId}/associations`, { params })).status()).toBe(201);
  const started = await request.post(`/api/v1/roadmaps/${roadmapId}/enrolments`, { params });
  expect(started.status(), await started.text()).toBe(200);
  return (await started.json()).id as number;
}

async function topicIn(request: APIRequestContext, roadmapId: number, topicId: number, params: Record<string, number>) {
  const detail = await (await request.get(`/api/v1/roadmaps/${roadmapId}`, { params })).json();
  return { detail, topic: detail.phases.flatMap((p: { topics: { id: number }[] }) => p.topics).find((t: { id: number }) => t.id === topicId) };
}

async function demonstrateOnScreen(page: import('@playwright/test').Page, roadmapId: number, topicId: number) {
  await page.goto(`/roadmaps/${roadmapId}/topics/${topicId}`);
  await expect(page.getByRole('heading', { name: 'Triggers', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Demonstrate', exact: true }).click();
  await page.getByLabel('Explain it in your own words').fill(ANSWER);
  await page.getByRole('button', { name: /reveal the standard/ }).click();
  await page.getByRole('button', { name: /Yes, unprompted/ }).click();
  await expect(page).toHaveURL(new RegExp(`/roadmaps/${roadmapId}/topics/${topicId}$`));
}

test('2: completing a topic in Azure leaves ADF unchanged', async ({ page, request }) => {
  const { azure, adf, roadmapId, topicId } = await azureWithAdf(request);
  await linkAndStart(request, roadmapId, { subject_id: adf.id });

  await page.goto('/');
  await pickPreparation(page, azure.name);
  await expect(page.getByRole('heading', { name: azure.name, level: 1 })).toBeVisible();
  await demonstrateOnScreen(page, roadmapId, topicId);

  // The database: completed in the Domain, untouched in ADF.
  expect((await topicIn(request, roadmapId, topicId, { learning_domain_id: azure.id })).topic.status).toBe('completed');
  expect((await topicIn(request, roadmapId, topicId, { subject_id: adf.id })).topic.status).toBe('not_started');

  // And the page, in ADF: a preparation inside a Domain is opened by its address (navigation design §5.3).
  await page.goto(`/roadmaps/${roadmapId}/topics/${topicId}?prep=${adf.id}`);
  await expect(page.getByRole('heading', { name: 'Triggers', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Demonstrate', exact: true })).toBeVisible();
  await expect(page.getByText(ANSWER)).toHaveCount(0);
});

test('14: Start here gives a preparation new progress of its own', async ({ page, request }) => {
  const { azure, adf, roadmapId, domainEnrolment, topicId } = await azureWithAdf(request);
  await page.goto('/');
  await pickPreparation(page, azure.name);
  await demonstrateOnScreen(page, roadmapId, topicId);

  // ADF is given the roadmap, not started.
  expect((await request.post(`/api/v1/roadmaps/${roadmapId}/associations`, { params: { subject_id: adf.id } })).status()).toBe(201);
  await page.goto(`/roadmaps/${roadmapId}?prep=${adf.id}`);
  await expect(page.getByText(`Not started in ${adf.name}.`)).toBeVisible();
  await page.getByRole('button', { name: 'Start here' }).click();
  await expect(page.getByText(`Not started in ${adf.name}.`)).toHaveCount(0);

  const { detail, topic } = await topicIn(request, roadmapId, topicId, { subject_id: adf.id });
  expect(detail.status_here).toBe('active');
  expect(detail.enrolment_id).not.toBe(domainEnrolment);
  expect(topic.status).toBe('not_started');
  expect((await topicIn(request, roadmapId, topicId, { learning_domain_id: azure.id })).topic.status).toBe('completed');
});

test('5: deleting a roadmap with work offers retirement, and retiring keeps the work', async ({ page, request }) => {
  const { azure, roadmapId, title, topicId } = await azureWithAdf(request);
  await page.goto('/');
  await pickPreparation(page, azure.name);
  await demonstrateOnScreen(page, roadmapId, topicId);

  await page.goto('/roadmaps');
  await page.getByRole('button', { name: `Delete ${title}` }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/holds work/)).toBeVisible();
  await expect(dialog.getByText(azure.name)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Delete' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Retire' }).click();
  await expect(dialog).toBeHidden();

  // Retired, not deleted: the work is all still there.
  const after = await request.get(`/api/v1/roadmaps/${roadmapId}`, { params: { learning_domain_id: azure.id } });
  expect(after.status()).toBe(200);
  const body = await after.json();
  expect(body.retired_at).toBeTruthy();
  expect(body.phases.flatMap((p: { topics: { id: number; status: string }[] }) => p.topics)
    .find((t: { id: number }) => t.id === topicId).status).toBe('completed');
});

test('a Domain has its own Home, and its scenario work and Say-it answers are its own', async ({ page, request }) => {
  const adf = await (await request.post('/api/v1/subjects', { data: { name: `ADF ${tag()}`, kind: 'skill' } })).json();
  const azure = await createDomain(request, 'Azure', [adf.id], 'adf');

  await page.goto('/');
  await pickPreparation(page, azure.name);
  await expect(page.getByRole('heading', { name: azure.name, level: 1 })).toBeVisible();
  const tracks = page.getByRole('region', { name: 'Each as itself' });
  await expect(tracks.getByRole('heading', { name: adf.name, level: 3 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Azure Data Factory' })).toBeVisible();

  // Scenario 1 worked in the Domain: its rows are the Domain's own (d<id>:, never s<id>:).
  test.setTimeout(180_000);
  await page.goto('/scenarios');
  await page.getByRole('link', { name: /^Open scenario 1:/ }).click();
  await expect(page).toHaveURL('/scenarios/adf/1');
  await expect(page.getByText(new RegExp(`Your work is kept in ${azure.name}`))).toBeVisible();
  const groups = page.getByRole('radiogroup');
  await expect(groups).toHaveCount(4);
  for (let i = 0; i < 4; i += 1) {
    await groups.nth(i).getByRole('radio').first().check();
    await expect(groups.nth(i).getByRole('radio').first()).toBeDisabled();
  }
  const notes = page.getByRole('textbox', { name: /^[a-d]\) / });
  for (let i = 0; i < 4; i += 1) await notes.nth(i).fill(`My note ${i + 1}.`);
  await page.getByRole('button', { name: 'Show the debrief' }).click();
  await expect(page.getByRole('heading', { name: '5 · Say it' })).toBeVisible();
  const question = (await page.getByRole('heading', { level: 3, name: /^".+"$/ }).textContent())!.replace(/^"|"$/g, '');
  await page.getByLabel(/Your answer, in your own words/).fill('A watermark that moves only after the copy succeeds.');
  await page.getByRole('button', { name: 'Add to my interview question library' }).click();
  await expect(page.getByText(/Added to your interview question library/)).toBeVisible();

  const rows = await (await request.get('/api/v1/learning/attempts', { params: { learning_domain_id: azure.id } })).json();
  expect(rows.length).toBeGreaterThan(0);
  for (const r of rows) {
    expect(r.attempt_uid.startsWith(`d${azure.id}:`)).toBe(true);
    expect(r.learning_domain_id).toBe(azure.id);
    expect(r.subject_id ?? null).toBeNull();
  }
  expect(await (await request.get('/api/v1/learning/attempts', { params: { subject_id: adf.id } })).json()).toEqual([]);
  // The Say-it answer is the Domain's, never in the shared library.
  const shared = await (await request.get('/api/v1/interview-questions', { params: { limit: 500 } })).json();
  expect(shared.items.map((q: { question_text: string }) => q.question_text)).not.toContain(question);

  // Its Say-it page lists it.
  await page.goto('/say-it');
  await expect(page.getByRole('heading', { name: 'Say-it answers', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: question, level: 3 })).toBeVisible();
});
