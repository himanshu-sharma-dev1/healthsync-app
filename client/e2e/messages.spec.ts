import { test, expect } from '@playwright/test';
import { loginDemo, sampleVisit } from './support';

test('messages stay with the right visit, distinguish unread from awaiting a reply, and fit a phone', async ({
  request,
  browser,
}) => {
  const patient = await browser.newPage({ viewport: { width: 375, height: 780 } });
  const doctor = await browser.newPage();
  const { login, visit, make } = await sampleVisit(request, 'Nila', 31);
  await make(33, '12:00');
  await login(patient);
  await patient.goto('/patient/messages');
  await expect(patient.getByRole('searchbox', { name: 'Search conversations' })).toBeVisible();
  const first = patient.getByRole('button', { name: /Aditi Rao.*11:30/ });
  await first.click();
  await expect(patient).toHaveURL('/patient/messages?visit=' + visit.id);
  const input = patient.getByLabel('Visit message', { exact: true });
  await input.fill('My fictional travel dates');
  await patient.getByRole('button', { name: 'Back to conversations' }).click();
  await patient.getByRole('button', { name: /Aditi Rao.*12:00/ }).click();
  await expect(input).toHaveValue('');
  await patient.getByRole('button', { name: 'Back to conversations' }).click();
  await first.click();
  await expect(input).toHaveValue('My fictional travel dates');
  await input.press('End');
  await input.press('Shift+Enter');
  await input.pressSequentially('Can we meet online?');
  await input.press('Enter');
  await expect(patient.getByRole('log')).toContainText('Can we meet online?');
  await loginDemo(doctor, 'Doctor');
  await doctor.goto('/doctor/messages');
  const search = doctor.getByRole('searchbox', { name: 'Search conversations' });
  await search.fill('Fictional travel');
  await doctor.getByRole('button', { name: /^Unread/ }).click();
  const result = doctor.getByRole('button', { name: /^Nila Kapoor.*11:30/ });
  await expect(result).toBeVisible();
  await expect(result.locator('mark')).toHaveText('fictional travel');
  await result.click();
  await expect(doctor.getByRole('log')).toContainText('Can we meet online?');
  await expect(doctor.getByRole('log').locator('mark')).toHaveText('fictional travel');
  await expect(result).toHaveCount(0);
  await doctor.getByRole('button', { name: /^Needs reply/ }).click();
  await expect(result).toBeVisible();
  await doctor.goto('/doctor/assistant');
  await doctor.getByRole('button', { name: 'Suggestions', exact: true }).click();
  await doctor.getByRole('button', { name: 'Which conversations need a reply?' }).click();
  await doctor.getByRole('button', { name: /Nila Kapoor.*11:30/ }).click();
  await expect(doctor).toHaveURL('/doctor/messages?visit=' + visit.id);
  await doctor
    .getByLabel('Visit message', { exact: true })
    .fill('Yes, open the video room from your visit.');
  await doctor.getByLabel('Send message').click();
  await expect(doctor.getByRole('log')).toContainText('Yes, open the video room');
  await doctor.getByRole('button', { name: /^Needs reply/ }).click();
  await expect(result).toHaveCount(0);
  await expect(patient.getByRole('log')).toContainText('Yes, open the video room', { timeout: 8000 });
  expect(
    await patient.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  await patient.getByRole('button', { name: 'Open visit', exact: true }).click();
  await expect(patient).toHaveURL('/patient/visit/' + visit.id);
  await patient.goto('/patient/notifications');
  await patient.getByRole('button', { name: 'Messages', exact: true }).click();
  await patient.getByRole('button', { name: /New message.*Aditi/ }).click();
  await expect(patient).toHaveURL('/patient/messages?visit=' + visit.id);
  await Promise.all([doctor.close(), patient.close()]);
});
