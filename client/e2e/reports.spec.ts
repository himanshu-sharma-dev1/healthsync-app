import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { clinicDay, loginDemo, sampleVisit } from './support';

test('operational report drills into a day and exports only scoped daily aggregates', async ({
  page,
  request,
}) => {
  const { sign, visit } = await sampleVisit(request, 'Zoya', 52);
  await sign();
  await loginDemo(page, 'Admin');
  await page.getByRole('button', { name: /Clinic reports/ }).click();
  await page.getByLabel('Report from').fill(clinicDay(52));
  await page.getByLabel('Report to').fill(clinicDay(52));
  await page.getByLabel('Report doctor').selectOption(visit.doctor.id);
  await page.getByRole('button', { name: 'Apply dates' }).click();
  const bar = page.getByRole('button', { name: new RegExp(clinicDay(52) + ' · 1 booked') });
  await expect(bar).toBeVisible();
  await expect(page.getByText('Zoya Kapoor')).toHaveCount(0);
  await expect(page.getByText('No paired check-in and start times')).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export CSV' }).click(),
  ]);
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv.trim().split(/\r?\n/)).toHaveLength(2);
  expect(csv).toContain(clinicDay(52) + ',1,1,0');
  expect(csv).not.toMatch(/Zoya|Kapoor|@|Fictional|Private|signed summary/);
  expect(csv).not.toContain(visit.id);
  await page.setViewportSize({ width: 360, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
    0,
  );
  await bar.click();
  await expect(page.getByRole('button', { name: /Zoya Kapoor/ })).toBeVisible();
  await expect(page.getByLabel('Appointment date')).toHaveValue(clinicDay(52));
  await page.goto('/admin/assistant');
  await page.getByRole('button', { name: 'Suggestions', exact: true }).click();
  await page.getByRole('button', { name: 'Wait times and no-shows today' }).click();
  await page.getByRole('button', { name: 'View report' }).click();
  await expect(page.getByLabel('Report from')).toHaveValue(clinicDay());
  await expect(page.getByLabel('Report to')).toHaveValue(clinicDay());
});
