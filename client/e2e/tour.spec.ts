import { expect, test, type Page } from '@playwright/test';
import { loginDemo } from './support';

async function decodedTime(page: Page) {
  return page.locator('video').evaluate((v) => {
    const movie = v as HTMLVideoElement;
    return movie.readyState >= 2 && !movie.seeking && movie.videoWidth ? movie.currentTime : -1;
  });
}

test('the public tour plays without an account and supports searching, seeking and downloading', async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('link', { name: 'Watch demo' }).click();
  await expect(page).toHaveURL(/\/watch\/$/);
  await expect(page.getByRole('heading', { name: 'Meet Maya' })).toBeVisible();
  await page.getByRole('button', { name: 'Play video' }).click();
  await expect.poll(() => decodedTime(page)).toBeGreaterThan(0.1);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Full screen', exact: true }).click();
  await expect(page.locator('#player:fullscreen')).toBeVisible();
  await page.getByRole('button', { name: 'Exit full screen', exact: true }).click();
  await expect(page.locator('#player:fullscreen')).toHaveCount(0);
  const time = await decodedTime(page);
  await page.getByRole('slider').press('ArrowRight');
  await expect.poll(() => decodedTime(page)).toBeCloseTo(time + 5, 1);
  await page.getByRole('slider').press('ArrowLeft');
  await expect.poll(() => decodedTime(page)).toBeCloseTo(time, 1);
  await page.getByRole('button', { name: 'Mute', exact: true }).click();
  await expect(page.locator('video')).toHaveJSProperty('muted', true);
  await page.getByRole('button', { name: 'Unmute', exact: true }).click();
  await page.getByRole('combobox', { name: 'Playback speed' }).selectOption('1.25');
  await expect(page.locator('video')).toHaveJSProperty('playbackRate', 1.25);
  await page.getByRole('slider').press('End');
  await expect(page.locator('#title')).toHaveText('The return visit');
  await page.getByRole('slider').press('Home');
  await expect(page.locator('#title')).toHaveText('Meet Maya');
  await page.getByRole('link', { name: /Full walkthrough/ }).click();
  await expect(page.locator('#results a')).toHaveCount(25);
  const search = page.getByRole('searchbox', { name: 'Search this video' });
  await search.fill('unlisted chapter');
  await expect(page.getByText(/No matches/)).toBeVisible();
  await search.fill('journal');
  await page.getByRole('button', { name: 'Transcript' }).click();
  await expect(page.locator('#results')).toHaveClass(/transcript/);
  await expect(page.locator('#results a').first()).toContainText(/journal/i);
  const cue = page.locator('#results a').filter({ hasText: 'She adds a question' }).first();
  const href = await cue.getAttribute('href');
  expect(href).toMatch(/^#guide\/intake\/\d+$/);
  const seconds = Number(href!.split('/').pop()) / 1000;
  await cue.click();
  await expect.poll(() => decodedTime(page)).toBeGreaterThanOrEqual(seconds - 0.04);
  await page.reload();
  await expect.poll(() => decodedTime(page)).toBeCloseTo(seconds, 1);
  await page.getByRole('button', { name: 'Next chapter' }).click();
  await expect(page.getByRole('heading', { name: 'Find a doctor' })).toBeVisible();
  await expect(page).toHaveURL(/#guide\/availability$/);
  await page.getByRole('button', { name: 'Copy chapter link' }).click();
  await expect(page.locator('#copy-result')).toHaveText(
    /Chapter link copied|Copy the selected chapter link/,
  );
  if (await page.locator('#manual').isVisible())
    await expect(page.locator('#manual')).toHaveValue(page.url());
  await page.getByText('Example visit files').click();
  for (const [label, file, signature] of [
    ['Receipt PDF', 'receipt-example.pdf', '%PDF'],
    ['Prescription PDF', 'prescription-example.pdf', '%PDF'],
    ['Clinic totals CSV', 'clinic-totals.csv', 'date_ist,'],
  ]) {
    await expect(page.getByRole('link', { name: label })).toHaveAttribute('href', file);
    const sample = await request.get('/watch/' + file);
    expect(sample.status()).toBe(200);
    expect((await sample.body()).toString('ascii', 0, signature.length)).toBe(signature);
  }
  const bytes = await request.get('/watch/HealthSync-Field-Guide.mp4', {
    headers: { Range: 'bytes=0-23' },
  });
  expect(bytes.status()).toBe(206);
  expect(bytes.headers()['content-range']).toMatch(/^bytes 0-23\/\d+$/);
  expect((await bytes.body()).toString('ascii', 4, 8)).toBe('ftyp');
  const missing = await request.get('/watch/missing.mp4');
  expect(missing.status()).toBe(404);
  await expect(page.getByRole('link', { name: 'Video MP4' })).toHaveAttribute(
    'href',
    'HealthSync-Field-Guide.mp4',
  );
  const captions = await request.get('/watch/HealthSync-Field-Guide.vtt');
  expect(await captions.text()).toContain('WEBVTT');
  await page.setViewportSize({ width: 360, height: 780 });
  for (const film of ['Clinic checks', 'On a phone', 'Call proof', 'Product tour']) {
    await page.getByRole('link', { name: new RegExp(film) }).click();
    await expect(page.getByRole('link', { name: new RegExp(film) })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByText('Example visit files')).toBeVisible({ visible: film === 'Product tour' });
    await expect(page.getByRole('link', { name: 'WebRTC samples' })).toBeVisible({
      visible: film === 'Call proof',
    });
    await expect(page.getByRole('button', { name: 'Mute', exact: true })).toBeVisible({
      visible: film !== 'Call proof',
    });
    if (film === 'Call proof') {
      await expect(page.getByText('Silent', { exact: true })).toBeVisible();
      const response = await request.get('/watch/call-stats.json');
      const stats = await response.json();
      expect(stats.checks.length).toBeGreaterThan(0);
      expect(stats.checks.every((check: { passed: boolean }) => check.passed)).toBe(true);
      for (const role of ['doctor', 'patient']) {
        const received = stats.samples.filter(
          (s: Record<string, { frames: number }>) => s[role].frames > 0,
        );
        expect(received.at(-1)[role].frames).toBeGreaterThan(received[0][role].frames);
        expect(received.at(-1)[role].packets).toBeGreaterThan(received[0][role].packets);
      }
    }
    await page.getByRole('button', { name: 'Play video' }).click();
    await expect.poll(() => decodedTime(page)).toBeGreaterThan(0.1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
});

test('the demo guide links to the signed-in role and all five role links open playable scenes', async ({
  page,
}) => {
  await loginDemo(page, 'Doctor');
  await page.getByRole('button', { name: 'Demo guide' }).click();
  const link = page.getByRole('link', { name: /Watch this role/ });
  await expect(link).toHaveAttribute('href', '/watch/#guide/doctor');
  const [viewer] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
  for (const [role, title] of Object.entries({
    doctor: 'The doctor’s queue',
    patient: 'Meet Maya',
    admin: 'Recover the receipt',
    lab: 'Laboratory order',
    pharmacy: 'Pharmacy pickup',
  })) {
    if (role !== 'doctor') await viewer.goto('/watch/#guide/' + role);
    await expect(viewer.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect.poll(() => decodedTime(viewer)).toBeGreaterThanOrEqual(role === 'patient' ? 0 : 1);
    await expect(viewer.locator('#results [aria-current]')).toContainText(title);
  }
  await viewer.close();
  await expect(page.getByRole('dialog')).toBeVisible();
});
