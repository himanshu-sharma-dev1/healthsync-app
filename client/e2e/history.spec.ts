import { test, expect } from '@playwright/test';
import { loginDemo, sampleVisit } from './support';

test('return visits show linked signed sources, searchable records and exact patient instructions', async ({
  browser,
  request,
}) => {
  const { login, make, sign, visit } = await sampleVisit(request, 'Isha', 20);
  const patient = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await login(patient);
  await patient.goto('/patient/records');
  await expect(patient.getByText('No signed records yet')).toBeVisible();
  const [sandbox] = await Promise.all([
    patient.waitForEvent('popup'),
    patient.getByRole('link', { name: 'Open demo patient login' }).click(),
  ]);
  await expect(sandbox.getByRole('button', { name: 'Patient portal' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await sandbox.close();
  await expect(patient).toHaveURL(/patient\/records$/);
  await sign({
    summary: 'A fictional evening journal was discussed.',
    instructions: 'Bring the fictional journal to your next appointment.',
  });
  const next = await make(22, '16:30');
  await patient.goto('/patient/visit/' + next.id);
  await patient.getByText('Edit visit details').click();
  await patient.getByRole('dialog').getByLabel('Reason for visit').fill('keeping a diary');
  await patient.getByText('Save visit details').click();
  await expect(patient.getByRole('dialog')).toHaveCount(0);
  await patient.getByText('Find past notes related to this intake').click();
  await expect(patient.getByText(/Local search · MiniLM/)).toBeVisible();
  await expect(patient.getByRole('button', { name: /Revision .*journal/ }).first()).toBeVisible();
  const doctor = await browser.newPage();
  await loginDemo(doctor, 'Doctor');
  await doctor.goto('/doctor/visit/' + next.id);
  await expect(doctor.getByRole('heading', { name: 'Previous visits' })).toBeVisible();
  await expect(doctor.locator('.consult-brief')).toContainText('A fictional evening journal was discussed.');
  await expect(doctor.locator('.consult-brief')).toContainText('Patient-reported allergies');
  await doctor.getByText('Find past notes related to this intake').click();
  await expect(doctor.getByText(/Local search · MiniLM/)).toBeVisible();
  await expect(doctor.getByRole('button', { name: /Revision .*journal/ }).first()).toBeVisible();
  await doctor.getByRole('button', { name: 'Start consultation' }).click();
  await doctor.getByLabel('Visit summary').fill('Working copy from the later visit');
  await doctor.getByLabel('Search signed history').fill('What did we discuss about the evening journal?');
  await doctor.getByRole('button', { name: 'Find passages' }).click();
  await expect(doctor.locator('.source-answer').first()).toContainText(
    'A fictional evening journal was discussed.',
  );
  await doctor
    .locator('.source-answer')
    .first()
    .getByRole('button', { name: /Open source/ })
    .click();
  await expect(doctor).toHaveURL(new RegExp(visit.id + '$'));
  await doctor.getByRole('button', { name: /Back to current visit/ }).click();
  await expect(doctor).toHaveURL(new RegExp(next.id + '$'));
  await expect(doctor.getByLabel('Visit summary')).toHaveValue('Working copy from the later visit');
  await doctor.getByRole('button', { name: 'Patient timeline' }).click();
  await expect(doctor.getByLabel('Patient records')).toHaveValue(visit.patient.id);
  await expect(doctor.getByText('A fictional evening journal was discussed.')).toBeVisible();
  await patient.goto('/patient/records');
  await expect(patient.getByRole('status', { name: 'Record count' })).toHaveText('1 signed visit');
  await patient.getByLabel('Search signed records').fill('unrelated');
  await expect(patient.getByRole('status', { name: 'Record count' })).toHaveText('0 of 1 signed visit');
  await expect(patient.getByText('No matching records')).toBeVisible();
  await patient.getByRole('button', { name: 'Clear filters' }).click();
  await patient.getByLabel('Search signed records').fill('journal');
  await expect(patient.locator('.dated-record mark').first()).toHaveText('journal');
  await expect(patient.getByRole('button', { name: 'Clear filters' })).toBeVisible();
  await expect(patient.getByText('A fictional evening journal was discussed.')).toBeVisible();
  expect(await patient.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
    0,
  );
  await patient.getByRole('button', { name: 'Find related notes' }).click();
  const lookup = patient.getByRole('dialog');
  await lookup.getByLabel('What do you remember?').fill('diary');
  await lookup.getByRole('button', { name: 'Find passages' }).click();
  await expect(lookup).toContainText('Local MiniLM + keywords');
  await expect(lookup.locator('.source-answer').first()).toContainText('journal');
  await lookup.getByRole('button', { name: 'Open signed visit' }).first().click();
  await expect(patient).toHaveURL(new RegExp(visit.id + '$'));
  await patient.goto('/patient/assistant');
  await patient.getByRole('button', { name: 'Suggestions', exact: true }).click();
  await patient.getByRole('button', { name: 'My latest instructions' }).click();
  await expect(patient.getByText('Bring the fictional journal to your next appointment.')).toBeVisible();
  await patient.getByLabel('Ask a question').fill('How do I book an appointment?');
  await patient.getByRole('button', { name: 'Ask assistant' }).click();
  await patient.getByRole('button', { name: 'Find a doctor', exact: true }).click();
  await expect(patient).toHaveURL(/patient\/book$/);
  await Promise.all([patient.close(), doctor.close()]);
});
