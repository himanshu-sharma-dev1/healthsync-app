import Stripe from 'stripe';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { allow, check, route } from './common.js';
import { loadVisit, audit, view } from './visits.js';
import { validHold, confirm, recordGatewayRefund } from './desk.js';
import { stripeMatches, stripeTransaction } from './payment-evidence.js';

const unavailable = 'Stripe Test Mode is unavailable. No payment has been verified.';

export function stripeTest({ secretKey, origin }, sessions) {
  z.string()
    .regex(/^sk_test_[A-Za-z0-9]{8,200}$/)
    .parse(secretKey);
  const root = new URL(origin);
  check(
    root.origin === origin &&
      (root.protocol === 'https:' ||
        (root.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(root.hostname))),
    500,
    'Set the clinic origin.',
  );
  const checkout =
    sessions || new Stripe(secretKey, { timeout: 6500, maxNetworkRetries: 1 }).checkout.sessions;
  async function call(action) {
    try {
      return await action();
    } catch {
      check(false, 502, unavailable);
    }
  }
  return {
    create({ amount, currency, attempt }) {
      const back = origin + '/patient/billing?stripe=';
      return call(() =>
        checkout.create(
          {
            client_reference_id: attempt,
            mode: 'payment',
            payment_method_types: ['card'],
            line_items: [
              {
                quantity: 1,
                price_data: {
                  currency: currency.toLowerCase(),
                  unit_amount: amount,
                  product_data: { name: 'Practice checkout' },
                },
              },
            ],
            success_url: back + 'return',
            cancel_url: back + 'cancel',
          },
          { idempotencyKey: 'checkout-' + attempt },
        ),
      );
    },
    read: (id) => call(() => checkout.retrieve(id, { expand: ['payment_intent.latest_charge'] })),
    expire: (id) => call(() => checkout.expire(id)),
  };
}
function redirect(v, s) {
  check(stripeMatches(v, s), 409, 'The test session does not match this booking.');
  check(
    s.status === 'open' &&
      s.payment_status === 'unpaid' &&
      typeof s.url === 'string' &&
      s.url.startsWith('https://checkout.stripe.com/'),
    409,
    'Check the current Stripe payment before continuing.',
  );
  return { url: s.url };
}
export function stripeRoutes(api, { stripe }) {
  const base = '/appointments/:id/stripe';
  const load = async (req, existing = true) => {
    check(stripe, 503, 'Stripe test keys have not been configured.');
    const v = await loadVisit(req.user, req.params.id);
    if (existing || v.checkout)
      check(
        v.checkout && v.paymentMethod === 'stripe',
        409,
        'There is no Stripe order for this appointment.',
      );
    return v;
  };
  const reviewing = (v) =>
    check(
      v.status === 'reserved' && v.paymentStatus === 'review' && v.activeSlot && !v.receipt,
      409,
      'Review the existing booking and receipt.',
    );
  api.post(
    base,
    allow('patient'),
    route(async (req, res) => {
      const v = await load(req, false);
      if (v.checkout) {
        reviewing(v);
        check(v.checkout.session, 409, 'The checkout is opening. Check again in a moment.');
        return res.json(redirect(v, await stripe.read(v.checkout.session)));
      }
      validHold(v);
      v.checkout = { attempt: randomUUID(), startedAt: new Date() };
      v.paymentStatus = 'review';
      v.paymentMethod = 'stripe';
      audit(v, req.user, 'Stripe test session requested');
      await v.save();
      let result;
      try {
        const s = await stripe.create({
          amount: v.amount,
          currency: v.currency,
          attempt: v.checkout.attempt,
        });
        v.checkout.session = s?.id;
        result = redirect(v, s);
      } catch (error) {
        // No hosted URL was returned to a user, so this attempt could not be paid.
        v.checkout = undefined;
        v.paymentStatus = 'failed';
        v.paymentMethod = undefined;
        audit(v, req.user, 'Test checkout could not open');
        await v.save();
        throw error;
      }
      await v.save();
      res.json(result);
    }),
  );
  api.post(
    base + '/recover',
    allow('patient', 'admin'),
    route(async (req, res) => {
      const v = await load(req);
      check(v.checkout.session, 409, 'The order is opening. Please wait.');
      const event = stripeTransaction(v, await stripe.read(v.checkout.session));
      check(
        event,
        409,
        'Stripe has not verified a matching test payment. Check again or close an unpaid session.',
      );
      if (v.receipt) {
        check(
          v.receipt.method === 'stripe' && event.id === v.receipt.transaction,
          409,
          'The payment does not match this receipt.',
        );
        if (event.refunded && v.paymentStatus === 'paid') await recordGatewayRefund(v, req.user, 'Stripe');
        else
          check((v.paymentStatus === 'refunded') === event.refunded, 409, 'Review the test refund status.');
      } else {
        reviewing(v);
        check(!event.refunded, 409, 'The payment was already refunded. Review it with reception.');
        confirm(v, req.user, 'stripe', event.id, true);
        await v.save();
      }
      res.json(view(v, req.user));
    }),
  );
  api.post(
    base + '/abandon',
    allow('patient', 'admin'),
    route(async (req, res) => {
      const v = await load(req);
      reviewing(v);
      if (v.checkout.session) {
        let s = await stripe.read(v.checkout.session);
        check(
          stripeMatches(v, s) && s.payment_status === 'unpaid' && ['open', 'expired'].includes(s.status),
          409,
          'Check for a payment before closing this session.',
        );
        if (s.status === 'open') {
          await stripe.expire(v.checkout.session);
          s = await stripe.read(v.checkout.session);
        }
        check(
          stripeMatches(v, s) &&
            s.status === 'expired' &&
            s.payment_status === 'unpaid' &&
            (!s.payment_intent || s.payment_intent.status === 'canceled'),
          409,
          'The test session may still be payable. Check again.',
        );
      } else
        check(+v.checkout.startedAt < Date.now() - 30000, 409, 'The checkout is opening. Please wait.');
      v.checkout = undefined;
      v.paymentMethod = undefined;
      v.paymentStatus = 'pending';
      audit(v, req.user, 'Unpaid Stripe test session closed');
      await v.save();
      res.json(view(v, req.user));
    }),
  );
}
