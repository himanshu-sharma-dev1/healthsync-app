import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const microphone = fileURLToPath(new URL('./e2e/fixtures/appointment.wav', import.meta.url));
export default defineConfig({
  testDir: process.env.TEST_CHECKOUT_CONTRACT === 'yes' ? './e2e-practice' : './e2e',
  workers: 1,
  retries: 0,
  timeout: 90000,
  use: {
    actionTimeout: 10000,
    baseURL: process.env.CLINIC_URL || 'http://127.0.0.1:9019',
    launchOptions: {
      args: [
        ...(process.env.TEST_ICE_SERVERS ? [] : ['--disable-features=WebRtcHideLocalIpsWithMdns']),
        '--use-fake-device-for-media-stream',
        '--use-file-for-fake-audio-capture=' + microphone,
        '--use-fake-ui-for-media-stream',
      ],
    },
    screenshot: 'only-on-failure',
  },
});
