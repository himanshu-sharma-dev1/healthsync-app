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
  return {
    options: {
      sandbox: false,
      practiceAccounts: accounts,
      testPayments: true,
      razorpay: adapter,
      captureMail: true,
    },
    env: {
      TEST_CHECKOUT_CONTRACT: 'yes',
      TEST_ORDER_SECRET: secret,
      TEST_PRIVATE_LOGINS: JSON.stringify(accounts),
    },
  };
}
