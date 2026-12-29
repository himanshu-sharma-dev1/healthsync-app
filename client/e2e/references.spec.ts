import { test, expect } from '@playwright/test';
import { sampleVisit, loginDemo } from './support';

test('a doctor can open an independently checked source without changing the unsaved prescription', async ({
  request,
  page,
}) => {
  const { visit } = await sampleVisit(request, 'Kirti', 46, '15:30');
  await page.setViewportSize({ width: 375, height: 820 });
  await loginDemo(page, 'Doctor');
  await page.goto('/doctor/visit/' + visit.id);
  await page.getByRole('button', { name: 'Start consultation' }).click();
  await page.getByRole('button', { name: 'Add medicine' }).click();
  const field = page.getByLabel('Medicine and strength');
  await field.fill('Fictional C');
  const seen: string[] = [];
  await page.route('**/api/reference/medicines/*', async (route) => {
    seen.push(route.request().url());
    await route.fulfill({
      json: {
        code: '313782',
        name: 'acetaminophen 325 MG Oral Tablet',
        conceptUrl: 'https://rxnav.nlm.nih.gov/REST/rxcui/313782/properties.json',
        checkedAt: new Date().toISOString(),
        labelsAvailable: true,
        labels: [
          {
            setid: 'example',
            title: 'Example manufacturer',
            url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=example',
            published: 'Jan 1, 2026',
            version: 2,
          },
        ],
      },
    });
  });
  await page.getByRole('button', { name: 'Medicine reference' }).click();
  const dialog = page.getByRole('dialog');
  const input = dialog.getByRole('searchbox');
  await input.fill('missing example');
  await expect(dialog.getByRole('status')).toContainText('No match');
  await input.fill('paracetamol');
  await dialog.getByRole('combobox').selectOption('313782');
  expect(seen).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Check sources' }).click();
  await expect(dialog.getByRole('link', { name: 'Example manufacturer' })).toBeVisible();
  expect(seen).toHaveLength(1);
  expect(seen[0]).toMatch(/\/api\/reference\/medicines\/313782$/);
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await dialog.getByLabel('Close', { exact: true }).click();
  await expect(field).toHaveValue('Fictional C');
  await expect(page.getByLabel('Dose, route and instructions')).toHaveValue('');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(1);
});
