import { test, expect } from '@playwright/test';
import { clinicDay, loginDemo, sampleVisit } from './support';

test('patient, reception and doctor coordinate a recheck without sharing private notes with reception', async ({
  browser,
  request,
}) => {
  const { sign, login, visit } = await sampleVisit(request, 'Anika', 11);
  await sign({ followUp: clinicDay(12) });
  const patient = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const staff = await browser.newPage();
  const doctor = await browser.newPage();
  await login(patient);
  const quickRecheck = patient.getByRole('button', { name: /Dr. Aditi Rao.*Schedule recheck/i });
  for (const width of [1440, 1040, 375]) {
    await patient.setViewportSize({ width, height: 812 });
    await expect(quickRecheck).toBeVisible();
    await expect(quickRecheck).not.toContainText('Completed');
    expect(
      await quickRecheck.locator('b').evaluate((name) => {
        const text = document.createRange();
        text.selectNodeContents(name);
        // The title and the name are separate text nodes. They should share one baseline.
        return new Set(Array.from(text.getClientRects(), (rect) => rect.top)).size;
      }),
    ).toBe(1);
  }
  await quickRecheck.click();
  await expect(patient).toHaveURL('/patient/follow/' + visit.id);
  await expect(patient.getByRole('heading', { name: 'Book a follow-up' })).toBeVisible();
  await patient.goto('/patient/home');
  await patient.getByRole('button', { name: 'Open menu' }).click();
  await patient.getByRole('link', { name: 'Follow-ups' }).click();
  await patient.getByRole('button', { name: 'Request booking help' }).click();
  await expect(patient.getByText('Booking help requested', { exact: true })).toBeVisible();
  expect(
    await patient.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  await loginDemo(staff, 'Admin');
  await staff.getByRole('button', { name: /Follow-up queue/ }).click();
  await staff.getByLabel('Search follow-ups').fill('Anika');
  await staff.getByRole('button', { name: 'Take ownership' }).click();
  await expect(staff.getByText(/Assigned to Vikram Das/)).toBeVisible();
  await staff.getByRole('button', { name: 'Invite patient' }).click();
  await expect(staff.getByRole('dialog')).toContainText('Choose a time or request help');
  await staff.getByRole('button', { name: 'Send invitation' }).click();
  await expect(
    staff.locator('.follow-card .status').filter({ hasText: /^Awaiting patient$/ }),
  ).toBeVisible();
  await staff.getByLabel('Filter follow-ups').selectOption('waiting');
  await expect(staff.getByRole('button', { name: 'Schedule recheck' })).toBeVisible();
  await expect(staff.getByText('Sample private instructions')).toHaveCount(0);
  await patient.goto('/patient/notifications');
  await expect(patient.getByText('Follow-up invitation').first()).toBeVisible();
  await expect(patient.getByText(/Choose a time or request help/).first()).toBeVisible();
  await staff.getByRole('button', { name: 'Schedule recheck' }).click();
  await staff.getByRole('button', { name: '15:30', exact: true }).click();
  await staff.getByRole('button', { name: 'Reserve appointment' }).click();
  await staff.getByRole('button', { name: 'Collect ₹650' }).click();
  await expect(staff.getByText('Payment verified').first()).toBeVisible();
  await loginDemo(doctor, 'Doctor');
  await doctor.goto('/doctor/visit/' + visit.id);
  await expect(doctor.getByRole('button', { name: 'Open linked appointment' })).toBeVisible();
  await patient.goto('/patient/follow-ups');
  await patient.getByRole('button', { name: /Booked/ }).click();
  await patient.getByRole('button', { name: 'Open linked appointment' }).click();
  await expect(patient.getByText(/15:30/).first()).toBeVisible();
  await expect(patient.getByText('Fictional signed summary')).toHaveCount(0);
  for (const p of [patient, staff, doctor]) await p.close();
});
