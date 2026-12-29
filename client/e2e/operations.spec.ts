import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign in' }).click();
  const form = page.locator('form');
  await form.getByLabel('Email address').fill(email);
  await form.getByLabel('Password').fill(password);
  await form.getByRole('button', { name: 'Sign in' }).click();
}

test('approve a clinician, set their hours and resolve an uncertain patient checkout', async ({
  browser,
}) => {
  const admin = await browser.newPage(),
    doctor = await browser.newPage();
  const patient = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const doctorEmail = randomUUID() + '@example.test';
  const patientEmail = randomUUID() + '@example.test';
  const password = randomUUID();
  await admin.goto('/login');
  await admin.getByRole('button', { name: 'Admin portal' }).click();
  await admin.getByRole('button', { name: 'Open sandbox' }).click();
  await admin.getByRole('button', { name: 'Manage people' }).click();
  await admin.getByRole('button', { name: 'Add doctor' }).click();
  const dialog = admin.getByRole('dialog');
  for (const [label, value] of Object.entries({
    'First name': 'Demo',
    'Last name': 'Clinician',
    Email: doctorEmail,
    'Initial password': password,
    Specialty: 'Test practice',
    Languages: 'English',
    'Experience in years': '4',
    'Fee in INR': '525',
  })) {
    await dialog.getByLabel(label, { exact: true }).fill(value);
  }
  await dialog.getByRole('button', { name: 'Add for review' }).click();
  const account = admin.locator('.person-row').filter({ hasText: doctorEmail });
  await admin.getByRole('button', { name: 'Awaiting approval' }).click();
  await expect(account.getByText('Review', { exact: true })).toBeVisible();
  await account.getByRole('button', { name: 'Approve' }).click();
  await expect(account).toHaveCount(0);
  await admin.getByRole('button', { name: 'Doctors', exact: true }).click();
  await expect(account.getByText('Active', { exact: true })).toBeVisible();
  await account.getByRole('button', { name: 'Suspend' }).click();
  await admin.getByRole('button', { name: 'Keep active' }).click();
  await expect(account.getByText('Active', { exact: true })).toBeVisible();
  await account.getByRole('button', { name: 'Suspend' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Confirm suspension' }).click();
  await admin.getByRole('button', { name: 'Suspended', exact: true }).click();
  await expect(account.getByText('Suspended', { exact: true })).toBeVisible();
  await account.getByRole('button', { name: 'Restore' }).click();
  await expect(account).toHaveCount(0);
  await signIn(doctor, doctorEmail, password);
  await doctor.getByRole('button', { name: 'Edit availability' }).click();
  await doctor.getByLabel('Start time').fill('11:00');
  await doctor.getByLabel('End time').fill('15:00');
  await doctor.getByRole('button', { name: 'Save hours' }).click();
  await expect(doctor.getByText('Hours saved')).toBeVisible();

  await patient.goto('/doctors');
  await expect(patient.getByText('Dr. Demo Clinician')).toHaveCount(0);
  await patient.goto('/register');
  for (const [label, value] of Object.entries({
    'First name': 'Case',
    'Last name': 'Tester',
    'Email address': patientEmail,
    Password: password,
  })) {
    await patient.getByLabel(label, { exact: true }).fill(value);
  }
  await patient.getByRole('button', { name: 'Create account' }).click();
  await patient.getByRole('button', { name: 'Book appointment' }).first().click();
  await patient.getByRole('button', { name: 'Choose Demo Clinician' }).click();
  await patient.getByRole('button', { name: '11:00' }).click();
  await expect(patient.getByRole('button', { name: '09:00' })).toHaveCount(0);
  await patient.getByLabel('Reason for visit').fill('Fictional check-in');
  await patient.getByRole('button', { name: 'Reserve appointment' }).click();
  await patient.getByText('Test options', { exact: true }).click();
  await patient.getByLabel('Test outcome').selectOption('declined');
  await patient.getByRole('button', { name: 'Pay ₹525' }).click();
  await expect(patient.getByRole('alert')).toContainText('Payment declined');
  await expect(patient.getByText('Download receipt')).toHaveCount(0);
  await patient.getByLabel('Test outcome').selectOption('delayed');
  await patient.getByRole('button', { name: 'Pay ₹525' }).click();
  await expect(patient.getByText('Payment under review.')).toBeVisible();
  await admin.getByRole('link', { name: 'Overview', exact: true }).click();
  await admin
    .getByRole('button', { name: /Case Tester/ })
    .first()
    .click();
  await expect(admin.getByText('Fictional check-in')).toHaveCount(0);
  await admin.getByRole('button', { name: 'Check payment' }).click();
  await expect(admin.getByRole('button', { name: 'Download receipt' })).toBeVisible();
  await patient.reload();
  await expect(patient.getByText('Download receipt')).toBeVisible();
  await patient.getByRole('button', { name: 'Reschedule' }).click();
  await patient.getByRole('button', { name: '13:30' }).click();
  await patient.getByRole('button', { name: 'Confirm new time' }).click();
  await expect(patient.getByText(/13:30 IST/).first()).toBeVisible();
  await patient.getByRole('button', { name: 'Cancel visit' }).click();
  await patient.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(patient.getByText('Refunded', { exact: true })).toBeVisible();
  await patient.getByRole('button', { name: 'Book another time' }).click();
  await expect(patient.getByRole('heading', { name: 'Available times' })).toBeVisible();
  await patient.getByRole('button', { name: 'Sign out' }).click();
  await signIn(patient, patientEmail, password);
  await patient.getByRole('button', { name: 'Open menu' }).click();
  await patient.getByRole('link', { name: 'Payments', exact: true }).click();
  await expect(patient.locator('.payment-row').getByText('Refunded', { exact: true })).toBeVisible();
  await patient.getByRole('button', { name: 'Refunded', exact: true }).click();
  expect(
    await patient.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  const [receipt] = await Promise.all([
    patient.waitForEvent('download'),
    patient.getByRole('button', { name: 'Download receipt' }).click(),
  ]);
  const receiptText = (await readFile(await receipt.path())).toString('latin1');
  expect(receiptText).toContain('Refunded in full');
  expect(receiptText).toContain('INR 525.00');
  expect(receiptText).toContain('Net paid');
  expect(receiptText).toContain('INR 0.00');
  await patient.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(patient.getByText('No payments in this view')).toBeVisible();
  expect(
    await patient.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  for (const page of [patient, doctor, admin]) await page.close();
});
