import { monitorCases } from './coordination.js';
import { deliverMail, deliveryRoutes } from './deliveries.js';
import { localMail } from './mail.js';
import express from 'express';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import helmet from 'helmet';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { identityRoutes, initIdentity } from './identity.js';
import { Visit } from './visits.js';
import { schedulingRoutes, expireReservations } from './scheduling.js';
import { billingRoutes } from './billing.js';
import { careRoutes } from './records.js';
import { notificationRoutes, deliverDue } from './notifications.js';
import { administrationRoutes } from './administration.js';
import { reportRoutes } from './reports.js';
import { rooms } from './rooms.js';
import { assistantRoutes } from './assistant.js';
import { allow, handleError } from './common.js';
import { addSampleVisits } from './samples.js';
import { continuityRoutes } from './continuity.js';
import { agentRoutes } from './agent.js';
import { referenceRoutes } from './references.js';
import { exchangeRoutes } from './exchange.js';
import { reviewRoutes } from './review.js';
import { deskRoutes } from './desk.js';
import { stripeRoutes } from './stripe.js';
import { razorpayRoutes } from './razorpay.js';

export async function createClinic(options) {
  await Promise.all([initIdentity(options.sandbox, options.practiceAccounts), Visit.init()]);
  await expireReservations();
  if (options.sandbox && options.sampleVisits) await addSampleVisits();
  const app = express();
  if (process.env.TRUST_CLINIC_EDGE === 'true') app.set('trust proxy', 1);
  const server = createServer(app);
  const api = express.Router();
  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      strictTransportSecurity: false,
      contentSecurityPolicy: {
        directives: {
          'upgrade-insecure-requests': null,
          'media-src': ["'self'", 'blob:'],
          'connect-src': ["'self'", 'ws:', 'wss:', ...(options.razorpay ? ['https://*.razorpay.com'] : [])],
          ...(options.razorpay && {
            'script-src': ["'self'", 'https://checkout.razorpay.com/v1/checkout.js'],
            'frame-src': ["'self'", 'https://*.razorpay.com'],
          }),
        },
      },
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(
    (options.basePath || '') + '/api',
    (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    },
    api,
  );
  api.get('/health', (req, res) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable', sandbox: options.sandbox });
  });
  const send = localMail(options);
  identityRoutes(api, { ...options, send });
  continuityRoutes(api);
  agentRoutes(api, options);
  reviewRoutes(api);
  exchangeRoutes(api);
  referenceRoutes(api, options);
  // Staff worklists use a limited projection. Keep clinical and admin APIs separate.
  api.use(allow('patient', 'doctor', 'admin'));
  deliveryRoutes(api);
  schedulingRoutes(api, options);
  administrationRoutes(api, options);
  reportRoutes(api);
  billingRoutes(api, options);
  razorpayRoutes(api, options);
  stripeRoutes(api, options);
  if (!options.sandbox) deskRoutes(api, options);
  careRoutes(api, options);
  const video = rooms(server, api, options);
  assistantRoutes(api, { ...options, notifyConsent: video.notifyConsent });
  notificationRoutes(api);
  api.use((req, res) => res.status(404).json({ message: 'Unknown operation' }));
  // The standalone player and recordings work from the docs directory offline, too.
  const films = fileURLToPath(new URL('../../../docs/clinic/watch/', import.meta.url));
  app.use('/watch', express.static(films), (_req, res) => res.sendStatus(404));
  app.use(express.static(options.publicDir || 'public'));
  app.get('*', (req, res) => res.sendFile(resolve(options.publicDir || 'public', 'index.html')));
  app.use(handleError);
  const stopMonitor = monitorCases();
  let running;
  const timer = setInterval(() => {
    if (running) return;
    running = Promise.all([expireReservations(), deliverDue()])
      .then(() => deliverMail(send))
      .catch((e) => console.error('Clinic timer', e.name))
      .finally(() => {
        running = undefined;
      });
  }, 5000);
  timer.unref();
  return {
    server,
    close: async () => {
      clearInterval(timer);
      await stopMonitor();
      await video.close();
      await running;
      if (server.listening) await new Promise((done) => server.close(done));
    },
  };
}
