import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { sampleVisit, clinicDay } from './support';

test('a patient can export one prescription, share it with another clinician and withdraw it', async ({
  request,
  page,
  browser,
}) => {
  const { sign, login, doctors, make } = await sampleVisit(request, 'Mili', 43, '13:00');
  await sign({
    medicines: [
      {
        name: 'Fictional medicine',
        instructions: 'Fictional schedule only',
        times: ['08:00'],
        days: 2,
        start: clinicDay(1),
      },
    ],
  });
  await make(44, '14:00', doctors.find((d) => d.name === 'Ishaan Mehta')!.id);
  await page.setViewportSize({ width: 390, height: 840 });
  await login(page);
  await page.goto('/patient/records');
  await page.getByRole('button', { name: 'Export or share' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('Document to export or share').selectOption({ index: 1 });
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    drawer.getByRole('button', { name: 'Download FHIR JSON' }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/PrescriptionRecord.*json$/);
  const data = await readFile(await file.path(), 'utf8');
  expect(JSON.parse(data).entry[0].resource.meta.profile[0]).toContain('PrescriptionRecord');
  expect(data).toContain('Fictional medicine');
  expect(data).not.toContain('Fictional signed summary');
  await drawer.getByLabel('Share with').selectOption({ index: 1 });
  const action = drawer.getByRole('button', { name: 'Share document' });
  await expect(action).toBeDisabled();
  await drawer.getByRole('checkbox').check();
  await action.click();
  await expect(drawer.getByRole('button', { name: 'Revoke access' })).toBeVisible();
  expect(await drawer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await drawer.getByLabel('Close', { exact: true }).click();
  const dr = await browser.newPage();
  try {
    await dr.goto('/login');
    await dr.getByRole('button', { name: 'Doctor portal' }).click();
    await dr.locator('select[name=index]').selectOption('1');
    await dr.getByRole('button', { name: 'Open sandbox' }).click();
    await expect(dr.locator('.workspace h1')).toBeVisible();
    await dr.goto('/doctor/records');
    const open = dr.getByRole('button', { name: 'Open shared document' });
    await open.click();
    const dialog = dr.getByRole('dialog');
    await expect(dialog).toContainText('Fictional medicine');
    await expect(dialog).toContainText('08:00');
    await expect(dialog).not.toContainText('Fictional signed summary');
    await page.reload();
    await page.getByRole('button', { name: 'Export or share' }).click();
    await expect(drawer).toContainText('Opened 1 time');
    await drawer.getByRole('button', { name: 'Revoke access' }).click();
    await expect(drawer).toContainText('Revoked');
    await expect(dialog).toHaveCount(0, { timeout: 12000 });
    await dr.reload();
    await expect(dr.locator('.workspace h1')).toBeVisible();
    await expect(open).toHaveCount(0);
  } finally {
    await dr.close();
  }
});
