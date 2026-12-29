import { test, expect, type Page } from '@playwright/test';
import { createHmac, randomUUID } from 'node:crypto';

async function login(page: Page, name: string) {
  await page.goto('/login');
  await expect(page.getByText('Choose a workspace')).toHaveCount(0);
  const form = page.locator('form');
  await form.getByLabel('Email address').fill(name + '@practice.example.test');
  await form.getByLabel('Password').fill(JSON.parse(process.env.TEST_PRIVATE_LOGINS!)[name]);
  await form.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('.workspace h1')).toBeVisible();
}
async function reserve(page: Page, time: string) {
  await page.getByRole('button', { name: 'Book appointment' }).first().click();
  await page.getByRole('button', { name: 'Choose Aditi Rao' }).click();
  await page.getByRole('button', { name: time, exact: true }).click();
  await page.getByLabel('Reason for visit').fill('Fictional intake for checkout');
  await page.getByRole('button', { name: 'Reserve appointment' }).click();
  await expect(page.getByRole('heading', { name: 'Confirm your appointment' })).toBeVisible();
}

test('pay at reception stays outstanding until staff records the reference, then refunds independently', async ({
  browser,
}) => {
  const patient = await browser.newPage(),
    staff = await browser.newPage();
  await login(patient, 'maya');
  await reserve(patient, '12:00');
  await patient.getByRole('button', { name: 'Pay at reception' }).click();
  await expect(patient.getByText(/Reserved for payment at reception/)).toBeVisible();
  const progress = patient.getByLabel('Visit progress');
  await expect(progress.locator('li').first()).toContainText('Due at desk');
  await expect(progress.locator('li').first()).not.toHaveClass(/finished/);
  await expect(progress.locator('li').first()).not.toContainText('✓');
  await expect(patient.getByRole('button', { name: 'Download receipt' })).toHaveCount(0);
  await expect(patient.getByText(/Check-in opens/)).toBeVisible();
  await expect(patient.getByRole('button', { name: 'Join video' })).toHaveCount(0);
  await login(staff, 'vikram');
  const url = patient.url().replace('/patient/visit/', '/admin/visit/');
  await staff.goto(url);
  await expect(staff.getByText('Fictional intake for checkout')).toHaveCount(0);
  await staff.getByLabel('Collection reference').fill('Demo-' + randomUUID());
  await staff.getByLabel(/Confirm .* received/).check();
  await staff.getByRole('button', { name: 'Record collection' }).click();
  await expect(staff.getByText('Collection recorded at reception').first()).toBeVisible();
  await patient.reload();
  await expect(patient.getByText(/Reception · CASH receipt/)).toBeVisible();
  await expect(progress.locator('li').first()).toHaveClass(/finished/);
  await patient.getByRole('button', { name: 'Request cancellation & refund' }).click();
  await expect(patient.getByText(/Refund requested. The appointment/)).toBeVisible();
  await staff.reload();
  await staff.getByLabel('Refund reference').fill('Reverse-' + randomUUID());
  await staff.getByLabel(/Confirm .* returned/).check();
  await staff.getByRole('button', { name: 'Record refund' }).click();
  await expect(staff.getByText('Reception recorded refund')).toBeVisible();
  await patient.reload();
  await expect(patient.getByText('This appointment was cancelled')).toBeVisible();
  await expect(patient.getByText('Refunded', { exact: true })).toBeVisible();
  await patient.close();
  await staff.close();
});

test('test checkout loads on demand, sends only generic order data and never trusts a bad return', async ({
  page,
}) => {
  let receipt: Record<string, string | number> = {};
  let valid = false,
    loads = 0;
  await page.exposeFunction('testCallback', (options: Record<string, string | number>) => {
    receipt = options;
    const id = String(options.order_id);
    const pay = 'pay_' + id.slice(6);
    const signature = createHmac('sha256', process.env.TEST_ORDER_SECRET!)
      .update(id + '|' + pay)
      .digest('hex');
    return {
      razorpay_order_id: id,
      razorpay_payment_id: pay,
      razorpay_signature: valid ? signature : '0'.repeat(64),
    };
  });
  await page.route('https://checkout.razorpay.com/v1/checkout.js', (route) => {
    loads++;
    return route.fulfill({
      contentType: 'application/javascript',
      body: 'window.Razorpay=class{constructor(options){this.options=options}async open(){const {handler,...order}=this.options; handler(await window.testCallback(order))}}',
    });
  });
  await login(page, 'maya');
  await reserve(page, '13:00');
  expect(loads).toBe(0);
  await page.getByRole('button', { name: 'Open Razorpay Test Mode' }).click();
  await expect(page.getByText(/signature or order does not match/)).toBeVisible();
  expect(loads).toBe(1);
  expect(receipt.key).toMatch(/^rzp_test_/);
  expect(receipt.amount).toBe(65000);
  expect(receipt.currency).toBe('INR');
  expect(JSON.stringify(receipt)).not.toMatch(
    /Fictional intake|Maya|practice.example|Aditi|symptom|secret|email|contact/,
  );
  await expect(page.getByRole('button', { name: 'Download receipt' })).toHaveCount(0);
  const firstOrder = receipt.order_id;
  valid = true;
  await page.getByRole('button', { name: 'Resume test checkout' }).click();
  await expect(page.getByText('Payment verified').first()).toBeVisible();
  expect(receipt.order_id).toBe(firstOrder);
  await page.reload();
  await expect(page.getByText(/Razorpay test receipt/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download receipt' })).toBeVisible();
});

test('Stripe Test Mode returns through the same tab and checks the saved session before showing a receipt', async ({
  page,
}) => {
  let requests = 0;
  await page.route('https://checkout.stripe.com/**', async (route) => {
    requests++;
    expect(route.request().url()).toMatch(/^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_/);
    expect(route.request().headers().referer).toBeUndefined();
    await route.fulfill({
      status: 302,
      headers: { location: process.env.CLINIC_URL + '/patient/billing?stripe=return' },
    });
  });
  await login(page, 'maya');
  await reserve(page, '13:30');
  await page.getByRole('button', { name: 'Open Stripe Test Mode' }).click();
  await expect(page.getByText('Stripe test receipt', { exact: false })).toBeVisible();
  expect(requests).toBe(1);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Download receipt' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Stripe Test Mode' })).toHaveCount(0);
});
for (const [i, provider] of ['Stripe', 'Razorpay'].entries()) {
  test(
    'personal checkout exercises ' +
      provider +
      ' failure, delayed confirmation, receipt and refund entirely locally',
    async ({ page }) => {
      const calls: string[] = [];
      page.on('request', (r) => {
        if (/(razorpay|stripe)\.com/.test(r.url())) calls.push(r.url());
      });
      await login(page, 'maya');
      await reserve(page, i ? '15:00' : '14:00');
      await page.getByLabel('Test flow', { exact: true }).selectOption(provider.toLowerCase());
      await page.getByLabel('Local test checkout').selectOption('declined');
      await page.getByRole('button', { name: /^Pay ₹/ }).click();
      await expect(page.getByText(/Payment declined\. Your/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Download receipt' })).toHaveCount(0);
      await page.getByLabel('Local test checkout').selectOption('delayed');
      await page.getByRole('button', { name: /^Pay ₹/ }).click();
      await page.getByRole('button', { name: 'Check payment' }).waitFor();
      await page.reload();
      await expect(page.getByText(provider + ' simulation pending.', { exact: false })).toBeVisible();
      await page.getByRole('button', { name: 'Check payment' }).click();
      await expect(page.getByText(provider + ' simulation receipt', { exact: false })).toBeVisible();
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download receipt' }).click();
      const pdf = await download;
      const { readFile } = await import('node:fs/promises');
      const content = (await readFile(await pdf.path())).toString('latin1');
      expect(content).toContain(provider.toUpperCase() + ' SIMULATION');
      expect(content).toContain('No real funds');
      await page.getByRole('button', { name: 'Cancel visit' }).click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /confirm/i })
        .click();
      await expect(page.getByText('This appointment was cancelled')).toBeVisible();
      await page.reload();
      await expect(page.getByText('Refunded', { exact: true })).toBeVisible();
      expect(calls).toEqual([]);
    },
  );
}
