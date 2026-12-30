import { test, expect } from '@playwright/test';
import { jsPDF } from 'jspdf';
import { loginDemo, sampleVisit } from './support';

test('the patient previews local PDF text, reviews source fields and shares only with their doctor', async ({
  browser,
  request,
}) => {
  const patient = await browser.newPage({ viewport: { width: 375, height: 740 } });
  const doctor = await browser.newPage();
  const { login, visit, update } = await sampleVisit(request, 'Diya', 37);
  await login(patient);
  await patient.goto('/patient/visit/' + visit.id);
  const pdf = new jsPDF();
  pdf.text(
    ['Title: Fictional referral', 'Date: 10/05/2025', 'Reference: REF-105', 'Prior visit narrative.'],
    15,
    22,
  );
  let writes = 0;
  patient.on('request', (req) => {
    if (req.postData()?.includes('Prior visit narrative.') && req.method() !== 'GET') writes++;
  });
  await patient.getByRole('button', { name: 'Add document' }).click();
  const dialog = patient.getByRole('dialog');
  await dialog.getByLabel('Read a file').setInputFiles({
    name: 'demo.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(pdf.output('arraybuffer')),
  });
  await expect(dialog.getByLabel('Document text')).toHaveValue(/Prior visit narrative/, { timeout: 10000 });
  await dialog.getByRole('button', { name: 'Review details' }).click();
  await expect(dialog.getByLabel('Document title')).toHaveValue('Fictional referral');
  await expect(dialog.getByLabel('Document date')).toHaveValue('2025-05-10');
  await expect(dialog.getByLabel('Reference number')).toHaveValue('REF-105');
  await expect(dialog.locator('mark')).toHaveCount(3);
  await dialog.getByLabel('Reference number').fill('REF-106');
  const submit = dialog.getByRole('button', { name: 'Share with Dr. Aditi Rao' });
  await expect(submit).toBeDisabled();
  expect(writes).toBe(0);
  await dialog.getByRole('checkbox').check();
  await submit.click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toBe(1);
  await patient.reload();
  await patient.getByRole('button', { name: /Fictional referral/ }).click();
  await expect(dialog).toContainText('REF-106');
  await expect(dialog).toContainText('Prior visit narrative.');
  await expect(dialog).toContainText('REF-105');
  await dialog.getByRole('button', { name: 'Remove document' }).click();
  await dialog.getByRole('button', { name: 'Confirm removal' }).click();
  await expect(patient.getByRole('button', { name: 'Add document' })).toBeVisible();
  await patient.getByRole('button', { name: 'Add document' }).click();
  await dialog
    .getByLabel('Read a file')
    .setInputFiles({ name: 'invalid.pdf', mimeType: 'application/pdf', buffer: Buffer.from('bad file') });
  await expect(dialog.getByRole('alert')).toContainText('Paste');
  await dialog.getByLabel('Document text').fill('Summary of earlier sample visit.\nReference: 0014');
  await dialog.getByRole('button', { name: 'Review details' }).click();
  await dialog.getByLabel('Document title').fill('Previous visit note');
  await dialog.getByRole('checkbox').check();
  await submit.click();
  await expect(dialog).toHaveCount(0);
  await update(visit.id, 'start');
  await loginDemo(doctor, 'Doctor');
  await doctor.goto('/doctor/visit/' + visit.id);
  await doctor.getByRole('button', { name: /Previous visit note/ }).click();
  await expect(doctor.getByRole('dialog')).toContainText('Summary of earlier sample visit.');
  await expect(doctor.getByRole('dialog')).toContainText('Patient-provided');
  await expect(doctor.getByRole('dialog')).toContainText('Local extraction');
  await expect(doctor.getByRole('dialog').locator('mark')).toContainText('0014');
  await expect(doctor.getByRole('button', { name: 'Remove document' })).toHaveCount(0);
  await doctor.goto('/doctor/call/' + visit.id);
  await expect(doctor.getByRole('button', { name: /Previous visit note/ })).toBeVisible();
  await patient.reload();
  await patient.getByRole('button', { name: /Previous visit note/ }).click();
  await expect(dialog.getByRole('button', { name: 'Remove document' })).toHaveCount(0);
  expect(
    await patient.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  await Promise.all([patient.close(), doctor.close()]);
});
