import { readFileSync, existsSync } from 'node:fs';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import 'dotenv/config';
import mongoose from 'mongoose';
import { readIceServers } from './clinic/rooms.js';
import { createClinic } from './clinic/app.js';
import { geminiPlanner } from './clinic/gemini.js';
import { stripeTest } from './clinic/stripe.js';
import { razorpayTest } from './clinic/razorpay.js';

const env = process.env;
if (!env.MONGODB_URI)
  throw new Error('Set MONGODB_URI to a dedicated clinic database. See docs/CLINIC.md.');
const read = (path) => readFileSync(path, 'utf8').trim();
const optional = (path) => (path && existsSync(path) ? read(path) : '');
const accessCode = env.CLINIC_ACCESS_FILE ? read(env.CLINIC_ACCESS_FILE) : '';
if (env.CLINIC_ACCESS_FILE && accessCode.length < 16) throw new Error('Missing clinic access code');
const sandbox = env.CLINIC_SANDBOX === 'true';
const testConfig = optional(env.CLINIC_RAZORPAY_FILE);
const razorpay = testConfig ? razorpayTest(JSON.parse(testConfig)) : undefined;
const stripeConfig = optional(env.CLINIC_STRIPE_FILE);
const stripe = stripeConfig ? stripeTest(JSON.parse(stripeConfig)) : undefined;
const practiceAccounts = env.CLINIC_ACCOUNTS_FILE ? JSON.parse(read(env.CLINIC_ACCOUNTS_FILE)) : undefined;
mongoose.set('bufferCommands', false);
await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 6000 });
let demo,
  stopping = false;
if (env.CLINIC_DEMO_URI) {
  // Each process owns one Mongoose connection, session store, mail timer and room registry.
  if (sandbox || new URL(env.CLINIC_DEMO_URI).pathname === new URL(env.MONGODB_URI).pathname || !accessCode)
    throw new Error('Set separate clinic and example database names and a private access code.');
  demo = fork(new URL(import.meta.url), [], {
    env: {
      ...env,
      MONGODB_URI: env.CLINIC_DEMO_URI,
      CLINIC_DEMO_URI: '',
      CLINIC_ACCOUNTS_FILE: '',
      CLINIC_SANDBOX: 'true',
      CLINIC_BASE: '/demo',
      PORT: '5002',
    },
  });
  demo.once('exit', () => {
    if (!stopping) process.exit(1);
  });
  await once(demo, 'message');
}
const clinic = await createClinic({
  agentDecide: sandbox ? geminiPlanner(optional(env.CLINIC_GEMINI_FILE)) : undefined,
  accessCode,
  practiceAccounts,
  razorpay,
  stripe,
  basePath: env.CLINIC_BASE,
  hasDemo: !!demo,
  testPayments: env.CLINIC_TEST_PAYMENTS === 'true',
  iceServers: readIceServers(env.CLINIC_ICE_SERVERS),
  smtpHost: env.SANDBOX_SMTP,
  captureMail: env.CLINIC_CAPTURE_MAIL === 'true',
  sandbox,
  sampleVisits: env.CLINIC_SAMPLE_VISITS === 'true',
  assistantUrl: env.ASSISTANT_URL,
});
const port = Number(env.PORT || 5001);
clinic.server.listen(port, () => {
  console.log('HealthSync listening on port', port);
  process.send?.('ready');
});
async function close() {
  if (stopping) return;
  stopping = true;
  demo?.kill('SIGTERM');
  await clinic.close();
  await mongoose.disconnect();
  if (process.connected) process.disconnect();
}
for (const signal of ['SIGTERM', 'SIGINT', 'disconnect']) process.once(signal, close);
