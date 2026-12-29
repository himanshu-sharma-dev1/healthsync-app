// Browser contract for private sign-in and the Test Checkout adapter. No merchant requests.
import { randomUUID } from 'node:crypto';
import { razorpayTest } from '../src/clinic/razorpay.js';

export function practiceFixture() {
  const secret = randomUUID();
  const accounts = Object.fromEntries(
    ['maya', 'aditi', 'vikram', 'neel', 'kavya'].map((name) => [name, randomUUID()]),
  );
  const orders = new Map();
  const adapter = razorpayTest({ keyId: 'rzp_test_LocalFixture', secret }, async (url, { body }) => {
    if (url.endsWith('/orders')) {
      const data = JSON.parse(body);
      const id = 'order_' + randomUUID().replaceAll('-', '');
      orders.set(id, {
        id: 'pay_' + id.slice(6),
        order_id: id,
        amount: data.amount,
        currency: data.currency,
        status: 'captured',
        captured: true,
        amount_refunded: 0,
      });
      return Response.json({ ...data, id });
    }
    const id = url.split('/').at(-1);
    if (id === 'payments')
      return Response.json({ items: [orders.get(url.split('/').at(-2))].filter(Boolean) });
    const found = orders.get('order_' + id.slice(4));
    return found ? Response.json(found) : Response.json({}, { status: 404 });
  });
  const stripeSessions = new Map();
  const stripe = {
    create: async ({ amount, currency, attempt }) => {
      const id = 'cs_test_' + randomUUID().replaceAll('-', ''),
        pi = 'pi_' + randomUUID().replaceAll('-', '');
      currency = currency.toLowerCase();
      const session = {
        id,
        mode: 'payment',
        livemode: false,
        amount_total: amount,
        currency,
        url: 'https://checkout.stripe.com/c/pay/' + id,
        client_reference_id: attempt,
        status: 'open',
        payment_status: 'unpaid',
      };
      stripeSessions.set(id, {
        ...session,
        status: 'complete',
        payment_status: 'paid',
        payment_intent: {
          id: pi,
          amount_received: amount,
          currency,
          status: 'succeeded',
          livemode: false,
          latest_charge: {
            payment_intent: pi,
            amount,
            amount_captured: amount,
            currency,
            paid: true,
            captured: true,
            livemode: false,
            status: 'succeeded',
            amount_refunded: 0,
          },
        },
      });
      return session;
    },
    read: async (id) => stripeSessions.get(id),
  };
  return {
    options: {
      sandbox: false,
      practiceAccounts: accounts,
      testPayments: true,
      razorpay: adapter,
      stripe,
      captureMail: true,
    },
    env: {
      TEST_CHECKOUT_CONTRACT: 'yes',
      TEST_ORDER_SECRET: secret,
      TEST_PRIVATE_LOGINS: JSON.stringify(accounts),
    },
  };
}
