import { test, expect } from '@playwright/test';
import { sampleVisit, loginDemo } from './support';

test('room status follows the current participant after leaving and refreshing', async ({
  browser,
  request,
}) => {
  const { login, visit } = await sampleVisit(request, 'Meera', 49, '15:30');
  const patient = await browser.newPage();
  const doctor = await browser.newPage();
  await login(patient);
  await loginDemo(doctor, 'Doctor');
  await patient.goto('/patient/visit/' + visit.id);
  await doctor.goto('/doctor/visit/' + visit.id);
  await doctor.getByRole('button', { name: 'Join video' }).click();
  await doctor.getByRole('button', { name: 'Audio only', exact: true }).click();
  await doctor.getByRole('button', { name: 'Enter room' }).click();
  await expect(patient.getByText('Doctor is in the room')).toBeVisible({ timeout: 8000 });
  await doctor.getByRole('button', { name: 'Leave room' }).click();
  const outside = patient.getByText('Doctor is out of the room');
  await expect(outside).toBeVisible({ timeout: 8000 });
  await patient.reload();
  await expect(outside).toBeVisible();
  await expect(doctor.getByText('Patient is out of the room')).toBeVisible();
  await Promise.all([patient.close(), doctor.close()]);
});

test('audio-only fallback, live presence, remote muting, rejoin and ending a call track real sessions', async ({
  browser,
  request,
}) => {
  const { login, visit, sign } = await sampleVisit(request, 'Rohan', 49);
  const patient = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const doctor = await browser.newPage();
  // Keep Chromium's synthetic microphone and simulate a refused camera permission.
  await patient.addInitScript(() => {
    const media = navigator.mediaDevices;
    const get = media.getUserMedia.bind(media);
    media.getUserMedia = (constraints) =>
      constraints?.video
        ? Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
        : get(constraints);
  });
  await login(patient);
  await loginDemo(doctor, 'Doctor');
  await patient.goto('/patient/visit/' + visit.id);
  await doctor.goto('/doctor/visit/' + visit.id);
  await expect(doctor.getByText('Patient is out of the room')).toBeVisible();
  await patient.getByText('Join video').click();
  await patient.getByText('Test camera & mic').click();
  await expect(patient.getByText(/Allow camera and microphone access/)).toBeVisible();
  const enter = async (page: typeof doctor) => {
    await page.getByRole('button', { name: 'Audio only', exact: true }).click();
    await expect(page.getByText('Preview ready')).toBeVisible();
    await expect(page.getByLabel('Microphone level')).toBeVisible();
    await page.getByRole('button', { name: 'Enter room' }).click();
  };
  await enter(patient);
  await expect(doctor.getByText('Patient is in the room')).toBeVisible({ timeout: 8000 });
  await doctor.goto('/doctor/home');
  await doctor.getByRole('button', { name: 'In room 1' }).click({ timeout: 8000 });
  await expect(doctor.locator('.queue-row')).toHaveCount(1);
  await expect(doctor.locator('.queue-row')).toContainText('Rohan Kapoor');
  await expect(doctor.locator('.queue-row')).toContainText('In video room');
  const other = await request.post('/api/auth/demo', { data: { role: 'doctor', index: 1 } });
  const visibility = await request.get('/api/video/presence', {
    headers: { Authorization: 'Bearer ' + (await other.json()).token },
  });
  expect(visibility.ok()).toBeTruthy();
  expect(await visibility.json()).toEqual([]);
  await doctor.locator('.queue-info').click();
  await doctor.getByText('Join video').click();
  await expect(doctor.getByText('Patient is in the room')).toBeVisible();
  await enter(doctor);
  for (const page of [doctor, patient]) {
    await expect(page.getByText('Connected', { exact: true })).toBeVisible({ timeout: 12000 });
    await expect(page.getByText('Audio call', { exact: true })).toBeVisible();
    await expect
      .poll(() =>
        page
          .getByLabel('Remote participant')
          .evaluate((el: HTMLVideoElement) =>
            (el.srcObject as MediaStream)?.getAudioTracks().some((t) => t.readyState === 'live'),
          ),
      )
      .toBe(true);
  }
  await patient.getByRole('button', { name: 'Mute', exact: true }).click();
  await expect(doctor.getByText('Patient microphone off')).toBeVisible();
  await patient.getByText('Leave room').click();
  await expect(doctor.getByText('Waiting for the other participant')).toBeVisible();
  await expect(patient.getByText('Doctor is in the room')).toBeVisible();
  await patient.goto('/patient/home');
  await expect(patient.locator('.queue-row')).toContainText('In video room', { timeout: 8000 });
  await patient.locator('.queue-info').click();
  await patient.getByText('Join video').click();
  await enter(patient);
  await expect(doctor.getByText('Connected', { exact: true })).toBeVisible({ timeout: 12000 });
  await expect(doctor.getByText('Patient microphone off')).toHaveCount(0);
  await sign();
  await expect(patient.getByText('Signed record', { exact: true })).toBeVisible({ timeout: 11000 });
  await expect(doctor.getByText('Signed record', { exact: true })).toBeVisible({ timeout: 11000 });
  await expect(patient.locator('video')).toHaveCount(0);
  for (const p of [patient, doctor]) await p.close();
});
