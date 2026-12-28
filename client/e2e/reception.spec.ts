import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

test('reception can book a visit and the patient can privately complete intake and save the slot', async ({
  browser,
}) => {
  const staff = await browser.newPage(),
    patient = await browser.newPage({ viewport: { width: 375, height: 812 } }),
    doctor = await browser.newPage();
  const email = randomUUID() + '@example.test',
    password = randomUUID();
  await staff.goto('/login');
  await staff.getByRole('button', { name: 'Admin portal' }).click();
  await staff.getByRole('button', { name: 'Open sandbox' }).click();
  await staff.getByRole('button', { name: 'Reception', exact: true }).click();
  await staff.getByRole('button', { name: 'Register patient' }).click();
  const dialog = staff.getByRole('dialog');
  for (const [field, value] of Object.entries({
    'First name': 'Nia',
    'Last name': 'Jain',
    Email: email,
    'Initial password': password,
  }))
    await dialog.getByLabel(field, { exact: true }).fill(value);
  await dialog.getByRole('button', { name: 'Register and book' }).click();
  await expect(staff.getByText('Nia Jain').first()).toBeVisible();
  await staff.getByRole('button', { name: 'Choose Aditi Rao' }).click();
  await staff.getByRole('button', { name: '14:00' }).first().click();
  await expect(staff.getByLabel('Reason for visit')).toHaveCount(0);
  await staff.getByRole('button', { name: 'Reserve appointment' }).click();
  await staff.getByRole('button', { name: 'Collect ₹650' }).click();
  await staff.getByRole('button', { name: 'Check in', exact: true }).click();
  await expect(staff.getByText('Checked in', { exact: true })).toBeVisible();
  await patient.goto('/login');
  await patient.getByRole('button', { name: 'Sign in' }).click();
  const form = patient.locator('form');
  await form.getByLabel('Email address').fill(email);
  await form.getByLabel('Password').fill(password);
  await form.getByRole('button', { name: 'Sign in' }).click();
  await patient
    .getByRole('button', { name: /Aditi Rao/ })
    .first()
    .click();
  await patient.getByRole('button', { name: 'Add visit details' }).click();
  await patient.getByLabel('Reason for visit').fill('Fictional private intake');
  await patient.getByRole('button', { name: 'Save visit details' }).click();
  await expect(patient.getByText('Fictional private intake')).toBeVisible();
  const [ics] = await Promise.all([
    patient.waitForEvent('download'),
    patient.getByRole('button', { name: 'Add to calendar' }).click(),
  ]);
  const calendar = await readFile(await ics.path(), 'utf8');
  expect(calendar).toContain('BEGIN:VCALENDAR');
  expect(calendar).toMatch(/DTSTART:\d{8}T083000Z/);
  expect(calendar).toMatch(/DTEND:\d{8}T090000Z/);
  expect(calendar).not.toContain('Fictional private intake');
  expect(
    await patient.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  await staff.reload();
  await expect(staff.getByText('Checked in', { exact: true })).toBeVisible();
  await expect(staff.getByText('Fictional private intake')).toHaveCount(0);
  const visitUrl = staff.url();
  await staff.goto('/admin/audit');
  await staff.getByRole('searchbox', { name: 'Search operations' }).fill('Nia Jain');
  await staff.getByRole('button', { name: 'Accounts', exact: true }).click();
  await expect(staff.getByText(/Slot reserved at reception/)).toHaveCount(0);
  await staff.getByRole('button', { name: 'Visits', exact: true }).click();
  await expect(staff.getByText('Fictional private intake')).toHaveCount(0);
  await staff
    .locator('.timeline>div')
    .filter({ hasText: 'Slot reserved at reception' })
    .getByRole('button', { name: 'Open visit' })
    .click();
  await expect(staff).toHaveURL(visitUrl);
  await staff.goto('/admin/reception');
  await staff.getByRole('button', { name: /Next visit/ }).click();
  await expect(staff.getByRole('button', { name: /Nia Jain/ }).first()).toBeVisible();
  await expect(staff.getByRole('button', { name: /Nia Jain.*14:00 IST/ })).toBeVisible();
  await doctor.goto('/login');
  await doctor.getByRole('button', { name: 'Doctor portal' }).click();
  await doctor.getByRole('button', { name: 'Open sandbox' }).click();
  await doctor
    .getByRole('button', { name: /Nia Jain/ })
    .first()
    .click();
  await expect(doctor.getByText('Fictional private intake')).toBeVisible();
  await patient.getByRole('button', { name: 'Open menu' }).click();
  await patient.getByRole('link', { name: 'My profile' }).click();
  await patient.getByLabel('Current password').fill(password);
  const next = randomUUID();
  await patient.getByLabel('New password', { exact: true }).fill(next);
  await patient.getByLabel('Confirm new password').fill(next);
  await patient.getByRole('button', { name: 'Change password' }).click();
  await expect(patient.getByText(/Password updated/)).toBeVisible();
  for (const p of [staff, patient, doctor]) await p.close();
});
