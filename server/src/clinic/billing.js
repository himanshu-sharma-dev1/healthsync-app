import { exampleEvent, checkedExampleReference } from './payment-examples.js';
import mongoose from 'mongoose';
import { z } from 'zod';
import { allow, check, route, validId } from './common.js';
import { audit, loadVisit, view } from './visits.js';

// The sandbox ledger is independent of the visit. Reconciliation reads the
// original provider result and never starts another charge.
export const Charge = mongoose.model(
  'SandboxCharge',
  new mongoose.Schema({
    visit: String,
    attempt: { type: String, unique: true },
    amount: Number,
    currency: String,
    result: { type: String, enum: ['declined', 'settled'] },
    paidAt: Date,
    provider: String,
    example: mongoose.Schema.Types.Mixed,
  }),
);
const pay = z.strictObject({
  provider: z.enum(['stripe', 'razorpay']).optional(),
  requestId: z.uuid(),
  scenario: z.enum(['approved', 'declined', 'delayed']),
});

export function sandboxReceipt(visit, result) {
  return {
    sandbox: true,
    number: 'HS-' + result.id.toUpperCase(),
    transaction: result.id,
    amount: result.amount,
    currency: result.currency,
    paidAt: result.paidAt,
    serviceDate: visit.date,
  };
}

async function settle(visit, user) {
  const attempt = visit.attempts.at(-1);
  const result = attempt?.id && (await Charge.findOne({ attempt: attempt.id }));
  check(
    result &&
      result.provider === attempt.provider &&
      result.visit === visit.id &&
      result.amount === visit.amount &&
      result.currency === visit.currency &&
      (result.result === 'declined' || (result.result === 'settled' && result.paidAt)),
    409,
    'No matching provider record yet. Keep this payment under review.',
  );
  if (result.result === 'declined') {
    visit.paymentStatus = 'failed';
    audit(visit, user, 'Payment declined');
  } else {
    visit.paymentStatus = 'paid';
    visit.status = 'confirmed';
    visit.expiresAt = undefined;
    const ref = attempt.provider ? checkedExampleReference(visit, attempt, result.example) : undefined;
    visit.receipt = {
      ...sandboxReceipt(visit, result),
      simulatedProvider: attempt.provider,
      providerReference: ref,
    };
    audit(visit, user, 'Payment verified');
  }
  await visit.save();
}

async function start(visit, user, fields) {
  const prior = visit.attempts.find((a) => a.key === fields.requestId);
  if (prior) {
    check(
      prior.scenario === fields.scenario && prior.provider === fields.provider,
      409,
      'Payment reference already used',
    );
    return;
  }
  check(
    visit.status === 'reserved' &&
      visit.expiresAt > new Date() &&
      ['pending', 'failed'].includes(visit.paymentStatus),
    409,
    'Refresh the visit to check payment status',
  );
  const id = new mongoose.Types.ObjectId().toString();
  visit.attempts.push({ id, key: fields.requestId, scenario: fields.scenario, provider: fields.provider });
  visit.paymentStatus = 'review';
  audit(visit, user, 'Payment submitted');
  // A second payer cannot dispatch a charge unless this versioned write wins.
  await visit.save();
  await Charge.create({
    visit: visit.id,
    attempt: id,
    provider: fields.provider,
    example: fields.provider
      ? exampleEvent(fields.provider, id, visit.amount, visit.currency, fields.scenario !== 'declined')
      : undefined,
    amount: visit.amount,
    currency: visit.currency,
    result: fields.scenario === 'declined' ? 'declined' : 'settled',
    paidAt: new Date(),
  });
  if (fields.scenario !== 'delayed') await settle(visit, user);
}

export function billingRoutes(api, { sandbox, testPayments }) {
  const requireSandbox = () => check(sandbox || testPayments, 503, 'Practice payments are disabled');
  api.post(
    '/appointments/:id/pay',
    allow('patient', 'admin'),
    route(async (req, res) => {
      requireSandbox();
      const visit = await loadVisit(req.user, req.params.id);
      check(!visit.checkout, 409, 'There is an online order for this appointment.');
      await start(visit, req.user, pay.parse(req.body));
      res.json(view(visit, req.user));
    }),
  );
  api.post(
    '/appointments/:id/reconcile',
    allow('admin', 'patient'),
    route(async (req, res) => {
      requireSandbox();
      const visit = await loadVisit(req.user, req.params.id);
      check(!visit.checkout, 409, 'Check this payment with the original gateway.');
      if (visit.paymentStatus === 'review') await settle(visit, req.user);
      res.json(view(visit, req.user));
    }),
  );
  api.patch(
    '/appointments/:id/cancel',
    route(async (req, res) => {
      const visit = await loadVisit(req.user, req.params.id);
      if (visit.status === 'cancelled') return res.json(view(visit, req.user));
      check(
        ['reserved', 'confirmed'].includes(visit.status) && visit.paymentStatus !== 'review',
        409,
        'This appointment cannot be cancelled now. Check payment and visit status.',
      );
      if (visit.paymentStatus === 'paid') {
        check(
          (sandbox || testPayments) && !visit.receipt?.method,
          409,
          'A recorded payment must be refunded before cancellation.',
        );
        // Charges are immutable settlement evidence. Record the local sandbox
        // reversal, receipt, slot release and audit trail in a single visit save.
        const matched =
          visit.receipt &&
          (await Charge.exists({
            _id: visit.receipt.transaction,
            visit: visit.id,
            amount: visit.amount,
            currency: visit.currency,
            result: 'settled',
          }));
        check(matched, 409, 'Unable to match the original payment. Review this visit before cancelling.');
        const now = new Date();
        visit.paymentStatus = 'refunded';
        visit.receipt.refundedAt = now;
        audit(visit, req.user, 'Sandbox refund issued');
      }
      visit.status = 'cancelled';
      visit.activeSlot = false;
      audit(visit, req.user, 'Appointment cancelled');
      await visit.save();
      res.json(view(visit, req.user));
    }),
  );
  // Legacy clients cannot create a payment with a caller-supplied amount.
  api.post(
    ['/payments/create-checkout', '/payments/square/create-payment'],
    route(async (req, res) => {
      validId(req.body.appointmentId);
      res.status(400).json({ message: 'Open the appointment to use clinic checkout' });
    }),
  );
}
