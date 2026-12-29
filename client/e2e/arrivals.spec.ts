import { expect, test } from '@playwright/test';
import { loginDemo, sampleVisit } from './support';

test('reception and the doctor can find an arrival by name and time without exposing the intake', async ({
  request,
  page,
  browser,
}) => {
  const { visit, login, make } = await sampleVisit(request, 'Ruhi', 59, '14:30');
  await make(60, '12:30');
  await login(page);
  await page.goto('/patient/visit/' + visit.id);
  await page.getByRole('button', { name: 'Check in', exact: true }).click();
  await expect(page.getByText('Checked in', { exact: true }).first()).toBeVisible();
  const desk = await browser.newPage({ viewport: { width: 375, height: 820 } });
  const doctor = await browser.newPage();
  try {
    await loginDemo(desk, 'Admin');
    const list = desk.getByRole('region', { name: 'Front desk queue' });
    const arrival = list.getByRole('button', { name: /Ruhi Kapoor.*14:30/ });
    await expect(arrival).toBeInViewport();
    await expect(list).not.toContainText('Fictional visit with Ruhi');
    const term = list.getByRole('searchbox');
    await term.fill('Ruhi 12:30');
    await expect(arrival).toHaveCount(0);
    await expect(list.getByRole('button', { name: /Ruhi Kapoor.*12:30/ })).toBeVisible();
    await term.fill('Rao 14:30 ruhi');
    await arrival.click();
    await expect(desk).toHaveURL('/admin/visit/' + visit.id);
    await expect(desk.locator('main')).not.toContainText('Fictional visit with Ruhi');
    await loginDemo(doctor, 'Doctor');
    const filter = doctor.getByRole('searchbox', { name: 'Find in patient queue' });
    await filter.fill('ruHi');
    await expect(doctor.locator('.queue-row')).toHaveCount(2);
    await doctor.getByRole('button', { name: /^Checked in 1$/ }).click();
    await expect(doctor.locator('.queue-row')).toHaveCount(1);
    await filter.fill('Ruhi 12:30');
    await expect(doctor.locator('.queue-row')).toHaveCount(0);
    await doctor.getByRole('button', { name: 'Show all appointments' }).click();
    await expect(filter).toHaveValue('');
    await filter.fill('14:30  Ruhi');
    await doctor.locator('.queue-info').click();
    await expect(doctor).toHaveURL('/doctor/visit/' + visit.id);
    await expect(doctor.getByText('Fictional visit with Ruhi', { exact: true })).toBeVisible();
  } finally {
    await doctor.close();
    await desk.close();
  }
});
