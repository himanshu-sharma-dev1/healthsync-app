import { test, expect } from '@playwright/test';
import { sampleVisit, loginDemo } from './support';

test('patient controls alert preferences and can correct a self-report without changing the signed schedule', async ({
  page,
  browser,
  request,
}) => {
  const { login, sign, visit } = await sampleVisit(request, 'Devika', 45);
  const doseAt = Math.floor((Date.now() + 4000) / 60000) * 60000;
  const clinicTime = new Date(doseAt + 19800000).toISOString();
  await sign({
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
  await page.goto('/patient/medicines');
  await expect.poll(() => Date.now(), { timeout: 6000 }).toBeGreaterThanOrEqual(doseAt);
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
});
