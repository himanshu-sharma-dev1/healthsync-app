import { test, expect } from '@playwright/test';
import { clinicDay, sampleVisit, loginDemo } from './support';

test('a patient can find instructions in one signed visit and continue to the right reminder, recheck and conversation', async ({
  request,
  page,
  browser,
}) => {
  const { visit, login, make, sign } = await sampleVisit(request, 'Pari', 80);
  const first = await sign({
    instructions: 'Bring journal number one.',
    medicines: [
      {
        name: 'Fictional Amber',
        instructions: 'Practice reminder only.',
        start: clinicDay(1),
        days: 3,
        times: ['12:30'],
      },
    ],
    followUp: clinicDay(6),
  });
  const second = await make(81, '10:30');
  await sign({ instructions: 'Separate second visit.' }, second.id);
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  const path = '/patient/visit/' + visit.id;
  await page.goto(path);
  const plan = page.getByRole('region', { name: 'Your care plan' });
  await expect(plan).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('heading', { name: 'Signed record' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
    0,
  );
  await plan.getByRole('button', { name: 'Ask about this visit' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'What were my instructions?' }).click();
  await expect(dialog.getByRole('blockquote')).toHaveText('Bring journal number one.');
  await expect(dialog).not.toContainText('Separate second visit.');
  await dialog.getByRole('button', { name: 'What did my doctor prescribe?' }).click();
  await expect(dialog.getByRole('blockquote')).toHaveText('Fictional Amber');
  await expect(dialog).toContainText('Revision 1');
  await dialog.getByRole('link', { name: 'Show in record' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#plan-prescription:target')).toBeInViewport();
  await plan.getByRole('button', { name: /Medicine reminders/ }).click();
  await expect(page).toHaveURL('/patient/medicines?visit=' + visit.id);
  await expect(page.locator('.dose')).toHaveCount(first.doses!.length);
  await page.goBack();
  await plan.getByRole('link', { name: /Follow-up/ }).click();
  await expect(page.getByRole('button', { name: 'Schedule recheck' })).toBeInViewport();
  await page.getByRole('button', { name: 'Schedule recheck' }).click();
  await expect(page.getByLabel('Consultation date')).toHaveValue(clinicDay(6));
  await page.goto(path);
  await plan.getByRole('button', { name: 'Ask about this visit' }).click();
  await dialog.getByLabel('Question about your record').fill('Should I change my dose?');
  await dialog.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(dialog.getByRole('status')).toContainText('ask your doctor');
  await expect(dialog.getByRole('blockquote')).toHaveCount(0);
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/messages')) sent.push(r.postDataJSON().body);
  });
  await dialog.getByRole('button', { name: 'Draft question for doctor' }).click();
  await expect(page).toHaveURL('/patient/messages?visit=' + visit.id);
  await expect(page.getByRole('heading', { name: 'Messages', exact: true })).toBeVisible();
  await expect(page.getByLabel('Visit message')).toHaveValue('Should I change my dose?');
  expect(sent).toHaveLength(0);
  await page.getByLabel('Visit message').fill('A question from this fictional care plan.');
  await expect(page.getByLabel('Visit message')).toHaveValue('A question from this fictional care plan.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(
    page.getByText('A question from this fictional care plan.', { exact: true }).first(),
  ).toBeVisible();
  expect(sent).toEqual(['A question from this fictional care plan.']);
  const doctor = await browser.newPage();
  await loginDemo(doctor, 'Doctor');
  await doctor.goto('/doctor/visit/' + visit.id);
  await expect(doctor.getByText('A question from this fictional care plan.')).toBeVisible();
  await expect(doctor.getByRole('button', { name: 'Ask about this visit' })).toHaveCount(0);
  await doctor.close();
});

test('an amendment retires an open answer and the signed plan remains readable during an assistant outage', async ({
  page,
  request,
}) => {
  const { visit, login, sign, update } = await sampleVisit(request, 'Akil', 82);
  await sign({ instructions: 'Instructions before revision.' });
  await login(page);
  await page.goto('/patient/visit/' + visit.id);
  await page.getByRole('button', { name: 'Ask about this visit' }).click();
  const dialog = page.getByRole('dialog');
  const ask = dialog.getByRole('button', { name: 'What were my instructions?' });
  await ask.click();
  await expect(dialog.getByRole('blockquote')).toHaveText('Instructions before revision.');
  await update(visit.id, 'draft', {
    revision: 1,
    summary: 'Fictional amendment',
    instructions: 'Updated practice entry.',
    medicines: [],
    followUp: '',
  });
  await update(visit.id, 'sign', { revision: 2 });
  await expect(dialog.getByText(/This visit has changed/)).toBeVisible({ timeout: 9500 });
  await expect(dialog.getByRole('blockquote')).toHaveCount(0);
  await ask.click();
  await expect(dialog.getByRole('blockquote')).toHaveText('Updated practice entry.');
  await page.route('**/api/appointments/*/ask', (route) =>
    route.fulfill({ status: 503, json: { message: 'Assistant unavailable' } }),
  );
  await ask.click();
  await expect(dialog.getByRole('alert')).toContainText('Assistant unavailable');
  await expect(dialog.getByRole('blockquote')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.locator('#plan-instructions')).toContainText('Updated practice entry.');
  await expect(page.getByRole('button', { name: /Medicine reminders/ })).toHaveCount(0);
});
