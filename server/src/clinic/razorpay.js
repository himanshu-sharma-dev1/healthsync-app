import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { allow, check, route } from './common.js';
import { audit, loadVisit, view } from './visits.js';
import { validHold, confirm } from './desk.js';

const order = z.string().regex(/^order_[a-zA-Z0-9]{1,48}$/);
const payment = z.string().regex(/^pay_[a-zA-Z0-9]{1,48}$/);
const callback = z.object({
  razorpay_order_id: order,
  razorpay_payment_id: payment,
  razorpay_signature: z.string().regex(/^[a-fA-F0-9]{64}$/),
});
const unavailable = 'Razorpay Test Mode is unavailable. No payment has been verified.';

// This adapter deliberately has no live key or money-moving endpoint.
export function razorpayTest({ keyId, secret }, fetcher = fetch) {
  z.string()
    .regex(/^rzp_test_[A-Za-z0-9]{1,64}$/)
    .parse(keyId);
  z.string().min(8).max(256).parse(secret);
  const authorization = 'Basic ' + Buffer.from(keyId + ':' + secret).toString('base64');
  async function request(path, body) {
    try {
      const response = await fetcher('https://api.razorpay.com/v1' + path, {
        method: body ? 'POST' : 'GET',
        headers: { authorization, 'content-type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (response.ok) return await response.json();
    } catch {
      /* Do not print gateway credentials or payloads. */
    }
    check(false, 502, unavailable);
  }
  return {
    keyId,
    async create({ amount, currency, receipt }) {
      const remote = await request('/orders', { amount, currency, receipt });
      check(
        order.safeParse(remote?.id).success &&
          remote.amount === amount &&
          remote.currency === currency &&
          remote.receipt === receipt,
        502,
        unavailable,
      );
      return remote.id;
    },
    verify(id, fields) {
      const data = callback.parse(fields);
      const expected = createHmac('sha256', secret)
        .update(id + '|' + data.razorpay_payment_id)
        .digest();
      check(
        id === data.razorpay_order_id &&
          timingSafeEqual(expected, Buffer.from(data.razorpay_signature, 'hex')),
        400,
        'The payment signature or order does not match this booking.',
      );
      return data.razorpay_payment_id;
    },
    payment: (id) => request('/payments/' + payment.parse(id)),
    async payments(id) {
      const list = await request('/orders/' + order.parse(id) + '/payments');
      check(Array.isArray(list?.items), 502, unavailable);
      return list.items;
    },
  };
}

function sameOrder(v, p) {
  return (
    p &&
    p.order_id === v.checkout.session &&
    p.amount === v.amount &&
    p.currency === v.currency &&
    payment.safeParse(p.id).success
  );
}
function captured(v, p) {
  return sameOrder(v, p) && p.status === 'captured' && p.captured === true && p.amount_refunded === 0;
}
async function record(v, user, p) {
  check(captured(v, p), 409, 'No matching captured test payment. Check the order again before retrying.');
  if (v.receipt) {
    check(
      v.receipt.transaction === p.id && v.paymentStatus === 'paid',
      409,
      'Check the existing receipt first.',
    );
    return;
  }
  check(
    v.paymentStatus === 'review' && v.status === 'reserved' && v.activeSlot,
    409,
    'This slot is no longer reserved.',
  );
  confirm(v, user, 'razorpay', p.id, true);
  await v.save();
}
export function razorpayRoutes(api, { razorpay: gateway }) {
  const base = '/appointments/:id/checkout';
  const load = async (req, existing = true) => {
    check(gateway, 503, 'Razorpay test keys have not been configured.');
    const v = await loadVisit(req.user, req.params.id);
    if (existing)
      check(
        v.checkout?.session && v.paymentMethod === 'razorpay',
        409,
        'There is no online order for this appointment.',
      );
    return v;
  };
  api.post(
    base,
    allow('patient'),
    route(async (req, res) => {
      const v = await load(req, false);
      if (v.checkout) {
        check(
          v.paymentStatus === 'review' && v.status === 'reserved' && v.checkout.session,
          409,
          'Refresh to check your existing order.',
        );
      } else {
        validHold(v);
        // Save before dispatch so competing tabs cannot both create a payable order.
        v.checkout = { attempt: randomUUID().replaceAll('-', ''), startedAt: new Date() };
        v.paymentStatus = 'review';
        v.paymentMethod = 'razorpay';
        audit(v, req.user, 'Razorpay test order requested');
        await v.save();
        try {
          v.checkout.session = await gateway.create({
            amount: v.amount,
            currency: v.currency,
            receipt: 'HS-' + v.checkout.attempt,
          });
        } catch (error) {
          // An order with no ID ever released to Checkout cannot have collected a payment.
          v.checkout = undefined;
          v.paymentStatus = 'failed';
          v.paymentMethod = undefined;
          audit(v, req.user, 'Test checkout could not open');
          await v.save();
          throw error;
        }
        await v.save();
      }
      res.json({
        keyId: gateway.keyId,
        orderId: v.checkout.session,
        amount: v.amount,
        currency: v.currency,
      });
    }),
  );
  api.post(
    base + '/verify',
    allow('patient'),
    route(async (req, res) => {
      const v = await load(req);
      const id = gateway.verify(v.checkout.session, req.body);
      const details = await gateway.payment(id);
      check(details?.id === id, 409, 'The gateway returned a different payment.');
      await record(v, req.user, details);
      res.json(view(v, req.user));
    }),
  );
  api.post(
    base + '/recover',
    allow('patient', 'admin'),
    route(async (req, res) => {
      const v = await load(req);
      if (v.receipt) {
        const p = await gateway.payment(v.receipt.transaction);
        check(
          sameOrder(v, p) && v.receipt.transaction === p.id,
          409,
          'The payment does not match this order.',
        );
        if (p.status === 'refunded' && p.amount_refunded === v.amount && v.paymentStatus === 'paid') {
          check(
            v.status === 'confirmed',
            409,
            'The appointment has started. Review the refund with reception.',
          );
          v.receipt.refundedAt = new Date();
          v.paymentStatus = 'refunded';
          v.refundRequested = undefined;
          v.status = 'cancelled';
          v.activeSlot = false;
          audit(v, req.user, 'Razorpay test refund verified');
          await v.save();
        } else
          check(
            captured(v, p) || v.paymentStatus === 'refunded',
            409,
            'No full refund was verified. Review the order again.',
          );
      } else {
        const found = (await gateway.payments(v.checkout.session)).filter((p) => captured(v, p));
        check(
          found.length === 1,
          409,
          'Unable to verify one captured payment. Check the order again before retrying.',
        );
        await record(v, req.user, found[0]);
      }
      res.json(view(v, req.user));
    }),
  );
  // A user who dismissed Test Checkout can release a hold only after checking the order.
  api.post(
    base + '/abandon',
    allow('patient', 'admin'),
    route(async (req, res) => {
      const v = await load(req, false);
      check(
        v.checkout &&
          v.paymentMethod === 'razorpay' &&
          v.paymentStatus === 'review' &&
          !v.receipt &&
          v.status === 'reserved',
        409,
        'Check the existing payment first.',
      );
      if (v.checkout.session) {
        const rows = await gateway.payments(v.checkout.session);
        check(
          rows.every((p) => sameOrder(v, p) && p.status === 'failed'),
          409,
          'There may be a payment. Recheck its status before leaving.',
        );
      } else check(+v.checkout.startedAt < Date.now() - 30000, 409, 'The order is opening. Please wait.');
      v.checkout = undefined;
      v.paymentMethod = undefined;
      v.paymentStatus = 'pending';
      audit(v, req.user, 'Unpaid test checkout closed');
      await v.save();
      res.json(view(v, req.user));
    }),
  );
}
