// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { expect, test } from './fixtures';
import { createCertification, createSkillWithPack, openIn } from './helpers';

/**
 * Built-in guides in the Study Library (skills-and-content-packs-plan.md Phase 2).
 *
 * A learner with an ADF skill can read all 23 chapters. The version shown is
 * the one their preparation actually pinned -- so with the pack attached
 * (the normal case here), the "not attached" note must never appear.
 */

test('a preparation with the ADF pack lists its guide in the Study Library, and every chapter opens', async ({ page, request }) => {
  const prep = await createSkillWithPack(request, 'Guides ADF', 'adf');

  await page.goto('/');
  await openIn(page, prep.name, '/learn');

  const guidePanel = page.getByRole('region', { name: 'Azure Data Factory' });
  await expect(guidePanel.getByText('23 chapters')).toBeVisible();
  await expect(page.getByText('Not attached', { exact: false })).toHaveCount(0);

  await page.getByRole('link', { name: 'All chapters' }).click();
  await expect(page).toHaveURL('/learn/guides/adf');
  await expect(page.getByRole('heading', { name: 'Azure Data Factory', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Read chapter \d+/ })).toHaveCount(23);
  await expect(page.getByText('Not attached', { exact: false })).toHaveCount(0);

  // The longest chapter: Pitfalls, chapter 23, six tables.
  await page.getByRole('link', { name: 'Read chapter 23: Pitfalls: every trap in one place' }).click();
  await expect(page).toHaveURL('/learn/guides/adf/pitfalls');
  await expect(page.getByRole('heading', { name: /23 · Pitfalls/ })).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(6);
  await expect(page.getByText('Not attached', { exact: false })).toHaveCount(0);

  // Chapter navigation and the way back.
  await page.getByRole('link', { name: /^Previous:/ }).click();
  await expect(page).toHaveURL('/learn/guides/adf/fabric');
  await page.getByRole('link', { name: 'All chapters' }).click();
  await expect(page).toHaveURL('/learn/guides/adf');
});

test('a guide chapter shows the latest version and says so, for a preparation that has not attached the pack', async ({ page, request }) => {
  const prep = await createCertification(request, 'Guides Unattached');

  await page.goto('/');
  await openIn(page, prep.name, '/learn/guides/adf/what-it-is');

  await expect(page.getByText(`Not attached to ${prep.name}`, { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: /1 · Introduction to Azure Data Factory/ })).toBeVisible();
});

test('a chapter is marked read in the version read, a newer version is previewed read-only, and an update asks first', async ({ page, request }) => {
  // Domains spec §6.2, decisions 20 and 21.
  const name = `Guides Versions ${Date.now().toString(36)}`;
  const created = await request.post('/api/v1/subjects', { data: { name, kind: 'skill' } });
  expect(created.status(), await created.text()).toBe(201);
  const prep = await created.json();
  const pinned = await request.post(`/api/v1/subjects/${prep.id}/content-packs`, { data: { pack_id: 'adf', version: 2 } });
  expect(pinned.status(), await pinned.text()).toBe(201);

  await page.goto('/');
  await openIn(page, name, '/learn/guides/adf/what-it-is');
  await expect(page.getByText('Version: v2')).toBeVisible();
  await page.getByRole('button', { name: 'Mark read here' }).click();
  await expect(page.getByText('Read here', { exact: true })).toBeVisible();
  await page.goto('/learn/guides/adf');
  await expect(page.getByText('Read here', { exact: true })).toHaveCount(1);

  // Preview version 3 from the preparation's settings: read-only, nothing to record.
  await page.goto(`/preparations/${prep.id}/edit`);
  await page.getByRole('link', { name: 'Preview version 3' }).click();
  await expect(page).toHaveURL('/learn/guides/adf?preview=3');
  await expect(page.getByText(/Preview of version 3, read-only/)).toBeVisible();
  await expect(page.getByText('Read here', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: /Read chapter 1:/ }).click();
  await expect(page).toHaveURL('/learn/guides/adf/what-it-is?preview=3');
  // The chapter's own h1. The address changes before the page does, so the chapter list can still be on
  // screen here, and its headings (h3) hold "1 · ", "11 · " and "21 · " together.
  await expect(page.getByRole('heading', { level: 1, name: /^1 · / })).toBeVisible();
  await expect(page.getByText(/Preview of version 3, read-only/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark read here' })).toHaveCount(0);

  // The update asks first; afterwards version 3's chapters are unread, and version 2's mark is history.
  await page.goto(`/preparations/${prep.id}/edit`);
  await page.getByRole('button', { name: 'Update to version 3' }).click();
  const dialog = page.getByRole('dialog', { name: 'Update Azure Data Factory to version 3?' });
  await expect(dialog.getByText(/Scenario checks start fresh under version 3/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Update to version 3' }).click();
  await expect(page.getByText('Pinned at version 3 (the latest).')).toBeVisible();
  await page.goto('/learn/guides/adf');
  await expect(page.getByText('Version: v3')).toBeVisible();
  await expect(page.getByText('Read here', { exact: true })).toHaveCount(0);
});
