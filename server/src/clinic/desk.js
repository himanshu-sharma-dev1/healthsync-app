import { z } from 'zod';
import { allow, check, route, short } from './common.js';
import { audit, loadVisit, view } from './visits.js';

export function validHold(v) {
  check(
    v.status === 'reserved' && v.expiresAt > new Date() && ['pending', 'failed'].includes(v.paymentStatus),
    409,
    'Check the appointment and payment status before continuing.',
  );
}
export function confirm(v, user, method, transaction, test) {
  v.status = v.status === 'reserved' ? 'confirmed' : v.status;
  v.expiresAt = undefined;
  v.paymentStatus = 'paid';
  v.receipt = {
    number: 'HS-' + v.id.toUpperCase(),
    method,
    transaction,
    sandbox: test,
    amount: v.amount,
    currency: v.currency,
    paidAt: new Date(),
    serviceDate: v.date,
  };
  audit(
    v,
    user,
    ['razorpay', 'stripe'].includes(method) ? 'Payment verified' : 'Collection recorded at reception',
  );
}
export async function recordGatewayRefund(v, user, provider) {
  check(v.status === 'confirmed', 409, 'The appointment has started. Review the refund with reception.');
  v.receipt.refundedAt = new Date();
  v.paymentStatus = 'refunded';
  v.refundRequested = undefined;
  v.status = 'cancelled';
  v.activeSlot = false;
  audit(v, user, provider + ' test refund verified');
  await v.save();
}
export function deskRoutes(api, { testPayments = false } = {}) {
  api.post(
    '/appointments/:id/at-desk',
    allow('patient', 'admin'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      if (v.paymentMethod === 'desk' && v.status === 'confirmed') return res.json(view(v, req.user));
      validHold(v);
      check(!v.checkout, 409, 'Check the existing online order before switching methods.');
      v.paymentMethod = 'desk';
      v.paymentStatus = 'pending';
      v.status = 'confirmed';
      v.expiresAt = undefined;
      audit(v, req.user, 'Pay at reception selected');
      await v.save();
      res.json(view(v, req.user));
    }),
  );
  api.post(
    '/appointments/:id/collection',
    allow('admin'),
    route(async (req, res) => {
      const { method, reference } = z
        .strictObject({
          method: z.enum(['cash', 'card', 'upi']),
          reference: short,
          received: z.literal(true),
        })
        .parse(req.body);
      const v = await loadVisit(req.user, req.params.id);
      if (v.receipt?.method === method && v.receipt.transaction === reference)
        return res.json(view(v, req.user));
      check(
        !v.receipt &&
          v.paymentMethod === 'desk' &&
          v.paymentStatus === 'pending' &&
          ['confirmed', 'in-progress', 'completed'].includes(v.status),
        409,
        'Select pay at reception on an unpaid booking first.',
      );
      confirm(v, req.user, method, reference, testPayments);
      await v.save();
      res.json(view(v, req.user));
    }),
  );
  api.post(
    '/appointments/:id/refund-request',
    allow('patient', 'admin'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      check(
        v.status === 'confirmed' && v.receipt && v.paymentStatus === 'paid',
        409,
        'An active paid appointment is required.',
      );
      if (!v.refundRequested) {
        v.refundRequested = new Date();
        audit(v, req.user, 'Refund requested');
        await v.save();
      }
      res.json(view(v, req.user));
    }),
  );
  api.post(
    '/appointments/:id/refund',
    allow('admin'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      const { reference } = z.strictObject({ reference: short, returned: z.literal(true) }).parse(req.body);
      if (v.receipt?.refundReference === reference) return res.json(view(v, req.user));
      check(
        v.status === 'confirmed' &&
          v.refundRequested &&
          v.paymentStatus === 'paid' &&
          v.paymentMethod === 'desk',
        409,
        'A pending desk refund is required.',
      );
      v.receipt.refundReference = reference;
      v.receipt.refundedAt = new Date();
      v.paymentStatus = 'refunded';
      v.refundRequested = undefined;
      v.activeSlot = false;
      v.status = 'cancelled';
      audit(v, req.user, 'Reception recorded refund');
      audit(v, req.user, 'Appointment cancelled');
      await v.save();
      res.json(view(v, req.user));
    }),
  );
}
