import { test, expect, type Page } from '@playwright/test';

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
    0,
  );
}
test('original landing page, theme, doctor discovery and sign-in lead to the selected doctor', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Healthcare at Your Fingertips' })).toBeVisible();
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('main').getByRole('link', { name: 'Find doctors', exact: true }).click();
  await page.getByLabel('Search doctors').fill('dermatology');
  await expect(page.locator('.doctor-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Choose Ishaan Mehta' }).click();
  await page.getByRole('button', { name: 'Open sandbox' }).click();
  await expect(page.getByRole('heading', { name: 'Dr. Ishaan Mehta' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Available times' })).toBeVisible();
  await page.getByRole('link', { name: 'HealthSync' }).click();
  await expect(page.getByRole('heading', { name: /Maya/ })).toBeVisible();
  for (const tab of ['Upcoming', 'Past consultations', 'Prescriptions', 'Medication tracker']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    await expect(page.getByRole('button', { name: tab, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  }
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('Choose a workspace')).toBeVisible();
});
test('mobile navigation lets each role reach every area and sign out', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await fits(page);
  await page.getByRole('link', { name: 'Login', exact: true }).click();
  for (const role of ['Patient', 'Doctor', 'Admin']) {
    await page.getByRole('button', { name: role + ' portal' }).click();
    await page.getByRole('button', { name: 'Open sandbox' }).click();
    await expect(page.locator('.workspace h1')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 371, 375, 526, 768, 1151, 1155, 1201, 1280, 1281, 1366]) {
      await page.setViewportSize({ width, height: 812 });
      await fits(page);
      const wraps = await page
        .locator('.workspace .logo span')
        .evaluate(
          (wordmark) =>
            wordmark.clientHeight > Math.ceil(parseFloat(getComputedStyle(wordmark).lineHeight)),
        );
      expect(wraps, role + ' wordmark wraps at ' + width + 'px').toBe(false);
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await fits(page);
    const shortcut = page.locator('.top').getByRole('link', { name: /assistant$/i });
    await expect(shortcut).toBeVisible({ timeout: 1500 });
    await expect(page.locator('.workspace > .bot')).toBeHidden();
    await shortcut.click();
    await expect(page).toHaveURL(/\/assistant$/);
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('button', { name: 'Use Hindi navigation' })).toBeVisible();
    await page.getByRole('link', { name: 'Appointments', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Appointments', exact: true })).toBeVisible();
    await fits(page);
    await page.getByRole('button', { name: 'Sign out' }).click();
  }
});

test('sandbox guide opens another role in its own signed-out tab and leaves the patient session intact', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 770 });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Open sandbox' }).click();
  await page.getByRole('button', { name: 'Demo guide' }).click();
  const guide = page.getByRole('dialog');
  await expect(guide).toContainText('Book a visit');
  await fits(page);
  const [other] = await Promise.all([
    page.waitForEvent('popup'),
    guide.getByRole('link', { name: 'Open doctor login' }).click(),
  ]);
  await expect(other).toHaveURL('/login?portal=doctor');
  await expect(other.getByRole('button', { name: 'Doctor portal' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(
    await other.evaluate(() => window.opener === null && !sessionStorage.getItem('hs-clinic-session')),
  ).toBe(true);
  await other.getByRole('button', { name: 'Open sandbox' }).click();
  await expect(other).toHaveURL('/doctor/home');
  await other.getByRole('button', { name: 'Demo guide' }).click();
  await expect(other.getByRole('dialog')).toContainText('Review and sign');
  await other.close();
  await guide.getByRole('button', { name: 'Find a doctor' }).click();
  await expect(page).toHaveURL('/patient/book');
  await page.reload();
  await expect(page.getByRole('searchbox', { name: 'Search doctors' })).toBeVisible();
});
test('five destinations connect the patient journey and doctor directory without a More menu', async ({
  page,
  request,
}) => {
  const { sampleVisit, loginDemo } = await import('./support');
  const sample = await sampleVisit(request, 'Navika', 48, '11:30');
  await sample.sign();
  await page.setViewportSize({ width: 375, height: 820 });
  await loginDemo(page, 'Patient');
  const tabs = page.getByRole('navigation', { name: 'Quick navigation' });
  await expect(tabs.getByRole('link')).toHaveText([
    'Home',
    'Find care',
    'My visits',
    'My health',
    'Payments',
  ]);
  await tabs.getByRole('link', { name: 'Find care' }).click();
  await expect(page.getByRole('heading', { name: 'Start a visit' })).toBeVisible();
  await tabs.getByRole('link', { name: 'My health' }).click();
  await expect(page.getByRole('heading', { name: 'My records' })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'My health' })
    .getByRole('link', { name: 'Medicines' })
    .click();
  await expect(page).toHaveURL('/patient/medicines');
  await fits(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await loginDemo(page, 'Doctor');
  await expect(tabs.getByRole('link')).toHaveCount(5);
  await tabs.getByRole('link', { name: 'Patients' }).click();
  await page.getByLabel('Search my patients').fill('Navika');
  await expect(page.getByText('Navika Kapoor', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Signed history' }).click();
  await expect(page.getByLabel('Patient records')).toHaveValue(sample.visit.patient.id);
  await expect(page.getByText('Fictional signed summary')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await loginDemo(page, 'Admin');
  await expect(tabs.getByRole('link')).toHaveText([
    'Overview',
    'Front desk',
    'People',
    'Billing',
    'Operations',
  ]);
  await tabs.getByRole('link', { name: 'People' }).click();
  await expect(page).toHaveURL('/admin/users');
  await fits(page);
  await page.setViewportSize({ width: 1366, height: 850 });
  const rail = page.getByRole('navigation', { name: 'Main', exact: true });
  await rail.getByRole('link', { name: 'Front desk', exact: true }).click();
  await expect(page).toHaveURL('/admin/reception');
  await rail.getByRole('link', { name: 'Billing', exact: true }).click();
  await expect(page).toHaveURL('/admin/billing');
});
