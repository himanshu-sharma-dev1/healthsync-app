import { test, expect } from '@playwright/test';
import { loginDemo, sampleVisit, clinicDay } from './support';

test('a patient starts with symptoms, keeps the intake in the booking and verifies the next step', async ({
  page,
}) => {
  await loginDemo(page, 'Patient');
  await expect(page.getByRole('button', { name: 'More', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Start a visit', exact: true }).click();
  const reason = 'I noticed a change yesterday. It feels the same.';
  await page.getByLabel('What would you like to discuss?').fill(reason);
  await page.getByRole('button', { name: 'Review my note' }).click();
  await expect(page.getByText('What would you like to ask the doctor?')).toBeVisible();
  await expect(page.locator('mark').first()).toContainText('yesterday');
  await page.getByRole('button', { name: 'Choose a doctor' }).click();
  await page.getByRole('button', { name: 'Choose Tara Reddy' }).click();
  await expect(page.getByLabel('Reason for visit')).toHaveValue(reason);
  await page.getByRole('button', { name: '10:00', exact: true }).click();
  await page.getByRole('button', { name: 'Reserve appointment' }).click();
  await page.getByRole('button', { name: /^Pay ₹/ }).click();
  await page.getByRole('button', { name: 'Check in', exact: true }).click();
  await expect(page.getByText(reason, { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Care assistant', exact: true }).click();
  await page.getByRole('button', { name: 'Briefing', exact: true }).click();
  await page.getByRole('button', { name: 'Run briefing' }).click();
  await expect(page.getByText('Confirmed visits', { exact: true })).toBeVisible();
  await expect(page.getByText(/Local checks/).first()).toBeVisible();
});

test('doctor orders, lab verifies, doctor releases, pharmacy tracks the signed balance and patient sees both', async ({
  browser,
  request,
}) => {
  const example = await sampleVisit(request, 'Nalini', 28, '16:00');
  const { id } = await example.sign({
    medicines: [
      {
        name: 'Fictional Z',
        instructions: 'Training only',
        start: clinicDay(1),
        times: ['10:00'],
        days: 3,
      },
    ],
  });
  const doctor = await browser.newPage(),
    lab = await browser.newPage(),
    patient = await browser.newPage(),
    pharmacy = await browser.newPage();
  await loginDemo(doctor, 'Doctor');
  await doctor.goto('/doctor/visit/' + id);
  await doctor.getByLabel('Test requested').fill('Example panel 7');
  await doctor.getByRole('button', { name: 'Place order' }).click();
  await expect(doctor.getByText('Example panel 7', { exact: true })).toBeVisible();
  await loginDemo(lab, 'Laboratory');
  await lab.getByRole('button', { name: /Example panel 7/ }).click();
  for (const name of ['Accept order', 'Record collection', 'Begin processing'])
    await lab.getByRole('button', { name, exact: true }).click();
  await lab.getByLabel('Report text').fill('Verified synthetic report.');
  await lab.getByRole('button', { name: 'Verify report' }).click();
  await expect(lab.getByText('Verified synthetic report.')).toBeVisible();
  await example.login(patient);
  await patient.goto('/patient/care');
  await expect(patient.getByText('Example panel 7').first()).toBeVisible();
  await expect(patient.getByText('Verified synthetic report.')).toHaveCount(0);
  await doctor.reload();
  await doctor.getByLabel('Review for the patient').fill('Reviewed at the practice visit.');
  await doctor.getByRole('button', { name: 'Release to patient' }).click();
  await expect(doctor.getByText('Reviewed at the practice visit.')).toBeVisible();
  await patient.reload();
  await patient.getByRole('button', { name: /Example panel 7/ }).click();
  await expect(patient.getByText('Verified synthetic report.')).toBeVisible();
  await expect(patient.getByText('Reviewed at the practice visit.')).toBeVisible();
  await loginDemo(pharmacy, 'Pharmacy');
  await pharmacy.getByRole('button', { name: /Fictional Z/ }).click();
  await expect(pharmacy.getByRole('heading', { name: 'Fictional Z', exact: true })).toBeVisible();
  await pharmacy.getByRole('button', { name: 'Medicine reference' }).click();
  await expect(pharmacy.getByRole('dialog').getByLabel('Reference product')).toBeVisible();
  await pharmacy.getByRole('dialog').getByLabel('Close', { exact: true }).click();
  await expect(pharmacy.getByRole('button', { name: 'Record handoff' })).toBeDisabled();
  await pharmacy.getByLabel('Units to hand over').fill('1');
  await expect(
    pharmacy.getByRole('button', { name: 'Record handoff · 1 unit', exact: true }),
  ).toBeEnabled();
  await pharmacy.getByRole('button', { name: 'Record handoff' }).click();
  await expect(pharmacy.getByText('1 of 3 units handed over')).toBeVisible();
  await pharmacy.reload();
  await expect(pharmacy.getByText('1 of 3 units handed over')).toBeVisible();
  await pharmacy.getByRole('button', { name: 'Use remaining (2)' }).click();
  await pharmacy.getByRole('button', { name: 'Record handoff' }).click();
  await expect(pharmacy.getByText('3 of 3 units handed over')).toBeVisible();
  await patient.goto('/patient/care?view=pharmacy');
  await patient.getByRole('button', { name: /Fictional Z/ }).click();
  await expect(patient.getByText('3 of 3 units handed over')).toBeVisible();
  for (const p of [doctor, lab, pharmacy, patient]) await p.close();
});
test('intake suggestions add only the words the patient reviewed and carry them into booking', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 820 });
  await loginDemo(page, 'Patient');
  await page.goto('/patient/start');
  const textarea = page.getByLabel('What would you like to discuss?');
  const original = 'I noticed a change yesterday.';
  await textarea.fill(original);
  await page.getByRole('button', { name: 'Review my note' }).click();
  await page.getByRole('button', { name: 'Are you taking any medicines?' }).click();
  await page.getByLabel('Are you taking any medicines?').fill('No example medicines.');
  await expect(textarea).toHaveValue(original);
  await page.getByRole('button', { name: 'Add to my note' }).click();
  const expected = original + '\nMedicines — No example medicines.';
  await expect(textarea).toHaveValue(expected);
  await page.getByRole('button', { name: 'Review my note' }).click();
  await expect(page.locator('.review-sheet mark').last()).toContainText('No example medicines');
  await page.getByRole('button', { name: 'Choose a doctor' }).click();
  await page.getByRole('button', { name: 'Choose Aditi Rao' }).click();
  await expect(page.getByLabel('Reason for visit')).toHaveValue(expected);
});
