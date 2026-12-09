// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

import { expect, test } from './fixtures';
import { createCertification, createDomain, createTombstonedDomain, tag } from './helpers';

/**
 * Domains through the screen (Domains spec §6.1, phase D part 1), with the
 * database checked after each step rather than trusting what the page says.
 */

test('a Domain is created, holds a certification and gives it a guide, and is deleted', async ({ page, request }) => {
  const cert = await createCertification(request, 'Domain Cert');
  const name = `Azure ${tag()}`;

  await page.goto('/domains');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await page.getByRole('button', { name: 'Create Domain' }).click();
  const panel = page.getByRole('region', { name, exact: true });
  await expect(panel).toBeVisible();

  // Saved, and it moved nothing.
  const domains = await (await request.get('/api/v1/learning-domains')).json();
  const saved = domains.find((d: { name: string }) => d.name === name);
  expect(saved, 'Domain was not saved').toBeTruthy();
  expect(saved.tracks).toEqual([]);

  await panel.getByLabel(`Add a preparation to ${name}`).selectOption(String(cert.id));
  await panel.getByRole('button', { name: 'Move here' }).click();
  await expect.poll(async () => (await (await request.get(`/api/v1/subjects/${cert.id}`)).json()).learning_domain_id)
    .toBe(saved.id);
  await expect(panel.getByRole('heading', { name: cert.name, level: 4 })).toBeVisible();

  // A certification reads guides through its Domain.
  await panel.locator('div')
    .filter({ has: page.getByRole('heading', { name: 'Azure Data Factory', level: 4 }) })
    .filter({ has: page.getByRole('button', { name: `Pin to ${name}` }) })
    .last()
    .getByRole('button', { name: `Pin to ${name}` })
    .click();
  await expect.poll(async () => {
    const subject = await (await request.get(`/api/v1/subjects/${cert.id}`)).json();
    return (subject.content_packs ?? []).map((p: { pack_id: string; source: string }) => `${p.pack_id}:${p.source}`);
  }).toEqual(['adf:domain']);

  // No history of its own: removed completely, and the certification is standalone again.
  await panel.getByRole('button', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('It has no history of its own, so it is removed completely.')).toBeVisible();
  await expect(dialog.getByText(`${cert.name} becomes standalone, with all of its own history.`)).toBeVisible();
  await dialog.getByRole('button', { name: 'Delete Domain' }).click();
  await expect(page.getByText(`${name} is deleted.`)).toBeVisible();
  expect((await request.get(`/api/v1/learning-domains/${saved.id}`)).status()).toBe(404);
  const after = await (await request.get(`/api/v1/subjects/${cert.id}`)).json();
  expect(after.learning_domain_id).toBeNull();
  expect(after.content_packs).toEqual([]);
});

test('a Domain with history is kept read-only under Deleted Domains', async ({ page, request }) => {
  const kept = await createTombstonedDomain(request, 'Kept');
  const live = await createDomain(request, 'Live');

  await page.goto('/domains');
  await expect(page.getByRole('region', { name: live.name, exact: true })).toBeVisible();
  const deleted = page.getByRole('region', { name: 'Deleted Domains' });
  await expect(deleted.getByRole('heading', { name: kept.name })).toBeVisible();
  await expect(page.getByRole('region', { name: kept.name, exact: true })).toHaveCount(0);
});
