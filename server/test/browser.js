import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
import { readIceServers } from '../src/clinic/rooms.js';
import { practiceFixture } from './practice-fixture.js';
import { createClinic } from '../src/clinic/app.js';

if (!process.env.TEST_MONGO) throw new Error('Set TEST_MONGO to the test MongoDB server URL');
const dbName = 'clinic_browser_' + randomUUID().replaceAll('-', '');
await mongoose.connect(process.env.TEST_MONGO, { dbName });
const fixture = process.argv[2] === '--practice' ? practiceFixture() : undefined;
const clinic = await createClinic({
  sandbox: true,
  ...fixture?.options,
  iceServers: readIceServers(process.env.TEST_ICE_SERVERS),
  smtpHost: process.env.TEST_SMTP,
  publicDir: resolve('../client/dist'),
  assistantUrl: process.env.TEST_ASSISTANT,
});
try {
  clinic.server.listen(0, '127.0.0.1');
  await once(clinic.server, 'listening');
  const url = 'http://127.0.0.1:' + clinic.server.address().port;
  const legacy = process.argv[2] === '--jest';
  const client = spawn(
    'npm',
    legacy
      ? ['test', '--', '--runInBand', '__tests__/api.test.js']
      : ['run', 'e2e', '--', ...process.argv.slice(fixture ? 3 : 2)],
    {
      cwd: legacy ? '.' : '../client',
      stdio: 'inherit',
      env: { ...process.env, ...fixture?.env, CLINIC_URL: url, API_URL: url + '/api' },
    },
  );
  const [code] = await once(client, 'exit');
  process.exitCode = code ?? 1;
} finally {
  await clinic.close();
  if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
