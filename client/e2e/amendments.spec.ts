import { test, expect } from '@playwright/test';
import { sampleVisit, clinicDay, loginDemo } from './support';

test('a doctor can correct a past note without moving the recheck or replacing the dose links', async ({
  request,
  page,
  browser,
}) => {
  const { sign, login, visit } = await sampleVisit(request, 'Mira', 55);
  const previous = await sign({
    followUp: clinicDay(0),
    medicines: [
      {
        name: 'Example X',
        instructions: 'Synthetic entry',
        start: clinicDay(1),
        times: ['12:30'],
        days: 3,
      },
    ],
  });
  const patient = await browser.newPage();
  await login(patient);
  await loginDemo(page, 'Doctor');
  await page.clock.setFixedTime(new Date(Date.now() + 2 * 86400000));
  await page.goto('/doctor/visit/' + visit.id);
  await page.getByRole('button', { name: 'Amend record' }).click();
  await page.getByLabel('Visit summary').fill('Corrected fictional summary');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('button', { name: 'Draft saved' })).toBeVisible();
  await page.getByRole('button', { name: 'Review and sign' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Changes to revision 1');
  await expect(dialog).toContainText('Visit summary');
  await expect(dialog).toContainText('Existing medicine reminders will stay in place');
  await dialog.getByRole('button', { name: 'Sign and release' }).click();
  await expect(dialog).toHaveCount(0);
  await patient.goto('/patient/visit/' + visit.id);
  await expect(patient.getByText('Corrected fictional summary', { exact: true })).toBeVisible();
  await expect(patient.getByText('Superseded revision 1')).toBeVisible();
  await expect(patient.getByRole('button', { name: 'Schedule recheck' })).toBeVisible();
  await patient.goto('/patient/medicines?entry=' + previous.doses![0].id);
  await expect(patient.locator('.dose')).toContainText('Example X');
  await patient.close();
});

test('a newer private draft blocks an obsolete signature and can be reviewed before replacing local text', async ({
  request,
  page,
  browser,
}) => {
  const { visit, update, login } = await sampleVisit(request, 'Kiran', 56);
  const patient = await browser.newPage();
  await login(patient);
  await update(visit.id, 'start');
  const draft = { summary: 'First draft', instructions: 'Sample only', medicines: [], followUp: '' };
  await update(visit.id, 'draft', { ...draft, revision: 0 });
  await loginDemo(page, 'Doctor');
  await page.goto('/doctor/visit/' + visit.id);
  await page.getByRole('button', { name: 'Review and sign' }).click();
  await update(visit.id, 'draft', { ...draft, summary: 'Second draft', revision: 1 });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('A newer version is available', { timeout: 9000 });
  await expect(dialog.getByRole('button', { name: 'Sign and release' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Close' }).click();
  const summary = page.getByLabel('Visit summary');
  await expect(summary).toHaveValue('First draft');
  await page.getByRole('button', { name: 'Compare versions' }).click();
  await expect(dialog).toContainText('First draft');
  await expect(dialog).toContainText('Second draft');
  await dialog.getByRole('button', { name: 'Load newer version' }).click();
  await expect(summary).toHaveValue('Second draft');
  await summary.fill('Unpublished local edit');
  await update(visit.id, 'draft', { ...draft, summary: 'Third draft', revision: 2 });
  await expect(page.getByRole('button', { name: 'Compare versions' })).toBeVisible({ timeout: 9000 });
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  await page.getByRole('button', { name: 'Compare versions' }).click();
  await expect(dialog).toContainText('Unpublished local edit');
  await dialog.getByRole('button', { name: 'Keep editing locally' }).click();
  await expect(summary).toHaveValue('Unpublished local edit');
  await patient.goto('/patient/visit/' + visit.id);
  await expect(patient.locator('main')).not.toContainText(/Third draft|Unpublished local edit/);
  await page.getByRole('button', { name: 'Compare versions' }).click();
  await dialog.getByRole('button', { name: 'Load newer version' }).click();
  await expect(summary).toHaveValue('Third draft');
  await page.getByRole('button', { name: 'Review and sign' }).click();
  await dialog.getByRole('button', { name: 'Sign and release' }).click();
  await expect(dialog).toHaveCount(0);
  await patient.reload();
  await expect(patient.getByText('Third draft', { exact: true })).toBeVisible();
  await patient.close();
});
