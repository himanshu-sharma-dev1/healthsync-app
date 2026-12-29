import { test, expect } from '@playwright/test';
import { loginDemo, sampleVisit } from './support';

test('an administrator follows the handoff evidence, approves outreach and compares the refreshed counts', async ({
  request,
  page,
  browser,
}) => {
  const { sign, login, visit } = await sampleVisit(request, 'Sumi', 47, '14:00');
  await sign({ followUp: visit.date });
  const patient = await browser.newPage();
  try {
    await login(patient);
    await patient.goto('/patient/visit/' + visit.id);
    await patient.getByRole('button', { name: 'Request booking help' }).click();
    await expect(patient.getByText(/received your request/)).toBeVisible();
    await loginDemo(page, 'Admin');
    await page.getByRole('button', { name: /What needs attention/ }).click();
    await expect(page.getByLabel('Briefing focus')).toHaveValue('outstanding');
    await page.getByRole('button', { name: 'Run briefing' }).click();
    const source = page.getByRole('button', { name: /Sumi Kapoor · Booking help requested/ });
    await source.click();
    await expect(page).toHaveURL(new RegExp(visit.id + '$'));
    await page.getByRole('button', { name: 'Invite patient' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Send invitation' }).click();
    await expect(page.getByText('Awaiting patient', { exact: true })).toBeVisible();
    await page.goto('/admin/assistant?focus=outstanding');
    await page.getByRole('button', { name: 'Run briefing' }).click();
    await expect(page.getByText('-1 since last check').first()).toBeVisible();
    await expect(source).toHaveCount(0);
    await page.reload();
    await page.getByText(/Recent briefings/).click();
    await expect(page.locator('.recent-briefs')).toContainText('No model calls');
    await expect(page.locator('.recent-briefs')).not.toContainText('Sumi');
  } finally {
    await patient.close();
  }
});
