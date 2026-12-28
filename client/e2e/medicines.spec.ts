import { test, expect } from '@playwright/test';
import { sampleVisit, loginDemo } from './support';

test('patient controls alert preferences and can correct a self-report without changing the signed schedule', async ({
  page,
  browser,
  request,
}) => {
  const { login, sign, visit, update } = await sampleVisit(request, 'Devika', 45);
  const doseAt = Math.floor((Date.now() + 4000) / 60000) * 60000;
  const clinicTime = new Date(doseAt + 19800000).toISOString();
  const signed = await sign({
    medicines: [
      {
        name: 'Example M',
        instructions: 'Synthetic medicine only',
        times: [clinicTime.slice(11, 16)],
        start: clinicTime.slice(0, 10),
        days: 45,
      },
    ],
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await login(page);
  await page.goto('/patient/profile');
  await page.getByLabel('Reminder channel').selectOption('in-app');
  await page.getByLabel('Reminder language').selectOption('hi');
  await page.getByLabel('Quiet hours start').fill('22:00');
  await page.getByLabel('Quiet hours end').fill('06:00');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Reminder channel')).toHaveValue('in-app');
  await expect(page.getByLabel('Quiet hours end')).toHaveValue('06:00');
  await expect.poll(() => Date.now(), { timeout: 6000 }).toBeGreaterThanOrEqual(doseAt);
  await page.goto('/patient/home');
  await page.getByRole('button', { name: /Example M.*IST.*Scheduled/ }).click();
  await expect(page).toHaveURL('/patient/medicines?entry=' + signed.doses![0].id);
  await page.getByRole('button', { name: 'View prescription' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Download prescription' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(page).toHaveURL('/patient/medicines?entry=' + signed.doses![0].id);
  await page.getByRole('button', { name: 'Show full schedule' }).click();
  await expect(page).toHaveURL('/patient/medicines');
  await expect(page.getByText('Example M', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Taken', exact: true }).click();
  await expect(page.getByText('1 of 1 reported')).toBeVisible();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.getByRole('button', { name: 'Correct log' }).click();
  await page.getByRole('button', { name: 'Mark skipped' }).click();
  await expect(page.locator('.dose .status')).toHaveText('Skipped');
  await page.reload();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.locator('.dose .status')).toHaveText('Skipped');
  await expect(page.getByText(/1 correction/)).toBeVisible();
  await page.getByRole('button', { name: 'Scheduled', exact: true }).click();
  await expect(page.getByRole('button', { name: /Show more/ })).toBeVisible();
  await page.getByRole('button', { name: /Show more/ }).click();
  await expect(page.getByText('Example M', { exact: true })).toHaveCount(28);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
    0,
  );
  await page.goto('/patient/notifications');
  await page.getByRole('button', { name: /Unread/ }).click();
  await page.getByRole('button', { name: 'Mark all read' }).click();
  await expect(page.getByText('No unread notifications')).toBeVisible();
  const doctor = await browser.newPage();
  await loginDemo(doctor, 'Doctor');
  await doctor.goto('/doctor/visit/' + visit.id);
  await doctor.getByText('Patient-reported medicine log').click();
  await expect(doctor.getByText('0 taken · 1 skipped · 0 unreported past entries')).toBeVisible();
  await expect(doctor.getByText(/Taken → Skipped/)).toBeVisible();
  await doctor.close();

  // An old, unreported entry remains in the tracker but cannot keep a course active forever.
  await page.clock.setFixedTime(new Date(doseAt + 46 * 86400000));
  await page.goto('/patient/home');
  await expect(page.getByRole('button', { name: '0 Active prescriptions' })).toBeVisible();
  await page.getByRole('button', { name: 'Prescriptions', exact: true }).click();
  await expect(page.locator('.visit-line')).toContainText('Aditi Rao');
  const correction = await update(visit.id, 'draft', {
    revision: signed.revision,
    summary: 'New fictional note',
    instructions: 'Later visit directions',
    medicines: [],
    followUp: '',
  });
  await update(visit.id, 'sign', { revision: correction.revision });
  await page.goto('/patient/medicines');
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.getByRole('button', { name: 'View earlier prescription' }).click();
  await expect(sheet).toContainText('Superseded revision 1');
  await expect(sheet).toContainText('Example M');
  await expect(sheet).not.toContainText('Later visit directions');
  await expect(sheet.getByRole('button', { name: 'Download prescription' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Open full visit' }).click();
  await expect(page.getByText('Later visit directions')).toBeVisible();
});

test('a reminder opens the exact dose, snoozing preserves its time, and a replaced reminder cannot be recorded', async ({
  page,
  request,
}) => {
  const { login, sign, update, visit } = await sampleVisit(request, 'Aruna', 27);
  const time = new Date(Date.now() + 19800000 + 3500).toISOString();
  const med = {
    name: 'Example K',
    instructions: 'Example schedule only',
    times: [time.slice(11, 16)],
    start: time.slice(0, 10),
    days: 2,
  };
  const result = await sign({ medicines: [med] });
  const dose = result.doses![0];
  await page.setViewportSize({ width: 360, height: 760 });
  await login(page);
  await page.getByRole('button', { name: 'Review reminder' }).click({ timeout: 19000 });
  await expect(page).toHaveURL('/patient/medicines?entry=' + dose.id);
  await expect(page.locator('.dose')).toHaveCount(1);
  await expect(page.locator('.dose')).toContainText(med.name);
  await page.getByRole('button', { name: 'Snooze 10 min' }).click();
  await expect(page.locator('.dose')).toContainText('Reminder');
  await expect(page.locator('.dose')).toContainText(time.slice(11, 16) + ' IST');
  const draft = await update(visit.id, 'draft', {
    revision: result.revision,
    summary: 'New fictional note',
    instructions: 'Example only',
    followUp: '',
    medicines: [],
  });
  await update(visit.id, 'sign', { revision: draft.revision });
  await page.reload();
  await expect(page.getByText('This reminder is no longer active')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Taken', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show full schedule' }).click();
  await expect(page).toHaveURL('/patient/medicines');
  await expect(page.getByText('No medicines scheduled today')).toBeVisible();
  await page.goto('/patient/home');
  await expect(page.getByRole('button', { name: 'Review reminder' })).toHaveCount(0);
});
