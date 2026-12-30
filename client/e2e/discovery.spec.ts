import { test, expect } from '@playwright/test';
import { clinicDay, loginDemo, sampleVisit } from './support';

test('intake stays in the tab through doctor discovery and clears after a confirmed reservation', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 375, height: 820 });
  await loginDemo(page, 'Patient');
  await page.goto('/patient/start');
  const note = 'Fictional intake in this tab only.';
  const input = page.getByLabel('What would you like to discuss?');
  await input.fill(note);
  await page.getByRole('button', { name: /Browse doctors/ }).click();
  await page.getByRole('button', { name: 'Choose Aditi Rao' }).click();
  const reason = page.getByLabel('Reason for visit');
  await expect(reason).toHaveValue(note);
  await reason.fill(note + ' Updated.');
  await page
    .getByRole('link', { name: 'Start a visit', exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await expect(input).toHaveValue(note + ' Updated.');
  expect(
    await page.evaluate(() => JSON.stringify([sessionStorage, localStorage, location.href])),
  ).not.toContain(note);
  await page.getByRole('button', { name: 'Choose a doctor' }).click();
  await page.getByLabel('Search doctors').fill('Rao');
  await page.getByLabel('Visit date').fill(clinicDay(72));
  await page.getByLabel('Time of day').selectOption('afternoon');
  await expect(page.getByRole('button', { name: 'Aditi Rao at 09:00' })).toHaveCount(0);
  const time = page.getByRole('button', { name: 'Aditi Rao at 12:00' });
  await expect(time).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
    0,
  );
  await time.click();
  await expect(page.getByLabel('Consultation date')).toHaveValue(clinicDay(72));
  await expect(page.getByRole('button', { name: '12:00', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByLabel('Search doctors')).toHaveValue('Rao');
  await expect(page.getByLabel('Time of day')).toHaveValue('afternoon');
  await time.click();
  await page.getByRole('button', { name: 'Reserve appointment' }).click();
  await page.getByRole('button', { name: /^Pay ₹/ }).click();
  await expect(page.getByRole('heading', { name: 'Appointment confirmed' })).toBeVisible();
  const id = page.url().split('/').pop();
  await page
    .getByRole('link', { name: 'Find care', exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await expect(input).toHaveValue('');
  const doctor = await browser.newPage();
  await loginDemo(doctor, 'Doctor');
  await doctor.goto('/doctor/visit/' + id);
  await expect(doctor.getByText(note + ' Updated.', { exact: true }).first()).toBeVisible();
  await doctor.close();
});

test('a competing booking disables the stale time and lets the patient switch without losing the note', async ({
  page,
  request,
}) => {
  await loginDemo(page, 'Patient');
  await page.goto('/patient/book');
  await page.getByLabel('Visit date').fill(clinicDay(74));
  await page.getByRole('button', { name: 'Aditi Rao at 09:00' }).click();
  await page.getByLabel('Reason for visit').fill('My draft');
  const reserve = page.getByRole('button', { name: 'Reserve appointment' });
  await expect(reserve).toBeEnabled();
  await sampleVisit(request, 'Another', 74, '09:00');
  await reserve.click();
  await expect(page.getByText(/slot just became unavailable/)).toBeVisible();
  await expect(reserve).toBeDisabled();
  await page.getByRole('button', { name: '09:30', exact: true }).click();
  await expect(page.getByLabel('Reason for visit')).toHaveValue('My draft');
  await expect(reserve).toBeEnabled();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await loginDemo(page, 'Patient');
  await page.getByRole('link', { name: 'Start a visit', exact: true }).click();
  await expect(page.getByLabel('What would you like to discuss?')).toHaveValue('');
});

test('when grouped openings fail, patients can check a doctor individually and retry the directory', async ({
  page,
}) => {
  await loginDemo(page, 'Patient');
  const url = '**/api/directory/openings?*';
  await page.route(url, (route) => route.fulfill({ status: 503, json: { message: 'Unavailable' } }));
  await page.goto('/patient/book');
  await expect(page.getByRole('alert')).toContainText('Couldn’t load times');
  await expect(page.getByRole('button', { name: /Aditi Rao at/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Choose Aditi Rao' }).click();
  await expect(page.getByRole('button', { name: '11:30', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.unroute(url);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('button', { name: /Aditi Rao at/ }).first()).toBeVisible();
});

test('the care assistant rechecks an old suggestion and keeps intake private', async ({
  page,
  request,
}) => {
  await loginDemo(page, 'Patient');
  await page.goto('/patient/start');
  const note = 'Only for my next fictional consultation.';
  await page.getByLabel('What would you like to discuss?').fill(note);
  await page.getByRole('link', { name: 'Care assistant', exact: true }).click();
  const question = 'Find a slot with Aditi Rao on ' + clinicDay(76);
  await page.getByLabel('Ask a question').fill(question);
  const prompt = page.waitForRequest((req) => req.url().endsWith('/api/ai/chat'));
  await page.getByRole('button', { name: 'Ask assistant' }).click();
  expect((await prompt).postDataJSON()).toEqual({ message: question, thread: 'new' });
  const choice = page.getByRole('button', { name: /Dr. Aditi Rao.*09:00/ });
  await expect(choice).toBeVisible();
  await sampleVisit(request, 'Another', 76, '09:00');
  await choice.click();
  await expect(page.getByLabel('Consultation date')).toHaveValue(clinicDay(76));
  await expect(page.getByText(/slot just became unavailable/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reserve appointment' })).toBeDisabled();
  await expect(page.getByLabel('Reason for visit')).toHaveValue(note);
  await page.getByRole('button', { name: '09:30', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reserve appointment' })).toBeEnabled();
});

test('from intake, a patient can ask about times and continue with the right doctor or use manual booking', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await loginDemo(page, 'Patient');
  await page.goto('/patient/start');
  const note = 'My fictional note for Dr. Rao';
  await page.getByLabel('What would you like to discuss?').fill(note);
  await page.getByRole('button', { name: 'Choose a doctor' }).click();
  await page.getByRole('button', { name: 'Ask about times' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Availability question').fill('My receipts');
  await dialog.getByRole('button', { name: 'Check times' }).click();
  await expect(dialog.getByRole('status')).toContainText('appointment times only');
  await dialog.getByRole('button', { name: /Is Dr. Rao free/ }).click();
  const slot = dialog.getByRole('button', { name: /Dr. Aditi Rao.*15:30/ });
  await expect(slot).toBeVisible();
  expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
  await slot.click();
  await expect(page.getByLabel('Reason for visit')).toHaveValue(note);
  await expect(page.getByLabel('Consultation date')).toHaveValue(clinicDay(1));
  await expect(page.getByRole('button', { name: '15:30', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.route('**/api/ai/chat', (r) =>
    r.fulfill({ status: 503, json: { message: 'Assistant unavailable' } }),
  );
  await page.getByRole('button', { name: 'Ask about times' }).click();
  await dialog.getByRole('button', { name: /Is Dr. Rao free/ }).click();
  await expect(dialog.getByRole('alert')).toContainText('Assistant unavailable');
  await dialog.getByRole('button', { name: 'Back to all doctors' }).click();
  await page.getByRole('button', { name: 'Choose Aditi Rao' }).click();
  await expect(page.getByLabel('Reason for visit')).toHaveValue(note);
});

test('a lost reservation response returns to the saved hold without posting again', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginDemo(page, 'Patient');
  await page.goto('/patient/book');
  await page.getByLabel('Visit date').fill(clinicDay(77));
  await page.getByRole('button', { name: 'Aditi Rao at 09:00' }).click();
  const note = 'Created once even when the response is lost';
  await page.getByLabel('Reason for visit').fill(note);
  let offline = false,
    submissions = 0,
    id = '';
  await page.route('**/api/appointments', async (route) => {
    if (route.request().method() === 'POST') {
      submissions++;
      const saved = await route.fetch();
      expect(saved.status()).toBe(201);
      id = (await saved.json()).appointment.id;
      offline = true;
    }
    return offline ? route.abort('failed') : route.continue();
  });
  await page.getByRole('button', { name: 'Reserve appointment' }).click();
  await expect(page.getByRole('heading', { name: 'Check your reservation' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reserve appointment' })).toHaveCount(0);
  offline = false;
  await page.getByRole('button', { name: 'Check reservation', exact: true }).click();
  await expect(page).toHaveURL(new RegExp('/patient/visit/' + id + '$'));
  await expect(page.getByRole('button', { name: /^Pay ₹/ })).toBeEnabled();
  await page.reload();
  await expect(page.getByText(note, { exact: true })).toBeVisible();
  await page
    .getByRole('link', { name: 'Find care', exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByLabel('What would you like to discuss?')).toHaveValue('');
  expect(submissions).toBe(1);
});
