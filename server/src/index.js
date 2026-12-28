import { readFileSync } from 'node:fs';
import 'dotenv/config';
import mongoose from 'mongoose';
import { readIceServers } from './clinic/rooms.js';
import { createClinic } from './clinic/app.js';

if (!process.env.MONGODB_URI)
  throw new Error('Set MONGODB_URI to a dedicated clinic database. See docs/CLINIC.md.');
mongoose.set('bufferCommands', false);
await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 6000 });
const accessCode = process.env.CLINIC_ACCESS_FILE
  ? readFileSync(process.env.CLINIC_ACCESS_FILE, 'utf8').trim()
  : '';
if (process.env.CLINIC_ACCESS_FILE && accessCode.length < 16) throw new Error('Missing clinic access code');
const clinic = await createClinic({
  accessCode,
  iceServers: readIceServers(process.env.CLINIC_ICE_SERVERS),
  smtpHost: process.env.SANDBOX_SMTP,
  sandbox: process.env.CLINIC_SANDBOX === 'true',
  sampleVisits: process.env.CLINIC_SAMPLE_VISITS === 'true',
  assistantUrl: process.env.ASSISTANT_URL,
});
const port = Number(process.env.PORT || 5001);
clinic.server.listen(port, () => console.log('HealthSync listening on port', port));
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, async () => {
    await clinic.close();
    await mongoose.disconnect();
  });
