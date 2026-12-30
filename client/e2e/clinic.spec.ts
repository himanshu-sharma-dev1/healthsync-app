import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    mediaPeer?: RTCPeerConnection;
    displayTrack?: MediaStreamTrack;
  }
}

async function openPortal(page: Page, role: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: role + ' portal' }).click();
  await page.getByRole('button', { name: 'Open sandbox' }).click();
  await expect(page.locator('.workspace h1')).toBeVisible();
}
test('patient and doctor share an appointment with an independently scoped admin view', async ({
  browser,
}) => {
  const patient = await browser.newPage(),
    doctor = await browser.newPage(),
    admin = await browser.newPage();
  if (process.env.TEST_FORCE_RELAY) {
    for (const page of [patient, doctor])
      await page.addInitScript(() => {
        const Peer = window.RTCPeerConnection;
        window.RTCPeerConnection = class extends Peer {
          constructor(config?: RTCConfiguration) {
            super({ ...config, iceTransportPolicy: 'relay' });
            window.mediaPeer = this;
          }
        };
      });
  }
  await openPortal(patient, 'Patient');
  await patient.getByRole('button', { name: 'Book appointment' }).first().click();
  await patient.getByRole('button', { name: 'Choose Aditi Rao' }).click();
  await patient.getByRole('button', { name: '09:00' }).first().click();
  await patient.getByLabel('Reason for visit').fill('Synthetic outpatient review');
  await patient.getByRole('button', { name: 'Reserve appointment' }).click();
  await expect(patient.getByText('Sandbox checkout')).toBeVisible();
  await expect(patient.getByRole('timer')).toHaveText(/^1[34]:\d\d remaining$/);
  await expect(patient.getByLabel('Visit progress').locator('[aria-current]')).toHaveText(/Payment/);
  await patient.getByRole('button', { name: /^Pay / }).click();
  await expect(patient.getByRole('timer')).toHaveCount(0);
  await expect(patient.getByLabel('Visit progress').locator('[aria-current]')).toHaveText(/Check-in/);
  await expect(patient.getByText('Payment verified').first()).toBeVisible();
  await patient.reload();
  await expect(patient.getByText('Synthetic outpatient review')).toBeVisible();
  await patient.getByRole('button', { name: 'Check in', exact: true }).click();
  await expect(patient.getByText('Checked in', { exact: true })).toBeVisible();
  await openPortal(doctor, 'Doctor');
  const arrival = doctor.locator('.queue-info').filter({ hasText: 'Maya Shah' });
  await expect(arrival.getByText('Checked in', { exact: true })).toBeVisible();
  await arrival.click();
  await expect(doctor.getByText('Synthetic outpatient review')).toBeVisible();
  await openPortal(admin, 'Admin');
  await admin
    .getByRole('region', { name: 'Front desk queue' })
    .getByRole('button', { name: /Maya Shah/ })
    .click();
  await expect(admin.getByText('Payment verified').first()).toBeVisible();
  await expect(admin.getByText('Synthetic outpatient review')).toHaveCount(0);
  const [receipt] = await Promise.all([
    patient.waitForEvent('download'),
    patient.getByText('Download receipt').click(),
  ]);
  expect(receipt.suggestedFilename()).toMatch(/^receipt-.*pdf$/);
  const receiptContents = (await readFile(await receipt.path())).toString('latin1');
  expect(receiptContents).toContain('%PDF');
  expect(receiptContents).toContain('INR 650.00');
  expect(receiptContents).toContain('Receipt: HS-');
  await doctor.getByText('Start consultation').click();
  await expect(doctor.getByText('Consultation note')).toBeVisible();
  await doctor.getByLabel('Visit summary').fill('Doctor-only working text');
  for (const page of [patient, doctor]) {
    await page.setViewportSize({ width: 1440, height: 708 });
    await page.getByText('Join video').click();
    await expect(page.locator('.call-screen')).toBeInViewport({ ratio: 1 });
    await page.getByText('Test camera & mic').click();
    await expect(page.getByText('Preview ready')).toBeVisible();
    await expect(page.locator('.call-screen')).toBeInViewport({ ratio: 1 });
    await page.getByText('Enter room').click();
    if (page === patient) await expect(page.getByText('Waiting for the other participant')).toBeVisible();
  }
  for (const page of [patient, doctor]) {
    await expect(page.getByText('Connected', { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.call-screen')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Leave room' })).toBeInViewport({ ratio: 1 });
    if (process.env.TEST_FORCE_RELAY) {
      await expect
        .poll(() =>
          page.evaluate(async () => {
            const rtc = window.mediaPeer;
            if (!rtc) return;
            const stats = await rtc.getStats();
            const pair = [...stats.values()].find(
              (s) => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded',
            );
            return pair && stats.get(pair.localCandidateId)?.candidateType;
          }),
        )
        .toBe('relay');
    }
    await expect
      .poll(() =>
        page
          .locator('video')
          .first()
          .evaluate((el: HTMLVideoElement) => el.videoWidth),
      )
      .toBeGreaterThan(0);
  }
  await patient.getByRole('button', { name: 'Mute', exact: true }).click();
  await expect(doctor.getByText('Patient microphone off')).toBeVisible();
  await patient.getByRole('button', { name: 'Unmute', exact: true }).click();
  await expect(doctor.getByText('Patient microphone off')).toHaveCount(0);
  await doctor.getByRole('button', { name: 'Stop camera' }).click();
  await expect(patient.getByText('Doctor camera off')).toBeVisible();
  await expect(patient.locator('.video-label')).toContainText('Dr. Aditi Rao');
  await expect(patient.getByLabel('Remote participant')).toHaveJSProperty('controls', true);
  await doctor.getByRole('button', { name: 'Start camera' }).click();
  await expect(patient.getByText('Doctor camera off')).toHaveCount(0);
  // Substitute the OS display picker only. Exercise WebRTC track replacement
  // and verify that the receiver actually decodes the shared screen.
  await doctor.evaluate(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 270;
      const stream = canvas.captureStream(12);
      const context = canvas.getContext('2d')!;
      const track = stream.getVideoTracks()[0];
      window.displayTrack = track;
      const timer = setInterval(() => {
        if (track.readyState === 'ended') return clearInterval(timer);
        context.fillStyle = '#ff00ff';
        context.fillRect(0, 0, canvas.width, canvas.height);
      }, 100);
      return stream;
    };
  });
  await doctor.getByRole('button', { name: 'Share screen' }).click();
  await expect(patient.getByText('Doctor is sharing a screen')).toBeVisible();
  const sharing = () =>
    patient
      .locator('video')
      .first()
      .evaluate((video: HTMLVideoElement) => {
        const context = document.createElement('canvas').getContext('2d')!;
        context.drawImage(video, 0, 0, 1, 1);
        const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
        return r > 215 && b > 215 && g < 40;
      });
  await expect.poll(sharing).toBe(true);
  await doctor.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(patient.getByText('Doctor is sharing a screen')).toHaveCount(0);
  await expect.poll(sharing).toBe(false);
  expect(await doctor.evaluate(() => window.displayTrack?.readyState)).toBe('ended');
  await patient.getByText('Allow transcription').click();
  await expect(doctor.getByText('Patient consent recorded')).toBeVisible({ timeout: 10000 });
  const segment = patient.waitForResponse(
    (r) => r.url().endsWith('/speech') && r.request().method() === 'POST',
    { timeout: 20000 },
  );
  await patient.getByText('Transcribe my microphone').click();
  await expect(patient.getByText('Stop my transcript')).toBeVisible();
  await patient.getByLabel('Visit message').fill('Hello from the patient');
  await patient.getByLabel('Send message').click();
  await expect(doctor.getByText('Hello from the patient')).toBeVisible({ timeout: 10000 });
  const received = await segment;
  expect(received.status()).toBe(200);
  expect(Number(await received.request().headerValue('content-length'))).toBe(8 * 16000 * 2);
  expect((await received.json()).recorded).toBe(true);
  await expect(
    doctor
      .locator('p.spaced')
      .filter({ hasText: /appointment.*tomorrow/i })
      .first(),
  ).toBeVisible({ timeout: 8000 });
  await doctor.getByText('Transcribe my microphone').click();
  await expect(doctor.getByText('Stop my transcript')).toBeVisible();
  let lateUploads = 0;
  for (const page of [patient, doctor]) {
    page.on('request', (req) => {
      if (req.url().endsWith('/speech')) lateUploads++;
    });
  }
  await patient.getByText('Withdraw consent').click();
  await expect(patient.getByText('Stop my transcript')).toHaveCount(0);
  await expect(doctor.getByText('Awaiting patient consent')).toBeVisible({ timeout: 8000 });
  await expect(doctor.getByText('Stop my transcript')).toHaveCount(0);
  await patient.getByText('Leave room').click();
  await expect(doctor.getByText('Waiting for the other participant')).toBeVisible();
  expect(lateUploads).toBe(0);
  await doctor.getByText('Leave room').click();
  await expect(doctor.getByLabel('Visit summary')).toHaveValue('Doctor-only working text');
  await expect(doctor.getByText('Unsaved changes in this tab')).toBeVisible();
  await doctor.getByRole('button', { name: 'Close editor' }).click();
  await doctor.getByRole('button', { name: 'Write note' }).click();
  await expect(doctor.getByLabel('Visit summary')).toHaveValue('Doctor-only working text');
  await doctor.getByText('Prepare draft').click();
  await doctor.getByText('Add to summary').click();
  await expect(doctor.getByText(/Assisted draft sources/)).toContainText('Patient intake');
  await expect(doctor.getByText(/Assisted draft sources/)).toContainText('Transcript');
  await expect(doctor.getByLabel('Visit summary')).toHaveValue(/Synthetic outpatient review/);
  await expect(doctor.getByLabel('Visit summary')).toHaveValue(/patient:.*appointment.*tomorrow/i);
  await doctor.getByLabel('Patient instructions').fill('Review the sample instructions.');
  await doctor.getByText('Add medicine').click();
  await doctor.getByLabel('Medicine and strength').fill('Sample A');
  await doctor.getByLabel('Dose, route and instructions').fill('Demonstration only');
  await doctor.getByLabel('Days', { exact: true }).fill('2');
  // Leave enough time for save, draft visibility and signature around a minute boundary.
  const doseAt = Math.floor((Date.now() + 8000) / 60000) * 60000;
  const inClinic = new Date(doseAt + 19800000).toISOString();
  await doctor.getByLabel('Start date').fill(inClinic.slice(0, 10));
  await doctor.getByLabel('Time in IST').fill(inClinic.slice(11, 16));
  const follow = new Date(Date.now() + 19800000 + 86400000 * 8).toISOString().slice(0, 10);
  await doctor.getByLabel('Follow-up date').fill(follow);
  await doctor.getByText('Save draft', { exact: true }).click();
  await expect(doctor.getByText('Draft saved', { exact: true }).first()).toBeVisible();
  await patient.reload();
  await expect(patient.getByText('Sample A')).toHaveCount(0);
  await doctor.getByText('Review and sign').click();
  await expect(doctor.getByRole('heading', { name: 'Prescription & note checks' })).toBeVisible();
  await expect(doctor.locator('.review-checks mark').first()).toContainText('Confirm the history');
  await doctor.getByText('Sign and release').click();
  await expect(doctor.getByText('Signed record')).toBeVisible();
  await expect(doctor.getByText(/Reviewed assisted draft/)).toBeVisible();
  await patient.reload();
  await expect(patient.getByText('Review the sample instructions.')).toBeVisible();
  await expect(patient.getByText('Sample A')).toBeVisible();
  const [pdf] = await Promise.all([
    patient.waitForEvent('download'),
    patient.getByText('Download PDF').click(),
  ]);
  expect(pdf.suggestedFilename()).toMatch(/^visit-1-.*pdf$/);
  const pdfContents = (await readFile(await pdf.path())).toString('latin1');
  expect(pdfContents).toContain('Sample A');
  expect(pdfContents).toContain('Signed by Dr. Aditi Rao');
  expect(pdfContents).toContain('Demonstration only');
  await patient.getByRole('button', { name: 'View medicine schedule' }).click();
  await expect(patient.getByText('This prescription’s schedule')).toBeVisible();
  await expect(patient.locator('.item.dose')).toHaveCount(2);
  await patient.reload();
  await expect(patient.locator('.item.dose')).toHaveCount(2);
  await patient.getByRole('button', { name: 'Show full schedule' }).click();
  await expect(patient.getByText('This prescription’s schedule')).toHaveCount(0);
  await patient.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await patient.getByRole('button', { name: 'Review care plan' }).click();
  await expect(patient.getByText('Signed record', { exact: true })).toBeVisible();
  await expect.poll(() => Date.now(), { timeout: 10000 }).toBeGreaterThanOrEqual(doseAt);
  await patient.getByRole('link', { name: 'Medicines' }).click();
  await patient.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(patient.getByLabel('Medication week')).toBeVisible();
  await patient.getByRole('button', { name: 'Next week' }).click();
  await expect(patient.getByText('No doses on this day')).toBeVisible();
  await patient.getByRole('button', { name: 'This week' }).click();
  await patient.getByRole('button', { name: 'Taken', exact: true }).click();
  await patient.getByText('History', { exact: true }).click();
  await expect(patient.getByText('Sample A')).toBeVisible();
  await patient.getByRole('link', { name: 'Care assistant' }).click();
  await patient.getByRole('button', { name: 'Suggestions', exact: true }).click();
  await patient.getByText('How much did I pay?', { exact: true }).click();
  await expect(patient.getByRole('status')).toContainText('Paid ₹650.00');
  await patient.getByRole('button', { name: 'Suggestions', exact: true }).click();
  await patient.getByText('Last prescription', { exact: true }).click();
  await expect(patient.getByRole('status')).toHaveCount(2);
  await expect(patient.getByRole('status').last()).toContainText(
    'Signed prescriptions · 1 matching visit',
  );
  await patient
    .getByRole('button', { name: /Dr. Aditi Rao/ })
    .first()
    .click();
  await patient.getByText('Schedule recheck').click();
  await patient.getByRole('button', { name: '10:30' }).first().click();
  await patient.getByRole('button', { name: 'Reserve appointment' }).click();
  await patient.getByRole('button', { name: /^Pay / }).click();
  await expect(patient.getByText('Payment verified').first()).toBeVisible();
  await admin.reload();
  await expect(admin.getByText('Visit summary signed')).toBeVisible();
  await expect(admin.getByText('Sample A')).toHaveCount(0);
  await expect(admin.getByText('Hello from the patient')).toHaveCount(0);
  for (const page of [patient, doctor, admin]) await page.close();
});
